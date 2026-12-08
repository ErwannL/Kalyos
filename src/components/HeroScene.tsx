"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/** Scène Three.js légère : formes géométriques sans asset externe. */
export default function HeroScene() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.z = 9;

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0x8ab4ff, 2.2);
    key.position.set(4, 5, 6);
    scene.add(key);

    const geometries = [
      new THREE.IcosahedronGeometry(1.6, 0),
      new THREE.TorusKnotGeometry(0.9, 0.28, 96, 12),
      new THREE.OctahedronGeometry(1.1, 0),
      new THREE.TorusGeometry(0.9, 0.22, 12, 32),
    ];
    const colors = [0x8ab4ff, 0xc2a3ff, 0xff9ec4, 0x7ee0b5];
    const positions: [number, number, number][] = [
      [-3.6, 0.6, 0],
      [3.4, 1.2, -1],
      [-2.2, -2.2, -2],
      [2.6, -2.0, 0.5],
    ];
    const materials = colors.map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4, flatShading: true }),
    );
    const meshes = geometries.map((g, i) => {
      const m = new THREE.Mesh(g, materials[i]);
      const [x, y, z] = positions[i] ?? [0, 0, 0];
      m.position.set(x, y, z);
      scene.add(m);
      return m;
    });
    const baseY = positions.map((p) => p[1]);

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    let running = false;
    let last = performance.now();
    let t = 0;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      t += dt;
      const scroll = window.scrollY / Math.max(window.innerHeight, 1);
      meshes.forEach((m, i) => {
        m.rotation.x += dt * (0.15 + i * 0.05);
        m.rotation.y += dt * (0.2 + i * 0.04);
        m.position.y = (baseY[i] ?? 0) + Math.sin(t * 0.6 + i) * 0.25 + scroll * (0.8 + i * 0.3);
      });
      camera.position.y = -scroll * 0.6;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    if (!document.hidden) start();

    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="hero-scene" aria-hidden="true" />;
}
