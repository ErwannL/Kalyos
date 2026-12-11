"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { adminT } from "@/i18n/admin";
import { requireRole } from "@/lib/auth/guards";
import { revalidateGames } from "@/lib/content/revalidate";
import { AuditInputError, fetchDefaultBranchHead, getAudit } from "@/lib/github-audit";
import { actorOf } from "@/lib/history/track";
import { runAutoAuditWithHistory } from "@/lib/history/github-auto";
import { disableLinksForRepoWithHistory, importAuditWithHistory } from "@/lib/history/github";
import { MAX_REPORT_LENGTH } from "@/lib/github-audit/schemas";

export type ImportAuditState = { error?: string };

const formSchema = z.object({
  json: z.string().trim().min(1).max(MAX_REPORT_LENGTH + 50_000),
  orqeaCardUrl: z.string().trim().max(500).default(""),
});

// Réservé au rôle owner, vérifié côté serveur avant toute lecture ou écriture.
export async function importAuditAction(_prev: ImportAuditState, formData: FormData): Promise<ImportAuditState> {
  const user = await requireRole("owner");
  const g = adminT(user.locale).githubLinks.import;
  const raw = { json: formData.get("json"), orqeaCardUrl: formData.get("orqeaCardUrl") ?? "" };
  const parsed = formSchema.safeParse(raw);
  if (!parsed.success) return { error: typeof raw.json === "string" && raw.json.trim() ? g.tooLarge : g.empty };
  const db = getDb();
  let id: string;
  let disabled = 0;
  try {
    const audit = await importAuditWithHistory(db, { actor: actorOf(user) }, parsed.data.json, user.id, { orqeaCardUrl: parsed.data.orqeaCardUrl || null });
    id = audit.id;
    // Un refus désactive le lien public des jeux liés à ce repo.
    if (audit.verdict === "refuse") disabled = await disableLinksForRepoWithHistory(db, { actor: actorOf(user) }, audit.repo);
  } catch (e) {
    if (e instanceof AuditInputError) {
      if (e.message === "JSON invalide.") return { error: g.invalidJson };
      if (e.message.startsWith("Lien de carte Orqea")) return { error: g.invalidOrqea };
      return { error: g.invalid(e.message) };
    }
    throw e;
  }
  revalidateGames();
  revalidatePath("/admin/liens-github");
  redirect(`/admin/liens-github/${id}${disabled > 0 ? `?desactives=${disabled}` : ""}`);
}

// Réservé au rôle owner : relance l'audit automatique sur le HEAD actuel de la branche par défaut du repo de cet audit.
export async function relaunchAutoAuditAction(formData: FormData): Promise<void> {
  const user = await requireRole("owner");
  const parsed = z.object({ id: z.string().trim().min(1).max(100) }).safeParse({ id: formData.get("id") });
  if (!parsed.success) redirect("/admin/liens-github");
  const db = getDb();
  const current = await getAudit(db, parsed.data.id);
  if (!current) redirect("/admin/liens-github");
  let target = `/admin/liens-github/${current.id}?auto=impossible`;
  try {
    const headSha = await fetchDefaultBranchHead(current.repo);
    const summary = await runAutoAuditWithHistory(db, { actor: actorOf(user) }, current.repo, { headSha });
    if (!summary.audit) target = `/admin/liens-github/${current.id}?auto=rien`;
    else target = `/admin/liens-github/${summary.audit.id}?auto=ok${summary.disabledGames > 0 ? `&desactives=${summary.disabledGames}` : ""}`;
  } catch (e) {
    console.error("Auto audit relaunch failed.", e instanceof Error ? e.name : "inconnue");
  }
  revalidateGames();
  revalidatePath("/admin/liens-github");
  redirect(target);
}
