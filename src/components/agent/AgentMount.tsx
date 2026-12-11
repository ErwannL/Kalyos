"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { agentEn } from "@/i18n/agent-en";
import { agentFr } from "@/i18n/agent-fr";
import { splitLang, type Lang } from "@/i18n/config";

/**
 * Le code du widget est dans son propre lot, chargé seulement quand ce composant est rendu. Un import statique de
 * AgentWidget dans le layout l'ajouterait aux scripts de TOUTES les pages, même quand l'assistant est désactivé
 * (le layout n'est pas capable de ne pas embarquer un composant client importé en dur). Rendu côté serveur : le bouton
 * est dans le HTML de la page. Sous `/admin`, le composant n'est jamais rendu : son lot n'est pas téléchargé.
 */
const AgentWidget = dynamic(() => import("./AgentWidget"));

/** Chemin de l'admin (avec ou sans préfixe de langue) : l'assistant public n'y est jamais affiché. */
export function isAdminPath(pathname: string | null): boolean {
  const { path } = splitLang(pathname ?? "/");
  return path === "/admin" || path.startsWith("/admin/");
}

/**
 * Point de montage du widget dans le layout (composant serveur). Le layout est rendu une seule fois : une navigation côté
 * client entre une page publique et `/admin` ne le rend pas de nouveau. C'est donc ce composant client, qui suit le chemin,
 * qui décide d'afficher le widget, et qui tient à jour l'attribut `data-assistant` de `<body>` (posé par le serveur au premier
 * rendu ; la feuille de style y garde la marge du pied de page).
 *
 * Le dictionnaire `agent.*` contient des fonctions (`info.text(days)`), qu'un composant serveur ne peut pas passer en prop à
 * un composant client : le montage reçoit donc seulement la langue et importe lui-même le dictionnaire.
 */
export default function AgentMount({ lang }: { lang: Lang }) {
  const admin = isAdminPath(usePathname());
  useEffect(() => {
    if (admin) document.body.removeAttribute("data-assistant");
    else document.body.setAttribute("data-assistant", "on");
  }, [admin]);
  if (admin) return null;
  return <AgentWidget lang={lang} texts={lang === "en" ? agentEn : agentFr} endpoint="/api/agent/user" />;
}
