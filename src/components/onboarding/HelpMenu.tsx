"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { getDictionary } from "@/i18n";
import type { Lang } from "@/i18n/config";
import type { TourKind } from "@/lib/onboarding/types";
import { getServerSnapshot, getSnapshot, requestTour, subscribe } from "./store";
import "./onboarding.css";

type Entry = { key: string; label: string; kind: TourKind; resume: boolean };

/** Menu « Aide » de l'en-tête : lance ou reprend les visites guidées selon ce que TourHost a déposé dans le store. */
export default function HelpMenu({ lang }: { lang: Lang }) {
  const ui = getDictionary(lang).onboarding.ui;
  const { help, persist, area } = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const entries: Entry[] = [];
  if (area === "admin") {
    if (help.resumeAdmin) {
      entries.push({ key: "resume-admin", label: ui.resumeAdminTour(help.resumeAdmin.stepIndex + 1, help.resumeAdmin.stepCount), kind: "admin", resume: true });
    }
    entries.push({ key: "start-admin", label: ui.startAdminTour, kind: "admin", resume: false });
    entries.push({ key: "start-user", label: ui.startUserTour, kind: "user", resume: false });
  } else {
    if (help.resumeUser) {
      entries.push({ key: "resume-user", label: ui.resumeUserTour(help.resumeUser.stepIndex + 1, help.resumeUser.stepCount), kind: "user", resume: true });
    }
    entries.push({ key: "start-user", label: ui.startUserTour, kind: "user", resume: false });
    if (persist) entries.push({ key: "whats-new", label: ui.whatsNew, kind: "whats-new", resume: false });
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (e: Event) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [open]);

  return (
    <div className="help-menu" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="help-menu-button"
        data-tour="help-menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
      >
        {ui.help}
      </button>
      <ul id={menuId} className="help-menu-list" aria-label={ui.helpMenu} hidden={!open}>
        {entries.map((e) => (
          <li key={e.key}>
            <button
              type="button"
              className="help-menu-item"
              onClick={() => {
                setOpen(false);
                requestTour(e.kind, e.resume);
              }}
            >
              {e.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
