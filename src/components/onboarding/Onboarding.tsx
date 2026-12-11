import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import type { Lang } from "@/i18n";
import { getLang, getRequestPath } from "@/i18n/server";
import { E2E_TOUR_COOKIE, decideOnboarding, getViewer, staffLang, type Area, type OnboardingDecision } from "@/lib/onboarding/service";
import TourHost from "./TourHost";

const NONE: OnboardingDecision = { persist: false, autostart: null, help: { resumeUser: null, admin: false, resumeAdmin: null } };

/** Décision côté serveur ; ne lève jamais (base indisponible, build sans base : moteur monté sans visite automatique). */
async function decide(area: Area, path: string, lang: Lang): Promise<{ lang: Lang; decision: OnboardingDecision }> {
  // Page de connexion de l'admin : pas de visite (elle démarre à la page suivante, une fois connecté).
  if (path === "/admin/connexion") return { lang, decision: NONE };
  try {
    const viewer = await getViewer(area);
    // Tests e2e (E2E_TEST_ROUTES=1) : pas de démarrage automatique, sauf avec le cookie `kalyos_tour=on`.
    const e2e = process.env.E2E_TEST_ROUTES === "1";
    const autostart = !e2e || (await cookies()).get(E2E_TOUR_COOKIE)?.value === "on";
    const tourLang = area === "admin" && viewer.staff ? staffLang(viewer.staff) : lang;
    return { lang: tourLang, decision: await decideOnboarding(getDb(), area, viewer, tourLang, { autostart }) };
  } catch (e) {
    console.warn("[onboarding]", e instanceof Error ? e.message : e);
    return { lang, decision: NONE };
  }
}

/**
 * Point d'entrée de l'onboarding (chapitre 3), rendu une fois dans le layout racine : décide côté serveur quelle visite
 * démarrer (première connexion, reprise, « Quoi de neuf », visite admin) et monte le moteur client.
 */
export default async function Onboarding() {
  const path = await getRequestPath();
  const area: Area = path === "/admin" || path.startsWith("/admin/") ? "admin" : "public";
  const { lang, decision } = await decide(area, path, await getLang());
  return <TourHost lang={lang} area={area} persist={decision.persist} autostart={decision.autostart} help={decision.help} />;
}
