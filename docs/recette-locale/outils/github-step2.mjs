import { createHmac } from "node:crypto";
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const REPO = process.env.IDLEPROJECT_DIR;
const git = (a) => execSync(`git -C ${REPO} ${a}`, { encoding: "utf8" }).trim();
const tag = "v10.40.0";
const sha = git(`rev-list -n1 ${tag}`);
const date = git(`show -s --format=%aI ${tag}`);
const notes = git(`show ${tag}:docs/RELEASE_NOTES.md`);
const sec = notes.split("\n<details>")[0].replace(/^<!--.*-->\n\n/, "");
const [title, ...rest] = sec.trim().split("\n");
const body = rest.join("\n").trim();
const published = new Date(date).toISOString();
const payload = {
  action: "published",
  release: {
    // Pas de GitHub Release dans le dépôt (voir README) : id dérivé du SHA du commit du tag, contenu réel du tag.
    id: parseInt(sha.slice(0, 8), 16),
    tag_name: tag,
    target_commitish: sha,
    name: title.replace(/^## /, ""),
    draft: false, prerelease: false,
    created_at: published, published_at: published,
    html_url: `https://github.com/ErwannL/idleproject/releases/tag/${tag}`,
    body,
  },
  repository: { id: 1, full_name: "ErwannL/idleproject", name: "idleproject", private: false, html_url: "https://github.com/ErwannL/idleproject", default_branch: "main" },
  sender: { login: "ErwannL", type: "User" },
};
const raw = JSON.stringify(payload);
writeFileSync(process.env.PAYLOAD_OUT ?? "github-payload.json", raw);
const secret = process.env.GITHUB_WEBHOOK_SECRET;
const sig = (b, s) => "sha256=" + createHmac("sha256", s).update(b).digest("hex");
const send = async (body, ev, s = secret, label = "") => {
  const r = await fetch("http://127.0.0.1:3300/api/webhooks/github", { method: "POST", body, headers: { "content-type": "application/json", "x-github-event": ev, "x-github-delivery": crypto.randomUUID(), "x-hub-signature-256": sig(body, s) } });
  console.log(`${label || ev} -> ${r.status} ${await r.text()}`);
};
const ping = JSON.stringify({ zen: "Keep it logically awesome.", hook_id: 1 });
await send(ping, "ping", secret, "ping signé");
await send(raw, "release", "mauvais-secret", "release, MAUVAIS secret");
await send(raw, "release", secret, "release v10.40.0 signée");
await send(raw, "release", secret, "release v10.40.0 rejouée (idempotence)");
console.log("tag", tag, "sha", sha, "date", published, "id", payload.release.id);
