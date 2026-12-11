import type { z } from "zod";
import type { Role } from "@/db/schema";
import type { ToolContext, ToolSpec } from "@/lib/agents/core/types";

/**
 * Déclaration typée d'un outil de l'agent admin, au format `ToolSpec` du socle (docs/agents.md, section 4). Le socle les
 * enveloppe avec `defineTool` (validation zod, contrôle d'accès) dans `agent.ts`.
 */
export const adminTool = <S extends z.ZodObject>(spec: ToolSpec<S>): ToolSpec<S> => spec;

export interface StaffIdentity {
  userId: string;
  role: Role;
  name: string;
}

/** Défense en profondeur : chaque outil revérifie que le principal est un compte staff (la boucle l'a déjà fait). */
export function requireStaff(ctx: ToolContext, roles?: readonly Role[]): StaffIdentity {
  const p = ctx.principal;
  if (p.kind !== "staff") throw new Error("forbidden");
  if (roles && !roles.includes(p.role)) throw new Error("forbidden");
  return { userId: p.userId, role: p.role, name: p.name };
}

/** Texte court pour le modèle : les longs contenus sont coupés (le détail reste dans l'admin). */
export function short(v: unknown, max = 300): unknown {
  if (typeof v === "string") return v.length > max ? v.slice(0, max) + "…" : v;
  if (Array.isArray(v)) return v.length > 20 ? [...v.slice(0, 20).map((x) => short(x, max)), `… (${v.length - 20} de plus)`] : v.map((x) => short(x, max));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x, max)]));
  return v;
}

/** Comparaison sans casse ni accents (« bannière » trouve « banniere-ascendrya.png »). */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
