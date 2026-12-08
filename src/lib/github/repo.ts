import { z } from "zod";

/** `owner/name` GitHub. */
export const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Format valide et sans segment `.` / `..` (évite de détourner le chemin de l'API). */
export const isValidRepo = (v: string) => GITHUB_REPO_RE.test(v) && !v.split("/").some((p) => p === "." || p === "..");

export const githubRepoSchema = z
  .string()
  .trim()
  .max(140, "Repo trop long.")
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .refine(isValidRepo, "Repo GitHub invalide : format owner/nom attendu.")
      .nullable(),
  );
