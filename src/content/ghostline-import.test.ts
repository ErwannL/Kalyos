// @vitest-environment node
// deploy/games/ghostline/import.mjs adapte au serveur une version du jeu faite sur claude.ai : ce test lance le vrai script sur
// une copie du dossier du jeu, avec un petit artifact.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const THREE = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
const page = (scripts: string) =>
  `<!DOCTYPE html>\n<html lang="fr"><head><title>Ghostline</title>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Saira:wght@450;600&display=swap">\n<style>body{margin:0}</style></head><body><form id="nForm"><p id="nErr" role="alert"></p></form><footer id="aide" hidden></footer>${scripts}</body></html>`;

let root: string;
let artifact: string;
const game = (f: string) => path.join(root, "jeux/ghostline", f);
const write = (f: string, text: string) => {
  mkdirSync(path.dirname(path.join(artifact, f)), { recursive: true });
  writeFileSync(path.join(artifact, f), text);
};
const run = (...args: string[]) =>
  spawnSync(process.execPath, [path.join(root, "deploy/games/ghostline/import.mjs"), artifact, "1798027915-7216", ...args], { encoding: "utf8" });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "ghostline-import-"));
  artifact = path.join(root, "artifact");
  cpSync("deploy/games/ghostline/import.mjs", path.join(root, "deploy/games/ghostline/import.mjs"));
  cpSync("jeux/ghostline/public/lib", game("public/lib"), { recursive: true });
  writeFileSync(game("package.json"), '{ "name": "ghostline", "version": "4.1.1" }\n');
  writeFileSync(game("public/ancien.js"), "0;\n");
  writeFileSync(game("public/confidentialite.html"), "page du serveur");
  write("index.html", page(`${THREE}<script src="decor/kit.js"></script>`));
  write("decor/kit.js", "const Kit = 1;\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("import.mjs", () => {
  it("branche le mode serveur, remplace les CDN par lib/ et note la version", () => {
    const r = run();
    expect(r.stderr).toBe("");
    const html = readFileSync(game("public/index.html"), "utf8");
    expect(html).toContain('<html lang="fr" data-server="1">');
    expect(html).toContain('<link rel="stylesheet" href="lib/polices.css">');
    expect(html.indexOf('href="lib/mobile.css"')).toBeGreaterThan(html.indexOf("</style>")); // après les styles de la page
    expect(html).toContain('<script src="lib/three.min.js">');
    expect(html).toContain('<link rel="icon" href="lib/icone.svg" type="image/svg+xml">');
    expect(html).not.toContain("https://");
    expect(existsSync(game("public/decor/kit.js"))).toBe(true);
    expect(existsSync(game("public/lib/three.min.js"))).toBe(true);
    expect(existsSync(game("public/ancien.js"))).toBe(false);
    expect(readFileSync(game("public/confidentialite.html"), "utf8")).toBe("page du serveur");
    expect(html.match(/href="confidentialite\.html"/g)).toHaveLength(2); // formulaire du pseudo, accueil et réglages
    expect(JSON.parse(readFileSync(game("package.json"), "utf8")).version).toBe("4.2.0");
    expect(JSON.parse(readFileSync(game("SOURCE.json"), "utf8"))).toEqual({ artifact: "1798027915-7216", version: "4.2.0" });
  });

  it("signale les caractères japonais que lib/polices.css ne couvre pas, sans bloquer", () => {
    write("decor/kit.js", 'const enseignes = ["夜の峠", "鱻"];\n');
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("lib/polices.css : 鱻");
  });

  it.each([
    ["une bibliothèque inconnue", page('<script src="https://cdn.jsdelivr.net/npm/cannon@0.6.2/build/cannon.min.js"></script>'), "bibliothèque inconnue"],
    ["un fichier manquant", page(`${THREE}<script src="absent.js"></script>`), "absent : absent.js"],
    ["un script dans la page", page(`${THREE}<script>alert(1)</script>`), "refusé par la CSP"],
    ["une page sans polices connues", page(THREE).replace("Dela+Gothic+One", "Orbitron"), "police absente"],
  ])("refuse %s sans rien écrire", (_, html, message) => {
    write("index.html", html);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(message);
    expect(existsSync(game("public/ancien.js"))).toBe(true);
    expect(existsSync(game("public/index.html"))).toBe(false);
    expect(JSON.parse(readFileSync(game("package.json"), "utf8")).version).toBe("4.1.1");
  });

  it("refuse un artifact qui remplacerait la page de confidentialité", () => {
    write("confidentialite.html", "autre");
    expect(run().stderr).toContain("nom réservé");
    expect(readFileSync(game("public/confidentialite.html"), "utf8")).toBe("page du serveur");
  });

  it("refuse un script que la CSP du serveur bloquerait", () => {
    write("decor/route.js", 'const w = new Worker("w.js");\n');
    expect(run().stderr).toContain("decor/route.js : « new Worker( »");
  });

  it("accepte les workers déjà relus d'equipe.js et de decor/kit.js, mais rien d'autre dans ces fichiers", () => {
    write("decor/kit.js", "const w = new Worker(URL.createObjectURL(new Blob([code])));\n");
    write("equipe.js", 'if (typeof document === "undefined") importScripts("sim.js"); else new Worker("equipe.js");\n');
    expect(run().stderr).toBe("");
    write("equipe.js", 'new Worker("equipe.js"); eval("1");\n');
    expect(run().stderr).toContain("eval(");
  });

  it("accepte l'atelier du son relu d'audio.js, pas un autre code interdit dans ce fichier", () => {
    write("audio.js", 'if (typeof document === "undefined") importScripts("music.js"); else new Worker("audio.js");\n');
    expect(run().stderr).toBe("");
    write("audio.js", 'new Worker("audio.js"); new WebSocket("wss://ailleurs.example/ws");\n');
    expect(run().stderr).toContain("audio.js : « new WebSocket( »");
  });

  it("accepte le lien direct relu de reseau.js, pas celui d'un autre fichier", () => {
    write("reseau.js", "const w = new WebSocket(`wss://${location.host}/ws`);\n");
    expect(run().stderr).toBe("");
    write("decor/kit.js", 'const w = new WebSocket("wss://ailleurs.example/ws");\n');
    expect(run().stderr).toContain("decor/kit.js : « new WebSocket( »");
  });
});
