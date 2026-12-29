// @vitest-environment node
// deploy/games/ghostline/import.mjs reprend une version du jeu, page et serveur, depuis le dépôt ErwannL/ghostline : ce test lance le
// vrai script sur une copie du dossier du jeu, avec un petit dépôt.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const BUILD = "9.9.0-0123456789";
const COMMIT = "ee7ddec65fdcf5e969bf580968135a96268731a9";
const LINK = '<a href="confidentialite.html">Données et confidentialité</a>';
const page = (scripts: string) =>
  `<!DOCTYPE html>\n<html lang="fr" data-server="1" data-build="${BUILD}"><head><title>Ghostline</title><link rel="stylesheet" href="v/${BUILD}/lib/polices.css"></head><body>${LINK}<form>${LINK}</form>${scripts}</body></html>`;
const SIM = `<script src="v/${BUILD}/sim.js"></script>`;

let root: string;
let depot: string;
const game = (f: string) => path.join(root, "jeux/ghostline", f);
const write = (f: string, text: string) => {
  mkdirSync(path.dirname(path.join(depot, f)), { recursive: true });
  writeFileSync(path.join(depot, f), text);
};
// Comme build.py du dépôt : l'empreinte de chaque fichier servi, plus server.js et package.json
const sign = () => {
  const files = readdirSync(path.join(depot, "public"), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(depot, path.join(f.parentPath, f.name)));
  const fichiers = Object.fromEntries(["server.js", "package.json", ...files].map((f) => [f, createHash("sha256").update(readFileSync(path.join(depot, f))).digest("hex")]));
  write("empreintes.json", JSON.stringify({ version: "9.9.0", build: BUILD, fichiers }));
};
const run = (commit = COMMIT) => spawnSync(process.execPath, [path.join(root, "deploy/games/ghostline/import.mjs"), depot, commit], { encoding: "utf8" });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "ghostline-import-"));
  depot = path.join(root, "depot");
  cpSync("deploy/games/ghostline/import.mjs", path.join(root, "deploy/games/ghostline/import.mjs"));
  mkdirSync(game("public"), { recursive: true });
  writeFileSync(game("package.json"), '{ "name": "ghostline", "version": "9.6.0" }\n');
  writeFileSync(game("public/ancien.js"), "0;\n");
  write("package.json", '{ "name": "ghostline", "version": "9.9.0" }\n');
  write("server.js", "'use strict';\n");
  write("README.md", "# Ghostline\n");
  write("maj.sh", "#!/bin/sh\n");
  write("public/index.html", page(SIM));
  write("public/sim.js", "const Sim = 1;\n");
  write("public/confidentialite.html", '<p>Tes données. <a href="https://kalyos.example/confidentialite">Kalyos</a></p>');
  write("public/lib/polices.css", "@font-face{unicode-range:U+4e00-9fff}\n");
  sign();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const refused = (message: string) => {
  const r = run();
  expect(r.stderr).toContain(message);
  expect(r.status).toBe(1);
  expect(existsSync(game("public/ancien.js"))).toBe(true);
  expect(existsSync(game("server.js"))).toBe(false);
};

describe("import.mjs", () => {
  it("copie la page, le serveur et ses outils sans rien retoucher, et note le commit", () => {
    const r = run();
    expect(r.stderr).toBe("");
    for (const f of ["server.js", "package.json", "README.md", "maj.sh", "empreintes.json", "public/index.html", "public/sim.js", "public/confidentialite.html", "public/lib/polices.css"])
      expect(readFileSync(game(f), "utf8")).toBe(readFileSync(path.join(depot, f), "utf8"));
    expect(existsSync(game("public/ancien.js"))).toBe(false);
    expect(JSON.parse(readFileSync(game("SOURCE.json"), "utf8"))).toEqual({ depot: "ErwannL/ghostline", commit: COMMIT, version: "9.9.0" });
  });

  it("ne reprend pas un fichier du dépôt qui ne sert pas au jeu", () => {
    write("notes.txt", "à moi");
    expect(run().status).toBe(0);
    expect(existsSync(game("notes.txt"))).toBe(false);
  });

  it("demande un commit entier", () => {
    expect(run("ee7ddec").status).toBe(1);
    expect(existsSync(game("public/ancien.js"))).toBe(true);
  });

  it("refuse un fichier modifié, manquant ou en trop par rapport à la version", () => {
    write("server.js", "'use strict'; // changé\n");
    refused("fichier différent de celui de la version : server.js");
    sign();
    rmSync(path.join(depot, "public/sim.js"));
    refused("fichier manquant : public/sim.js");
    write("public/sim.js", "const Sim = 1;\n");
    write("public/oubli.js", "1;\n");
    refused("fichier absent d'empreintes.json : public/oubli.js");
  });

  it("refuse une page et un serveur de versions différentes", () => {
    write("package.json", '{ "name": "ghostline", "version": "9.8.0" }\n');
    sign();
    refused("n'ont pas la même version");
  });

  it.each([
    ["une adresse extérieure", page('<script src="https://cdn.jsdelivr.net/npm/cannon@0.6.2/build/cannon.min.js"></script>'), "adresse extérieure"],
    ["une adresse absolue", page(`<script src="/v/${BUILD}/sim.js"></script>`), "adresse absolue"],
    ["un fichier manquant", page(`<script src="v/${BUILD}/absent.js"></script>`), "absent : v/"],
    ["un script dans la page", page("<script>alert(1)</script>"), "refusé par la CSP"],
    ["une page sans classement commun", page(SIM).replace(' data-server="1"', ""), "mode serveur"],
    ["une page d'une autre version", page(SIM).replace(`data-build="${BUILD}"`, 'data-build="9.8.0-0"'), "empreinte de la version"],
    ["une page sans lien vers la confidentialité", page(SIM).replaceAll(LINK, ""), "confidentialité absent"],
  ])("refuse %s sans rien écrire", (_, html, message) => {
    write("public/index.html", html);
    sign();
    refused(message);
  });

  it("refuse une version sans page de confidentialité", () => {
    rmSync(path.join(depot, "public/confidentialite.html"));
    sign();
    refused("fichier manquant : public/confidentialite.html");
  });

  it("signale les caractères japonais que lib/polices.css ne couvre pas, sans bloquer", () => {
    write("public/sim.js", 'const enseignes = ["夜の峠"];\n');
    sign();
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("lib/polices.css : の");
  });

  it("accepte les workers et le lien direct déjà relus, pas un autre code interdit", () => {
    write("public/equipe.js", 'if (typeof document === "undefined") importScripts("sim.js"); else new Worker("equipe.js");\n');
    write("public/audio.js", 'if (typeof document === "undefined") importScripts("music.js"); else new Worker("audio.js");\n');
    write("public/decor/kit.js", "const w = new Worker(URL.createObjectURL(new Blob([code])));\n");
    write("public/reseau.js", "const w = new WebSocket(`wss://${location.host}/ws`);\n");
    sign();
    expect(run().stderr).toBe("");
    writeFileSync(game("public/ancien.js"), "0;\n");
    rmSync(game("server.js"));
    for (const [f, code, found] of [
      ["public/decor/kit.js", 'new WebSocket("wss://ailleurs.example/ws");\n', "new WebSocket("],
      ["public/equipe.js", 'eval("1");\n', "eval("],
      ["public/sim.js", 'fetch("https://ailleurs.example");\n', "fetch("],
    ] as const) {
      const old = existsSync(path.join(depot, f)) ? readFileSync(path.join(depot, f), "utf8") : "";
      write(f, code);
      sign();
      refused(`${f} : « ${found}`);
      write(f, old);
    }
  });

  it("refuse une adresse absolue dans le code : le jeu est dans un sous-dossier", () => {
    write("public/sim.js", "fetch('/api/info');\n");
    sign();
    refused("public/sim.js : adresse absolue");
  });
});
