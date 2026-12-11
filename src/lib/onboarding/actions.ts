"use server";

import { z } from "zod";
import { getDb } from "@/db/client";
import { TOUR_KINDS, TOUR_STATUSES, type TourKind } from "@/db/schema";
import { getLang } from "@/i18n/server";
import { markSeen, saveProgress } from "./progress";
import { buildTour, getViewer, resumeIndex, staffLang } from "./service";
import { getProgress } from "./progress";
import { loadStudioState } from "./state";
import type { ProgressUpdate, Tour } from "./types";

/** Réponse de `loadTourAction`. `unavailable` : visite non proposée à ce compte (ex. visite admin sans session staff). */
export type LoadTourResult = { status: "ok"; tour: Tour; stepIndex: number } | { status: "unavailable" };

const kindSchema = z.enum(TOUR_KINDS);

/**
 * Prépare une visite pour la personne connectée (ou un visiteur anonyme pour la visite utilisateur), à partir des données
 * en direct et dans la langue de la page (préférence du compte pour la visite admin). `resume` : reprend à l'étape
 * enregistrée au lieu du début.
 */
export async function loadTourAction(kind: TourKind, resume = false): Promise<LoadTourResult> {
  const parsed = kindSchema.safeParse(kind);
  if (!parsed.success) return { status: "unavailable" };
  try {
    const db = getDb();
    const viewer = await getViewer(parsed.data === "admin" ? "admin" : "public");
    const lang = parsed.data === "admin" && viewer.staff ? staffLang(viewer.staff) : await getLang();
    const tour = await buildTour(db, parsed.data, viewer, lang);
    if (!tour || tour.steps.length === 0) return { status: "unavailable" };
    let stepIndex = 0;
    const subject = parsed.data === "admin" && viewer.staff ? { kind: "staff" as const, id: viewer.staff.id } : viewer.subject;
    if (resume && subject) {
      const p = await getProgress(db, subject, parsed.data);
      if (p) stepIndex = resumeIndex(tour, p.stepId, p.stepIndex);
    }
    return { status: "ok", tour, stepIndex };
  } catch (e) {
    console.error("[onboarding] préparation de la visite impossible", e);
    return { status: "unavailable" };
  }
}

const updateSchema = z.object({
  tour: kindSchema,
  status: z.enum(TOUR_STATUSES),
  stepId: z.string().regex(/^[\w-]{1,100}$/),
  stepIndex: z.number().int().min(0).max(200),
  stepCount: z.number().int().min(1).max(200),
  device: z.enum(["desktop", "mobile"]),
});

/** Enregistre la progression du compte connecté (sans effet pour un visiteur anonyme). Ne lève jamais. */
export async function saveTourProgressAction(update: ProgressUpdate): Promise<{ ok: boolean }> {
  const parsed = updateSchema.safeParse(update);
  if (!parsed.success) return { ok: false };
  const u = parsed.data;
  try {
    const db = getDb();
    const viewer = await getViewer(u.tour === "admin" ? "admin" : "public");
    const subject = u.tour === "admin" ? (viewer.staff ? { kind: "staff" as const, id: viewer.staff.id } : null) : viewer.subject;
    if (!subject) return { ok: false };
    await saveProgress(db, subject, u);
    // Fin de la visite utilisateur, ou du « Quoi de neuf » : le compte a vu l'état actuel du studio.
    const seenNow = (u.tour === "user" && (u.status === "completed" || u.status === "skipped")) || (u.tour === "whats-new" && u.status !== "in-progress");
    if (seenNow) await markSeen(db, subject, await loadStudioState(db), viewer.sessionKey);
    return { ok: true };
  } catch (e) {
    console.error("[onboarding] enregistrement de la progression impossible", e);
    return { ok: false };
  }
}
