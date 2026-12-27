"use client";

import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { getCubeOverride, isCaptureActive, registerCaptureFrame } from "@/lib/capture";
import { LowFpsMonitor } from "@/lib/cube/fps";
import {
  CUBE_FACES,
  clamp01,
  progressToScroll,
  scrollToState,
  snapProgress,
  trackProgress,
} from "@/lib/cube/scroll";
import { layoutPanels, panelCenter, type Box, type HudBoxes } from "@/lib/cube/layout";
import {
  drawBlankFace,
  drawCompactFolderPanel,
  drawCompactPanel,
  drawFace,
  drawFolderPanel,
  drawGrid,
  drawPanel,
  type FaceSpec,
  type FolderPanelSpec,
  type PanelSpec,
} from "@/lib/cube/textures";
import { loadCubeFonts, readPaletteFromDocument, type CubeFonts } from "@/lib/cube/theme";

/** Panneau du niveau ouvert : un jeu ou un dossier. */
export type CubePanel = { kind: "game"; slug: string; spec: PanelSpec } | { kind: "folder"; slug: string; spec: FolderPanelSpec };

type Props = {
  trackRef: RefObject<HTMLElement | null>;
  /** Bandeau HTML posé par-dessus la scène : les panneaux des projets évitent ses éléments. */
  hudRef: RefObject<HTMLElement | null>;
  faces: FaceSpec[];
  panels: CubePanel[];
  /** Ne pas surveiller le FPS (forçage explicite du mode 3D). */
  watchFps: boolean;
  onState: (s: { face: number; inside: boolean }) => void;
  onProgress: (p: number) => void;
  onOpenGame: (slug: string) => void;
  onOpenFolder: (slug: string) => void;
  /** Clic sur la face posée devant la caméra (0 à 4) : son appel à l'action est peint dans la texture. */
  onFaceClick: (face: number) => void;
  onLowFps: () => void;
};

const SIZE = 2.6;
const HALF = SIZE / 2;
const MAX_DPR = 1.75;
const CAM_INSIDE_Z = 0.95;
const FOV = 40;
const REST_TILT_X = 0.1;
const REST_TILT_Y = -0.17;

const smooth = (x: number, a: number, b: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Place prise par le bandeau, dans le repère de la scène (bandeau masqué, comme dans les vidéos : tout l'écran est libre). */
function readHud(host: HTMLElement, hud: HTMLElement | null): HudBoxes {
  const o = host.getBoundingClientRect();
  /** Rectangle ramené au repère de la scène, dont le coin haut gauche est en (`left`, `top`) à l'écran ; `null` si masqué. */
  const toBox = (r: DOMRect | undefined, left: number, top: number): Box | null =>
    r && r.width > 0 && r.height > 0 ? { left: r.left - left, top: r.top - top, right: r.right - left, bottom: r.bottom - top } : null;
  const box = (selector: string) => toBox(hud?.querySelector(selector)?.getBoundingClientRect(), o.left, o.top);
  const boxes = (...selectors: string[]) => selectors.map(box).filter((b): b is Box => b !== null);
  // Bouton flottant de l'assistant : hors du bandeau et fixe à l'écran, dont la scène occupe le bas une fois collée.
  const launcher = hud ? toBox(document.querySelector(".agent-launcher")?.getBoundingClientRect(), 0, window.innerHeight - host.clientHeight) : null;
  return {
    top: Math.max(0, ...boxes(".cube-wordmark", ".cube-counter", ".cube-level").map((b) => b.bottom)),
    bottom: box(".cube-caption--inside")?.top ?? host.clientHeight,
    sides: [...boxes(".cube-dots", ".cube-bar"), ...(launcher ? [launcher] : [])],
  };
}

type SceneInput = Pick<Props, "faces" | "panels" | "watchFps"> & {
  cb: { current: Pick<Props, "onState" | "onProgress" | "onOpenGame" | "onOpenFolder" | "onFaceClick" | "onLowFps"> };
};

type Scene = { dispose: () => void; show: (panels: CubePanel[]) => void };

function initScene(host: HTMLDivElement, track: HTMLElement, hud: HTMLElement | null, fonts: CubeFonts, { faces, panels, watchFps, cb }: SceneInput): Scene {
  // Mode capture (vidéos) : pas de boucle temps réel ni d'aimantation, une image est dessinée à chaque setTime(t).
  const capture = isCaptureActive();
  const palette = readPaletteFromDocument();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setClearColor(new THREE.Color(palette.ink), 1);
  host.appendChild(renderer.domElement);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);

  const disposables: { dispose(): void }[] = [];
  const makeTexture = (canvas: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    disposables.push(t);
    return t;
  };

  // --- Cube : six plans, la face 4 est une « porte » qui s'ouvre au zoom.
  const cube = new THREE.Group();
  scene.add(cube);
  const planeGeo = new THREE.PlaneGeometry(SIZE, SIZE);
  disposables.push(planeGeo);
  const faceMaterials: THREE.MeshBasicMaterial[] = [];
  // Faces 0 à 4 (cliquables quand elles sont posées devant la caméra).
  const faceMeshes: THREE.Mesh[] = [];
  const orient: [number, number, number][] = [
    [0, 0, 0], // 0 : +z, logo
    [0, Math.PI / 2, 0], // 1 : +x, studio
    [0, Math.PI, 0], // 2 : -z, jeux
    [0, -Math.PI / 2, 0], // 3 : -x, presse
    [-Math.PI / 2, 0, 0], // 4 : +y, newsletter
    [Math.PI / 2, 0, 0], // 5 : -y, dessous
  ];
  const door = new THREE.Group();
  door.position.set(-HALF, HALF, 0);
  cube.add(door);
  for (let i = 0; i < 6; i++) {
    const canvas = document.createElement("canvas");
    const spec = faces[i];
    if (spec) drawFace(canvas, spec, palette, fonts);
    else drawBlankFace(canvas, palette);
    const mat = new THREE.MeshBasicMaterial({ map: makeTexture(canvas), transparent: false });
    disposables.push(mat);
    faceMaterials.push(mat);
    const mesh = new THREE.Mesh(planeGeo, mat);
    const [rx, ry, rz] = orient[i]!;
    mesh.rotation.set(rx, ry, rz);
    if (i < CUBE_FACES) faceMeshes.push(mesh);
    if (i === 4) {
      // Le plan +y est décalé de HALF pour tourner autour de son arête gauche.
      mesh.position.set(HALF, 0, 0);
      door.add(mesh);
    } else {
      const n = [
        [0, 0, HALF],
        [HALF, 0, 0],
        [0, 0, -HALF],
        [-HALF, 0, 0],
        [0, HALF, 0],
        [0, -HALF, 0],
      ][i]!;
      mesh.position.set(n[0]!, n[1]!, n[2]!);
      cube.add(mesh);
    }
  }
  const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(SIZE * 1.002, SIZE * 1.002, SIZE * 1.002));
  const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color(palette.accent), transparent: true });
  disposables.push(edgeGeo, edgeMat);
  cube.add(new THREE.LineSegments(edgeGeo, edgeMat));

  // --- Pièce intérieure et panneaux de jeux.
  const gridCanvas = document.createElement("canvas");
  drawGrid(gridCanvas, palette);
  const gridTex = makeTexture(gridCanvas);
  gridTex.wrapS = THREE.RepeatWrapping;
  gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(2, 2);
  const roomGeo = new THREE.BoxGeometry(SIZE * 0.992, SIZE * 0.992, SIZE * 0.992);
  const roomMat = new THREE.MeshBasicMaterial({ map: gridTex, side: THREE.BackSide });
  disposables.push(roomGeo, roomMat);
  const room = new THREE.Mesh(roomGeo, roomMat);
  room.visible = false;
  scene.add(room);

  const interior = new THREE.Group();
  interior.visible = false;
  scene.add(interior);
  // Plan unité, mis à la taille de la carte ; la texture est dessinée par `layout`, qui connaît la taille de l'écran.
  const panelGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(panelGeo);
  // Panneaux du niveau ouvert : remplacés, avec leurs textures, à chaque changement de dossier.
  let items: CubePanel[] = [];
  let panelMeshes: THREE.Mesh[] = [];
  let panelMats: THREE.MeshBasicMaterial[] = [];
  let panelCanvases: HTMLCanvasElement[] = [];
  /** Apparition des panneaux d'un nouveau niveau, de 0 à 1. */
  let intro = 1;
  let hovered = -1;
  /** Taille de carte courante, en pixels ; `drawn` : format et taille des textures déjà dessinées. */
  const panelSize = { w: 1, h: 1, drawn: "" };
  const clearLevel = () => {
    interior.clear();
    panelMats.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
  };
  const setLevel = (next: CubePanel[]) => {
    clearLevel();
    items = next;
    panelCanvases = next.map(() => document.createElement("canvas"));
    panelMats = panelCanvases.map((canvas) => {
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = maxAniso;
      // Transparent : l'onglet d'un dossier laisse voir la pièce, et le niveau apparaît en fondu.
      return new THREE.MeshBasicMaterial({ map, transparent: true });
    });
    panelMeshes = panelMats.map((mat) => {
      const mesh = new THREE.Mesh(panelGeo, mat);
      interior.add(mesh);
      return mesh;
    });
    hovered = -1;
    panelSize.drawn = "";
    host.dataset.items = next.map((p) => p.slug).join(" ");
  };

  // --- Orientations cibles de chaque face (face -> devant la caméra).
  const Q: THREE.Quaternion[] = [];
  const yAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < 4; i++) Q.push(new THREE.Quaternion().setFromAxisAngle(yAxis, (-i * Math.PI) / 2));
  Q.push(new THREE.Quaternion().setFromAxisAngle(xAxis, Math.PI / 2));

  // --- État animé (valeurs courantes -> cibles).
  const cur = { pos: 0, zoom: 0, mx: 0, my: 0 };
  const tgt = { pos: 0, zoom: 0, mx: 0, my: 0 };
  const tmpQ = new THREE.Quaternion();
  const tiltQ = new THREE.Quaternion();
  const tiltE = new THREE.Euler();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hits: THREE.Intersection[] = [];
  let faceHovered = false;
  let camZ0 = 8;
  let trackTop = 0;
  let trackH = 1;
  let vh = 1;
  let lastFace = -1;
  let lastInside = false;

  const scalePanels = () => {
    for (let i = 0; i < panelMeshes.length; i++) {
      const k = (i === hovered ? 1.07 : 1) * (0.92 + 0.08 * intro);
      panelMeshes[i]!.scale.set(panelSize.w * k, panelSize.h * k, 1);
      panelMats[i]!.opacity = intro;
    }
  };
  const placePanels = (width: number, height: number) => {
    const n = panelMeshes.length;
    const l = layoutPanels(n, width, height, readHud(host, hud));
    if (!l) return;
    const depth = 1.85;
    // Le groupe est à l'échelle d'un pixel d'écran : les cartes se posent en pixels, comme le bandeau.
    interior.scale.setScalar((2 * depth * Math.tan((FOV * Math.PI) / 360)) / height);
    interior.position.set(0, 0, CAM_INSIDE_Z - depth);
    panelSize.w = l.w;
    panelSize.h = l.h;
    scalePanels();
    panelMeshes.forEach((m, i) => {
      const { x, y } = panelCenter(i, n, width, l);
      m.position.set(x - width / 2, height / 2 - y, l.format === "portrait" ? ((i % 3) - 1) * 0.06 * l.h : 0);
    });
    // Emprise de la grille à l'écran (px) : les essais vérifient que rien ne passe dessus.
    const gridW = l.cols * l.w + (l.cols - 1) * l.gapX;
    const gridH = l.rows * l.h + (l.rows - 1) * l.gapY;
    host.dataset.panels = [width / 2 - gridW / 2, l.cy - gridH / 2, gridW, gridH].map(Math.round).join(" ");
    const drawn = l.format === "portrait" ? "portrait" : `${l.w}x${l.h}x${l.textScale}`;
    if (drawn === panelSize.drawn) return;
    panelSize.drawn = drawn;
    items.forEach((pn, i) => {
      const canvas = panelCanvases[i]!;
      const map = panelMats[i]!.map!;
      const size = { w: l.w, h: l.h, textScale: l.textScale, dpr: 2 };
      if (pn.kind === "game") {
        if (l.format === "portrait") drawPanel(canvas, pn.spec, palette, fonts);
        else drawCompactPanel(canvas, pn.spec, palette, fonts, size);
      } else if (l.format === "portrait") drawFolderPanel(canvas, pn.spec, palette, fonts);
      else drawCompactFolderPanel(canvas, pn.spec, palette, fonts, size);
      // Une carte compacte est affichée à peu près à sa taille : les réductions successives (mipmaps) la rendraient floue.
      map.generateMipmaps = l.format === "portrait";
      map.minFilter = l.format === "portrait" ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      // La taille du canvas change : la texture du GPU est à recréer.
      map.dispose();
      map.needsUpdate = true;
    });
  };

  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const tanHalf = Math.tan((FOV * Math.PI) / 360);
    const dH = SIZE / (2 * tanHalf) / 0.72;
    const dW = SIZE / (2 * tanHalf * camera.aspect) / 0.72;
    camZ0 = Math.max(dH, dW) + HALF;
    placePanels(w, h);
    vh = window.innerHeight;
    readScroll();
    invalidate();
  };

  // --- Boucle à la demande.
  const monitor = new LowFpsMonitor(30, 2000);
  let raf = 0;
  let running = false;
  let last = 0;
  let lowFpsFired = false;

  const step = (dt: number) => {
    const k = 1 - Math.exp(-dt * 9);
    cur.pos += (tgt.pos - cur.pos) * k;
    cur.zoom += (tgt.zoom - cur.zoom) * k;
    cur.mx += (tgt.mx - cur.mx) * k;
    cur.my += (tgt.my - cur.my) * k;
    intro = Math.min(1, intro + dt / 0.22);
  };
  const settled = () =>
    intro >= 1 &&
    Math.abs(tgt.pos - cur.pos) < 0.0006 &&
    Math.abs(tgt.zoom - cur.zoom) < 0.0006 &&
    Math.abs(tgt.mx - cur.mx) < 0.0006 &&
    Math.abs(tgt.my - cur.my) < 0.0006;

  const apply = () => {
    const z = cur.zoom;
    const pos = Math.min(Math.max(cur.pos, 0), CUBE_FACES - 1);
    const i = Math.min(Math.floor(pos), CUBE_FACES - 2);
    const f = pos - i;
    tmpQ.copy(Q[i]!).slerp(Q[i + 1]!, f);
    const hover = 1 - smooth(z, 0, 0.4);
    // Pose de repos légèrement inclinée (on lit un volume, pas un carré) + inclinaison au survol.
    tiltE.set((REST_TILT_X - cur.my * 0.07) * hover, (REST_TILT_Y + cur.mx * 0.1) * hover, 0);
    tiltQ.setFromEuler(tiltE);
    cube.quaternion.copy(tiltQ).multiply(tmpQ);
    // Zoom : exponentiel (vitesse perçue constante) ; la porte s'ouvre pendant l'approche.
    camera.position.set(cur.mx * 0.22 * smooth(z, 0.5, 1), cur.my * 0.14 * smooth(z, 0.5, 1), camZ0 * Math.pow(CAM_INSIDE_Z / camZ0, z));
    door.rotation.z = smooth(z, 0.25, 0.68) * 1.95;
    edgeMat.opacity = 1 - smooth(z, 0.1, 0.35);
    room.visible = z > 0.2;
    interior.visible = z > 0.2;
    scalePanels();
  };

  const frame = (now: number) => {
    const raw = now - last;
    last = now;
    step(Math.max(0, Math.min(raw, 100)) / 1000);
    apply();
    renderer.render(scene, camera);
    if (watchFps && !lowFpsFired) {
      if (raw > 1000 || document.hidden) monitor.reset();
      else if (monitor.push(raw)) {
        lowFpsFired = true;
        cb.current.onLowFps();
      }
    }
    if (settled()) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  };
  function invalidate() {
    if (capture || running) return;
    running = true;
    last = performance.now();
    monitor.reset();
    raf = requestAnimationFrame(frame);
  }

  // --- Scroll.
  let snapTimer = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function readScroll() {
    // Relu à chaque fois : la piste se déplace sans changer de taille quand un bandeau au-dessus d'elle se ferme (choix de langue).
    trackTop = track.getBoundingClientRect().top + window.scrollY;
    trackH = track.offsetHeight;
    const p = trackProgress(window.scrollY, trackTop, trackH, vh);
    const s = scrollToState(p);
    tgt.pos = s.position;
    tgt.zoom = s.zoom;
    if (s.face !== lastFace || s.inside !== lastInside) {
      lastFace = s.face;
      lastInside = s.inside;
      cb.current.onState({ face: s.face, inside: s.inside });
    }
    cb.current.onProgress(p);
    return p;
  }
  const onScroll = () => {
    const p = readScroll();
    invalidate();
    if (capture) return;
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => {
      const target = snapProgress(p);
      if (target === null || p <= 0 || Math.abs(target - p) < 0.002) return;
      window.scrollTo({ top: progressToScroll(target, trackTop, trackH, vh), behavior: reduced ? "auto" : "smooth" });
    }, 160);
  };

  // --- Pointeur : parallaxe, survol et clic des panneaux (scène intérieure) et des faces (cube fermé).
  const setNdc = (e: MouseEvent) => {
    const r = host.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  };
  /** Panneau sous le pointeur, ou -1. */
  const pick = (): number => {
    raycaster.setFromCamera(ndc, camera);
    hits.length = 0;
    raycaster.intersectObjects(panelMeshes, false, hits);
    const hit = hits[0];
    const idx = hit ? panelMeshes.indexOf(hit.object as THREE.Mesh) : -1;
    return idx;
  };
  /**
   * Face posée devant la caméra et sous le pointeur, ou -1. Seulement cube fermé et au repos sur une face : le texte
   * « → En savoir plus… » est peint dans la texture, la face entière sert donc de lien (voir onFaceClick).
   */
  const pickFace = (): number => {
    if (cur.zoom > 0.05) return -1;
    const face = Math.round(cur.pos);
    if (Math.abs(cur.pos - face) > 0.08 || Math.abs(tgt.pos - face) > 0.08) return -1;
    const mesh = faceMeshes[face];
    if (!mesh) return -1;
    raycaster.setFromCamera(ndc, camera);
    hits.length = 0;
    raycaster.intersectObject(mesh, false, hits);
    return hits.length > 0 ? face : -1;
  };
  const updateCursor = () => {
    host.style.cursor = hovered >= 0 || faceHovered ? "pointer" : "";
  };
  const setHover = (idx: number) => {
    if (idx === hovered) return;
    hovered = idx;
    scalePanels();
    panelMats.forEach((m, i) => m.color.setScalar(i === idx ? 1.25 : 1));
    updateCursor();
    invalidate();
  };
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    tgt.mx = (e.clientX / window.innerWidth) * 2 - 1;
    tgt.my = -((e.clientY / window.innerHeight) * 2 - 1);
    setNdc(e);
    if (cur.zoom > 0.95) {
      setHover(pick());
    } else if (hovered !== -1) {
      setHover(-1);
    }
    const onFace = pickFace() >= 0;
    if (onFace !== faceHovered) {
      faceHovered = onFace;
      updateCursor();
    }
    invalidate();
  };
  const onClick = (e: MouseEvent) => {
    setNdc(e);
    if (cur.zoom >= 0.95) {
      // Pendant l'apparition d'un niveau, le second clic d'un double-clic n'ouvre rien.
      if (intro < 1) return;
      const pn = items[pick()];
      if (pn?.kind === "game") cb.current.onOpenGame(pn.slug);
      else if (pn) cb.current.onOpenFolder(pn.slug);
      return;
    }
    const face = pickFace();
    if (face >= 0) cb.current.onFaceClick(face);
  };

  setLevel(panels);
  const show = (next: CubePanel[]) => {
    if (next === items) return;
    setLevel(next);
    intro = capture ? 1 : 0;
    placePanels(host.clientWidth || 1, host.clientHeight || 1);
    apply();
    host.style.cursor = "";
    if (capture) renderer.render(scene, camera);
    else invalidate();
  };

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  ro.observe(track);
  for (const el of hud?.querySelectorAll(".cube-level, .cube-caption--inside") ?? []) ro.observe(el);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  host.addEventListener("click", onClick);
  const onVisibility = () => {
    if (!document.hidden) invalidate();
  };
  document.addEventListener("visibilitychange", onVisibility);
  resize();
  // État initial sans animation : on part directement de la cible.
  cur.pos = tgt.pos;
  cur.zoom = tgt.zoom;
  apply();
  renderer.render(scene, camera);
  // Capture : chaque setTime(t) pose le cube sur sa cible (scroll, pointeur ou surcharge) et dessine une image, sans lissage.
  const unregisterCapture = capture
    ? registerCaptureFrame(() => {
        readScroll();
        const o = getCubeOverride();
        if (o) {
          if (o.pos !== undefined) tgt.pos = o.pos;
          if (o.zoom !== undefined) tgt.zoom = o.zoom;
          if (o.mx !== undefined) tgt.mx = o.mx;
          if (o.my !== undefined) tgt.my = o.my;
        }
        cur.pos = tgt.pos;
        cur.zoom = tgt.zoom;
        cur.mx = tgt.mx;
        cur.my = tgt.my;
        apply();
        renderer.render(scene, camera);
      })
    : null;

  const dispose = () => {
    unregisterCapture?.();
    running = false;
    cancelAnimationFrame(raf);
    window.clearTimeout(snapTimer);
    ro.disconnect();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("pointermove", onPointerMove);
    host.removeEventListener("click", onClick);
    document.removeEventListener("visibilitychange", onVisibility);
    clearLevel();
    disposables.forEach((d) => d.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
  return { dispose, show };
}

/**
 * Scène du Cube Kalyos. Le scroll de la piste pilote tout ; le rendu est à la demande :
 * une boucle d'images ne tourne que tant que l'animation n'a pas rejoint sa cible.
 * Aucune allocation dans la boucle (vecteurs, quaternions et tableaux préalloués).
 */
export default function CubeScene({ trackRef, hudRef, faces, panels, watchFps, onState, onProgress, onOpenGame, onOpenFolder, onFaceClick, onLowFps }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cb = useRef({ onState, onProgress, onOpenGame, onOpenFolder, onFaceClick, onLowFps });
  useEffect(() => {
    cb.current = { onState, onProgress, onOpenGame, onOpenFolder, onFaceClick, onLowFps };
  });

  // Changement de dossier : la scène reste, seuls ses panneaux changent. La référence sert si la scène n'est pas encore prête.
  const sceneRef = useRef<Scene | null>(null);
  const panelsRef = useRef(panels);
  useEffect(() => {
    panelsRef.current = panels;
    sceneRef.current?.show(panels);
  }, [panels]);

  useEffect(() => {
    const host = hostRef.current;
    const track = trackRef.current;
    if (!host || !track) return;
    // Les textures sont dessinées avec Fraunces / JetBrains Mono : on attend leur chargement avant le premier rendu.
    let cancelled = false;
    // Recette #285 : si le contexte WebGL ne peut finalement pas être créé (pilote, limite de contextes) ou si la scène
    // échoue à l'initialisation, on bascule en version légère au lieu de laisser un fond vide.
    void loadCubeFonts()
      .then((fonts) => {
        if (!cancelled) sceneRef.current = initScene(host, track, hudRef.current, fonts, { faces, panels: panelsRef.current, watchFps, cb });
      })
      .catch(() => {
        if (!cancelled) cb.current.onLowFps();
      });
    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // Les faces sont stables pendant la vie de la scène (remontée si le mode change) ; les panneaux passent par `show`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={hostRef} className="cube-canvas" aria-hidden="true" />;
}
