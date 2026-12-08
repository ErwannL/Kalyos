"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/capabilities";
import { setupReveal } from "@/lib/reveal";

/** Enveloppe qui anime (fade/slide) son contenu à l'entrée dans le viewport. */
export default function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return setupReveal(el, {
      reducedMotion: prefersReducedMotion(),
      viewportHeight: window.innerHeight,
      createObserver:
        typeof IntersectionObserver === "undefined"
          ? undefined
          : (cb) => {
              const io = new IntersectionObserver(
                (entries) =>
                  cb(entries.map((e) => ({ isIntersecting: e.isIntersecting, target: e.target as HTMLElement }))),
                { threshold: 0.15 },
              );
              return { observe: (t) => io.observe(t as HTMLElement), disconnect: () => io.disconnect() };
            },
    });
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${className}`.trim()}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
