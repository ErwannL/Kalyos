// @vitest-environment node
import { describe, expect, it } from "vitest";
import { entropy, fingerprint, isSensitiveFilename, scanFilename, scanPatch, scanText } from "./secret-patterns";

// Les faux secrets sont construits par concaténation : aucun littéral ne déclenche les scanners de secrets du repo.
const AWS = "AKI" + "A" + "QWERTYUIOPASDFGH";
const AWS_TEMP = "ASI" + "A" + "QWERTYUIOPASDFGH";
const GH = "gh" + "p_" + "aB3dE5gH7jK9mN1pQ3sT5vX7zA9cD1fG3hJ5";
const GH_PAT = "github" + "_pat_" + "11ABCDEFG0abcdefghij_klmnopqrstuvwxyz0123456789";
const SLACK = "xo" + "xb-" + "1234567890-abcdefghijkl";
const STRIPE = "sk" + "_live_" + "aB3dE5gH7jK9mN1pQ3sT5vX7";
const GOOGLE = "AI" + "za" + "SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q";
const ANTHROPIC = "sk-" + "ant-" + "api03-aB3dE5gH7jK9mN1pQ3sT5vX7";
const OPENAI = "sk-" + "aB3dE5gH7jK9mN1pQ3sT5vX7zA9cD1fG3hJ5";
const OPENAI_PROJ = "sk-" + "proj-" + "aB3dE5gH7jK9mN1pQ3sT5vX7zA9";
const DISCORD = "M" + "TIzNDU2Nzg5MDEyMzQ1Njc4OQ" + "." + "GaBcDe" + "." + "aB3dE5gH7jK9mN1pQ3sT5vX7zA9";
const PEM = "-----BEGIN " + "RSA PRIVATE KEY-----";

describe("types de secrets", () => {
  const cases: [string, string, string][] = [
    ["aws", `key = "${AWS}"`, AWS],
    ["aws", `export K=${AWS_TEMP}`, AWS_TEMP],
    ["github", `GH=${GH}`, GH],
    ["github", `GH=${GH_PAT}`, GH_PAT],
    ["cle_privee", PEM, PEM],
    ["cle_privee", "-----BEGIN " + "PRIVATE KEY-----", "-----BEGIN " + "PRIVATE KEY-----"],
    ["cle_privee", "-----BEGIN " + "OPENSSH PRIVATE KEY-----", "-----BEGIN " + "OPENSSH PRIVATE KEY-----"],
    ["slack", `hook: ${SLACK}`, SLACK],
    ["stripe", `STRIPE=${STRIPE}`, STRIPE],
    ["google", `k: ${GOOGLE}`, GOOGLE],
    ["anthropic", `ANTHROPIC=${ANTHROPIC}`, ANTHROPIC],
    ["openai", `OPENAI=${OPENAI}`, OPENAI],
    ["openai", `OPENAI=${OPENAI_PROJ}`, OPENAI_PROJ],
    ["discord", `t = ${DISCORD}`, DISCORD],
  ];
  it.each(cases)("détecte %s", (type, line, value) => {
    const f = scanText(line, { file: "a.ts", commit: "0123456789abcdef", startLine: 7 });
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ type, file: "a.ts", line: 7, commit: "0123456789".slice(0, 7), fingerprint: fingerprint(value) });
    expect(JSON.stringify(f)).not.toContain(value);
  });

  it("une clé Anthropic n'est comptée qu'une fois (pas aussi comme clé OpenAI)", () => {
    expect(scanText(ANTHROPIC).map((f) => f.type)).toEqual(["anthropic"]);
  });

  it("empreinte masquée : 4 caractères, ellipse, longueur", () => {
    expect(fingerprint(AWS)).toBe("AKIA…20");
  });
});

describe("affectations génériques", () => {
  const hit = (line: string) => scanText(line).map((f) => f.type);
  it("détecte password/secret/api_key/token/auth avec une valeur entropique", () => {
    expect(hit(`password = "Zk3pQ9xLm2Vb7Rt"`)).toEqual(["affectation"]);
    expect(hit(`const apiKey = 'q8Wz3Lm0Xc5Vb2Nn7Pk'`)).toEqual(["affectation"]);
    expect(hit(`"client_secret": "h4Js8dKq2LmN9xVc"`)).toEqual(["affectation"]);
    expect(hit(`AUTH_TOKEN: "t7Yu1Io9Pa3Sd5Fg"`)).toEqual(["affectation"]);
    expect(hit(`passwd="Zk3pQ9xLm2Vb7Rt"`)).toEqual(["affectation"]);
  });
  it("écarte les faux positifs", () => {
    for (const line of [
      `password = "short1"`, // trop court
      `password = "aaaaaaaaaaaaaaaa"`, // entropie trop faible
      `password = "changeme-changeme"`,
      `secret = "your-secret-example-value"`,
      `token = "sample-token-value-123"`,
      `api_key = "dummy_api_key_value"`,
      `api_key = "placeholder-value-here"`,
      `token = "xxxxxxxxxxxxxxxxxxxx"`,
      `password = "\${DB_PASSWORD_VALUE}"`,
      `password = "process.env.DB_PASSWORD"`,
      `token = "<your-token-goes-here>"`,
      `password = process.env.DB_PASSWORD_VALUE`, // pas de valeur littérale
      `const token = getToken(session)`,
      `// the password must contain 12 characters`,
      `AKIAIOSFODNN7EXAMPLE`, // clé d'exemple de la documentation AWS
    ]) {
      expect(hit(line), line).toEqual([]);
    }
  });
  it("l'entropie sépare une valeur répétitive d'une valeur aléatoire", () => {
    expect(entropy("aaaaaaaaaaaa")).toBe(0);
    expect(entropy("Zk3pQ9xLm2Vb7Rt")).toBeGreaterThan(3.5);
  });
});

describe("scanPatch : lignes ajoutées uniquement", () => {
  const patch = [
    "@@ -1,3 +10,4 @@ function x() {",
    " const a = 1;",
    `-const old = "${AWS}";`,
    "+const b = 2;",
    `+const key = "${AWS}";`,
    " const c = 3;",
  ].join("\n");
  it("ignore les lignes supprimées et du contexte, et numérote les lignes", () => {
    const f = scanPatch(patch, { file: "src/k.ts" });
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ type: "aws", file: "src/k.ts", line: 12 });
  });
  it("un secret seulement en contexte ou supprimé n'est pas signalé", () => {
    expect(scanPatch(`@@ -1,2 +1,1 @@\n-x = "${AWS}"\n y\n`)).toEqual([]);
    expect(scanPatch(`@@ -1,2 +1,2 @@\n ctx ${AWS}\n+y\n`)).toEqual([]);
  });
  it("sans en-tête, la ligne est inconnue", () => {
    expect(scanPatch(`+k=${AWS}`)[0]).toMatchObject({ line: null });
  });
});

describe("noms de fichiers sensibles", () => {
  it.each([".env", ".env.local", "config/.env.production", "a/b/server.pem", "id.key", "x.p12", "x.pfx", "id_rsa", "ssh/id_rsa", "release.jks", "keystore", "credentials.json", "gcp/service-account-prod.json", "service-account.json"])(
    "%s est sensible",
    (p) => expect(isSensitiveFilename(p)).toBe(true),
  );
  it.each([".env.example", ".env.sample", ".env.template", "id_rsa.pub", "src/environment.ts", "README.md", "monkey.ts", "credentials.ts", "service-account.md", "package.json"])(
    "%s est ignoré",
    (p) => expect(isSensitiveFilename(p)).toBe(false),
  );
  it("renvoie un constat sans valeur", () => {
    expect(scanFilename("cfg/.env", { commit: "abcdef0123" })).toEqual([{ type: "fichier_sensible", file: "cfg/.env", line: null, commit: "abcdef0", fingerprint: ".env…4" }]);
  });
});
