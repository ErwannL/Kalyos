import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { findHardcodedText, looksFrench } from "./hardcoded-text";

const SRC = join(__dirname, "..");

/**
 * Fichiers exclus du contrôle (chemins relatifs à src/, séparateur `/`), avec la raison.
 * - app/api : API machine (réponses JSON/HTTP pour les clients, pas d'interface).
 * - app/media : route de service de fichiers, aucun texte d'interface.
 * L'admin (app/admin, forbidden.tsx, components/charts) est contrôlé depuis le lot 2 : ses textes sont dans `admin.*`.
 */
const EXCLUDED_PREFIXES = ["app/api/", "app/media/"];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

/**
 * Composants et pages : .tsx de components/ et app/, les Server Actions publiques et d'admin (messages renvoyés à l'interface)
 * et les route handlers d'admin (texte des réponses d'erreur).
 */
function publicFiles(): string[] {
  return [...walk(join(SRC, "components")), ...walk(join(SRC, "app"))]
    .map((p) => relative(SRC, p).split(sep).join("/"))
    .filter((f) => /\.tsx$/.test(f) || /^app\/(compte|abonnement)\/.*actions\.ts$/.test(f) || /^app\/admin\/(.*\/)?(actions[^/]*|route)\.ts$/.test(f))
    .filter((f) => !/\.test\.tsx?$/.test(f))
    .filter((f) => !EXCLUDED_PREFIXES.some((p) => f.startsWith(p)));
}

describe("aucun texte d'interface en dur dans les composants publics", () => {
  it("couvre bien les pages et composants publics", () => {
    const files = publicFiles();
    for (const f of ["app/page.tsx", "app/layout.tsx", "app/not-found.tsx", "app/jeux/[slug]/page.tsx", "app/compte/AuthForm.tsx", "components/SiteHeader.tsx", "components/CubeHome.tsx"]) {
      expect(files, f).toContain(f);
    }
    // L'admin est couvert (lot 2) : pages, composants clients, actions, routes, forbidden et graphiques.
    for (const f of [
      "app/admin/page.tsx",
      "app/admin/actions.ts",
      "app/admin/connexion/LoginForm.tsx",
      "app/admin/jeux/GameForm.tsx",
      "app/admin/localize/actions.ts",
      "app/admin/crashs/rapport/[id]/route.ts",
      "app/forbidden.tsx",
      "components/charts/BarChart.tsx",
      "components/charts/LineChart.tsx",
    ]) {
      expect(files, f).toContain(f);
    }
    expect(files.some((f) => f.startsWith("app/api/"))).toBe(false);
  });

  for (const file of publicFiles()) {
    it(file, () => {
      const findings = findHardcodedText(readFileSync(join(SRC, file), "utf8"), file);
      expect(findings, `Texte en dur : ajoutez-le aux dictionnaires (src/i18n) ou, si c'est légitime, à ALLOWED_STRINGS.`).toEqual([]);
    });
  }
});

describe("détecteur de texte en dur", () => {
  const find = (code: string) => findHardcodedText(code, "x.tsx").map((f) => f.rule);

  it("refuse un texte JSX, français ou non", () => {
    expect(find("export const A = () => <p>Bonjour tout le monde</p>;")).toEqual(["jsx-text"]);
    expect(find("export const A = () => <h1>Welcome</h1>;")).toEqual(["jsx-text"]);
  });

  it("refuse un attribut textuel et une chaîne qui ressemble à du français", () => {
    expect(find('export const A = () => <nav aria-label="Navigation principale" />;')).toEqual(["text-attribute"]);
    expect(find('export const m = "Trop de tentatives, réessayez plus tard.";')).toEqual(["french-string"]);
    expect(find("export const m = `Voir le site ${host}`;")).toEqual(["french-string"]);
    expect(find('export const m = "Accueil";')).toEqual(["french-string"]);
  });

  it("refuse un texte d'admin en dur (attribut, option, message d'action)", () => {
    expect(find('export const A = () => <option value="owner">Propriétaire</option>;')).toEqual(["jsx-text"]);
    expect(find('export const A = () => <button aria-label="Supprimer le jeu" />;')).toEqual(["text-attribute"]);
    expect(find('export const e = { error: "Média invalide." };')).toEqual(["french-string"]);
  });

  it("accepte le dictionnaire, la marque, les identifiants et les valeurs techniques", () => {
    expect(find("export const A = ({ t }: { t: { a: string } }) => <p className=\"prose\">{t.a} · <b>Kalyos</b></p>;")).toEqual([]);
    expect(find('import x from "@/lib/le-pour-et"; export const a = "en-projet"; export const b = "/compte/connexion"; export const c = "use client";')).toEqual([]);
    expect(find('export const A = () => <a href="/jeux" className="btn btn-primary" id="studio-titre" />;')).toEqual([]);
  });

  it("looksFrench : accents, mots courants, mots d'interface", () => {
    expect(looksFrench("Aller au contenu")).toBe(true);
    expect(looksFrench("Mot de passe")).toBe(true);
    expect(looksFrench("été")).toBe(true);
    expect(looksFrench("Go to the content")).toBe(false);
    expect(looksFrench("/abonnement/confirmer?fait=ok")).toBe(false);
    expect(looksFrench("Content-Security-Policy")).toBe(false);
  });
});
