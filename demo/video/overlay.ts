/**
 * Calque de capture : titres, sous-titres, curseur, anneau de clic, cartons de chapitre, mention « Données de démonstration ».
 * Tout est dessiné en HTML/CSS dans la page filmée (identité « Atelier de jeu » : Fraunces 900 italique, JetBrains Mono,
 * encre #0F0E0C, os #EDE6D8, vermillon #FF4A1C), puis mis à jour image par image via `window.__kv.set(state)`.
 * Ce fichier est sérialisé et exécuté DANS le navigateur (page.addInitScript) : il doit rester autonome.
 */

export type OverlayState = {
  cursor?: { x: number; y: number } | null;
  /** Anneau de clic : p de 0 (début) à 1 (fin). */
  ring?: { x: number; y: number; p: number } | null;
  caption?: string | null;
  /** Sous-titre en haut de l'écran (quand le bas est occupé, ex. HUD du cube). */
  captionTop?: boolean;
  /** Temps de capture (s) : fait pulser le témoin de la mention « démonstration ». */
  time?: number;
  /** Mention permanente « Données de démonstration » (vidéo démo). */
  demoTag?: boolean;
  /** Carton de chapitre en mono : p de 0 à 1 sur sa durée. */
  card?: { num: string; title: string; p: number } | null;
  /** Fenêtre de terminal (webhook simulé) : `shown` lignes visibles. */
  panel?: { title: string; lines: string[]; shown: number } | null;
  /** Avancement global de la vidéo, 0 à 1 (filet vermillon en bas). */
  progress?: number | null;
  /** Gros titre de la pub : p de 0 à 1 sur sa durée ; `veil` assombrit le fond derrière. */
  title?: { text: string; p: number; veil?: number; align?: "left" | "center" } | null;
  /** Carton final de la pub. */
  end?: { url: string; p: number } | null;
  /** Affiche (image fixe) : surtitre, titre, sous-titre. */
  poster?: { kicker: string; title: string; sub: string } | null;
  /** Masque le HUD HTML du cube (compteur, pastilles, légende) : la pub le remplace par ses propres titres. */
  hideHud?: boolean;
  /** Pose du cube (mode capture) : sinon il suit le scroll. `null` rend la main au scroll. */
  cube?: { pos?: number; zoom?: number; mx?: number; my?: number } | null;
  /** Pose le scroll avant le dessin : en pixels, ou en segments de la piste du cube (0 à 5). */
  scrollY?: number | null;
  scrollSeg?: number | null;
};

declare global {
  interface Window {
    __kv?: { set: (s: OverlayState) => void };
  }
}

export function installOverlay(): void {
  const INK = "#0F0E0C";
  const BONE = "#EDE6D8";
  const SIGNAL = "#FF4A1C";
  const css = `
  #kv-root{position:fixed;inset:0;pointer-events:none;z-index:2147483600;overflow:hidden;font-family:var(--f-mono,ui-monospace,monospace);color:${BONE}}
  #kv-root *{box-sizing:border-box}
  .kv-caption{position:absolute;left:50%;bottom:44px;transform:translateX(-50%);max-width:780px;width:max-content;padding:14px 24px 14px 26px;background:${INK};
    border:1px solid rgba(237,230,216,.3);border-left:6px solid ${SIGNAL};font-size:17px;line-height:1.4;letter-spacing:.01em;text-align:left;
    clip-path:polygon(0 0,calc(100% - 14px) 0,100% 14px,100% 100%,0 100%)}
  .kv-tag{position:absolute;right:16px;bottom:12px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#cfc8b8;background:${INK};padding:5px 10px;border:1px solid rgba(237,230,216,.25)}
  .kv-tag::before{content:"";display:inline-block;width:8px;height:8px;background:${SIGNAL};margin-right:8px;opacity:var(--led,1)}
  .kv-cursor{position:absolute;left:0;top:0;width:30px;height:36px;will-change:transform}
  .kv-ring{position:absolute;left:0;top:0;width:64px;height:64px;border:4px solid ${SIGNAL};border-radius:50%;background:rgba(255,74,28,.18)}
  .kv-progress{position:absolute;left:0;bottom:0;height:5px;background:${SIGNAL};width:100%;transform-origin:0 50%}
  .kv-card{position:absolute;inset:0;background:${INK};display:flex;flex-direction:column;justify-content:center;padding:0 96px;overflow:hidden}
  .kv-card .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(237,230,216,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(237,230,216,.06) 1px,transparent 1px);background-size:80px 80px}
  .kv-card .num{position:relative;font-size:26px;font-weight:700;color:${SIGNAL};letter-spacing:.12em;margin-bottom:26px}
  .kv-card .ttl{position:relative;font-size:54px;font-weight:700;line-height:1.15;max-width:1000px;white-space:pre-wrap}
  .kv-card .bar{position:relative;height:10px;background:${SIGNAL};margin-top:34px}
  .kv-card .brand{position:absolute;left:96px;top:56px;font-family:var(--f-display,Georgia,serif);font-style:italic;font-weight:900;font-size:34px;letter-spacing:-.02em}
  .kv-card .caret{display:inline-block;width:.5em;height:.95em;background:${SIGNAL};vertical-align:-.1em;margin-left:4px}
  .kv-panel{position:absolute;right:56px;top:96px;width:620px;background:${INK};border:2px solid ${SIGNAL};font-size:15px;line-height:1.55}
  .kv-panel .hd{padding:8px 16px;background:${SIGNAL};color:${INK};font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:13px}
  .kv-panel .bd{padding:14px 18px;min-height:120px;white-space:pre-wrap;word-break:break-all}
  .kv-veil{position:absolute;inset:0;background:${INK}}
  .kv-title{position:absolute;left:0;right:0;top:50%;padding:0 72px;font-family:var(--f-display,Georgia,serif);font-style:italic;font-weight:900;font-size:190px;line-height:.9;
    letter-spacing:-.035em;color:${BONE};text-shadow:8px 8px 0 ${INK};transform-origin:0 70%}
  .kv-title .dot{color:${SIGNAL}}
  .kv-end{position:absolute;inset:0;background:${INK};display:flex;flex-direction:column;align-items:center;justify-content:center}
  .kv-end .wm{font-family:var(--f-display,Georgia,serif);font-style:italic;font-weight:900;font-size:230px;line-height:1;letter-spacing:-.04em;color:${BONE}}
  .kv-end .wm i{color:${SIGNAL};font-style:italic}
  .kv-end .url{margin-top:22px;font-size:34px;font-weight:700;letter-spacing:.1em;color:${BONE}}
  .kv-end .rule{height:10px;background:${SIGNAL};margin-top:34px}
  .kv-end .corner{position:absolute;right:0;top:0;width:260px;height:260px;background:${SIGNAL};clip-path:polygon(0 0,100% 0,100% 100%)}
  .kv-poster{position:absolute;inset:0;background:linear-gradient(90deg,rgba(15,14,12,.96) 0%,rgba(15,14,12,.82) 48%,rgba(15,14,12,.15) 100%);display:flex;flex-direction:column;justify-content:center;padding:0 80px}
  .kv-poster .k{font-size:22px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${SIGNAL};margin-bottom:22px}
  .kv-poster .t{font-family:var(--f-display,Georgia,serif);font-style:italic;font-weight:900;font-size:150px;line-height:.9;letter-spacing:-.035em;max-width:760px}
  .kv-poster .s{margin-top:30px;font-size:22px;line-height:1.5;max-width:620px;color:#cfc8b8}
  `;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const hideHud = new CSSStyleSheet();
  hideHud.replaceSync(".cube-hud,.site-header,.site-footer{display:none !important}");

  const mk = (cls: string, parent: HTMLElement, tag = "div") => {
    const e = document.createElement(tag);
    e.className = cls;
    parent.appendChild(e);
    return e;
  };
  const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);
  const back = (t: number) => {
    const c1 = 2.2;
    const c3 = c1 + 1;
    const x = Math.min(1, Math.max(0, t));
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };

  const build = () => {
    if (document.getElementById("kv-root")) return;
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const root = document.createElement("div");
    root.id = "kv-root";
    document.documentElement.appendChild(root);
    const poster = mk("kv-poster", root);
    const title = mk("kv-title", root);
    const caption = mk("kv-caption", root);
    const panel = mk("kv-panel", root);
    panel.innerHTML = '<div class="hd"></div><div class="bd"></div>';
    const tag = mk("kv-tag", root);
    tag.textContent = "Données de démonstration";
    const progress = mk("kv-progress", root);
    const veilEl = mk("kv-veil", root);
    root.insertBefore(veilEl, title);
    const ring = mk("kv-ring", root);
    const cursor = mk("kv-cursor", root);
    cursor.innerHTML =
      `<svg width="30" height="36" viewBox="0 0 30 36"><path d="M3 2 L3 28 L10 21.5 L15 33 L20 30.8 L15 19.5 L25 19.5 Z" fill="${SIGNAL}" stroke="${INK}" stroke-width="3" stroke-linejoin="miter"/></svg>`;
    const card = mk("kv-card", root);
    card.innerHTML = '<div class="grid"></div><div class="brand">Kalyos</div><div class="num"></div><div class="ttl"></div><div class="bar"></div>';
    const end = mk("kv-end", root);
    end.innerHTML = '<div class="corner"></div><div class="wm">Kalyos<i>.</i></div><div class="rule"></div><div class="url"></div>';
    const show = (el: HTMLElement, on: boolean) => {
      el.style.display = on ? "" : "none";
    };

    window.__kv = {
      set(s) {
        const hide = !!s.hideHud;
        const has = document.adoptedStyleSheets.includes(hideHud);
        if (hide && !has) document.adoptedStyleSheets = [...document.adoptedStyleSheets, hideHud];
        if (!hide && has) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== hideHud);

        if (s.cube !== undefined) window.__kalyosCapture?.setCube(s.cube);
        if (s.scrollSeg != null) {
          const track = document.querySelector<HTMLElement>(".cube-track");
          if (track) {
            const top = track.getBoundingClientRect().top + window.scrollY;
            window.scrollTo(0, top + (s.scrollSeg / 5.6) * (track.offsetHeight - window.innerHeight));
          }
        } else if (s.scrollY != null) {
          window.scrollTo(0, s.scrollY);
        }

        show(caption, !!s.caption);
        if (s.caption) caption.textContent = s.caption;
        caption.style.bottom = s.captionTop ? "auto" : "44px";
        caption.style.top = s.captionTop ? "26px" : "auto";
        // Témoin vivant : pulse à 1,2 Hz (indique que la démonstration tourne ; chaque image diffère donc de la précédente).
        tag.style.setProperty("--led", String(0.25 + 0.75 * (0.5 + 0.5 * Math.sin((s.time ?? 0) * Math.PI * 2 * 1.2))));
        show(tag, !!s.demoTag);
        show(progress, s.progress != null);
        if (s.progress != null) progress.style.transform = `scaleX(${Math.min(1, Math.max(0, s.progress))})`;

        const c = s.cursor;
        show(cursor, !!c);
        if (c) cursor.style.transform = `translate(${c.x - 3}px,${c.y - 2}px)`;
        const r = s.ring;
        show(ring, !!r);
        if (r) {
          const p = Math.min(1, Math.max(0, r.p));
          ring.style.transform = `translate(${r.x - 32}px,${r.y - 32}px) scale(${0.35 + ease(p) * 1.15})`;
          ring.style.opacity = String(1 - p * p);
        }

        const k = s.card;
        show(card, !!k);
        if (k) {
          (card.querySelector(".num") as HTMLElement).textContent = k.num;
          const full = k.title;
          const n = Math.min(full.length, Math.floor(ease(k.p / 0.45) * full.length));
          const ttl = card.querySelector(".ttl") as HTMLElement;
          ttl.textContent = full.slice(0, n);
          if (n < full.length || k.p < 0.9) {
            const cr = document.createElement("span");
            cr.className = "caret";
            ttl.appendChild(cr);
          }
          (card.querySelector(".bar") as HTMLElement).style.width = `${ease(k.p / 0.6) * 160}px`;
        }

        const pn = s.panel;
        show(panel, !!pn);
        if (pn) {
          (panel.querySelector(".hd") as HTMLElement).textContent = pn.title;
          (panel.querySelector(".bd") as HTMLElement).textContent = pn.lines.slice(0, pn.shown).join("\n");
        }

        const po = s.poster;
        show(poster, !!po);
        if (po) poster.innerHTML = `<div class="k"></div><div class="t"></div><div class="s"></div>`;
        if (po) {
          (poster.querySelector(".k") as HTMLElement).textContent = po.kicker;
          (poster.querySelector(".t") as HTMLElement).textContent = po.title;
          (poster.querySelector(".s") as HTMLElement).textContent = po.sub;
        }

        const t = s.title;
        show(title, !!t);
        show(veilEl, !!t && !!t.veil);
        if (t) {
          veilEl.style.opacity = String(t.veil ?? 0);
          const m = /^(.*?)(\.)?$/.exec(t.text)!;
          title.innerHTML = "";
          title.appendChild(document.createTextNode(m[1] ?? ""));
          if (m[2]) {
            const d = document.createElement("span");
            d.className = "dot";
            d.textContent = ".";
            title.appendChild(d);
          }
          const a = back(t.p / 0.22);
          title.style.opacity = String(Math.min(1, t.p / 0.06));
          title.style.transform = `translateY(-50%) scale(${1.45 - 0.45 * a}) rotate(${-4 + 2.2 * a}deg) translateX(${(1 - ease(t.p / 0.25)) * -80}px)`;
          title.style.fontSize = t.text.length > 11 ? "150px" : "190px";
          title.style.textAlign = t.align ?? "left";
        }

        const e = s.end;
        show(end, !!e);
        if (e) {
          (end.querySelector(".url") as HTMLElement).textContent = e.url;
          const wm = end.querySelector(".wm") as HTMLElement;
          const a = back(e.p / 0.3);
          wm.style.transform = `scale(${0.7 + 0.3 * a}) translateY(${(1 - ease(e.p / 0.3)) * 40}px)`;
          wm.style.opacity = String(Math.min(1, e.p / 0.1));
          (end.querySelector(".rule") as HTMLElement).style.width = `${ease((e.p - 0.15) / 0.4) * 560}px`;
          (end.querySelector(".url") as HTMLElement).style.opacity = String(Math.min(1, Math.max(0, (e.p - 0.35) / 0.2)));
          (end.querySelector(".corner") as HTMLElement).style.transform = `translate(${(1 - ease(e.p / 0.35)) * 260}px,${(1 - ease(e.p / 0.35)) * -260}px)`;
        }
      },
    };
  };
  if (document.documentElement) build();
  else document.addEventListener("DOMContentLoaded", build);
  document.addEventListener("DOMContentLoaded", build);
}
