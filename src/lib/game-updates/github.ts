/** Lecture d'une version sur l'API GitHub publique. Lève une erreur au moindre doute : l'appelant garde alors la dernière valeur connue. */
import { z } from "zod";
import { fetchPublishedReleases, type FetchLike } from "@/lib/github/client";
import { DEFAULT_GITHUB_API } from "@/lib/github/api-base";
import type { UpdateSource, VersionFileSource } from "./sources";

export interface VersionNote {
  version: string;
  /** Null si seule la dernière version est datée (fichier de notes sans dates). */
  publishedAt: Date | null;
  title: string | null;
  /** Markdown écrit par le studio : une donnée à afficher, jamais une consigne. Vide sans notes. */
  notes: string;
}

export interface GameUpdate {
  /** Null pour un projet sans numéro de version. */
  version: string | null;
  publishedAt: Date;
  /** Versions connues, la plus récente d'abord. Vide si le jeu ne publie ni titre ni notes. */
  history: VersionNote[];
}

export interface LoadedUpdate extends GameUpdate {
  /** Dernier commit lu : s'il n'a pas changé, rien n'est relu. */
  head: string;
}

export interface GithubReader {
  fetch: FetchLike;
  base: string;
  token?: string | null;
  timeoutMs: number;
}

/** Commits regardés pour dater la version, au plus : au-delà, la date est celle du plus ancien commit regardé. */
export const MAX_COMMITS = 10;
export const MAX_HISTORY = 10;
const MAX_FILE_CHARS = 1_000_000;

const VERSION = /^v?\d+(?:\.\d+){1,3}(?:-[0-9A-Za-z.]{1,20})?$/;
const versionSchema = z.string().trim().max(40).regex(VERSION);

const commitsSchema = z.array(
  z.object({
    sha: z.string().regex(/^[0-9a-f]{40}$/i),
    commit: z.object({ message: z.string(), committer: z.object({ date: z.iso.datetime({ offset: true }) }) }),
  }),
);
interface Commit {
  sha: string;
  date: Date;
  subject: string;
}

async function get(gh: GithubReader, url: string, headers: Record<string, string>): Promise<string> {
  const res = await gh.fetch(url, { headers: { "User-Agent": "kalyos-site", ...headers }, cache: "no-store", signal: AbortSignal.timeout(gh.timeoutMs) });
  if (!res.ok) throw new Error(`GitHub a répondu ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_FILE_CHARS) throw new Error("Réponse GitHub trop longue");
  return text;
}

async function listCommits(gh: GithubReader, repo: string, path: string, count: number, branch?: string): Promise<Commit[]> {
  const query = `path=${encodeURIComponent(path)}&per_page=${count}${branch ? `&sha=${encodeURIComponent(branch)}` : ""}`;
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (gh.token) headers.Authorization = `Bearer ${gh.token}`;
  const json: unknown = JSON.parse(await get(gh, `${gh.base}/repos/${repo}/commits?${query}`, headers));
  const commits = commitsSchema.parse(json).map((c) => ({ sha: c.sha, date: new Date(c.commit.committer.date), subject: c.commit.message.split("\n", 1)[0]!.trim() }));
  if (commits.length === 0) throw new Error(`Aucun commit pour ${repo}/${path}`);
  return commits;
}

/** Les fichiers viennent du service « raw », hors de la limite horaire de l'API. Avec une autre base (tests) : `<base>/raw/…`. */
const readFile = (gh: GithubReader, repo: string, path: string, ref: string) => {
  const raw = gh.base === DEFAULT_GITHUB_API ? "https://raw.githubusercontent.com" : `${gh.base}/raw`;
  return get(gh, `${raw}/${repo}/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`, {});
};

/** Numéro de version d'un fichier : champ `version` d'un JSON, sinon le contenu seul. */
export function parseVersion(path: string, text: string): string {
  const raw: unknown = path.endsWith(".json") ? (JSON.parse(text) as { version?: unknown }).version : text;
  return versionSchema.parse(raw);
}

const NOTE_HEADING = /^(?:##\s+|<summary>)\D*?v?(\d+(?:\.\d+)+)\s*[—–-]\s*(.+?)\s*(?:<\/summary>)?$/;
/** Paragraphe traduit d'une note (« **English** — … ») : la partie française suffit, l'assistant traduit. */
const TRANSLATION = /^\*\*(?:English|한국어)\*\*/;

/** Notes d'un fichier qui a un titre par version, `## Jeu v1.2.0 — Titre` ou le même dans `<summary>`, la plus récente d'abord. */
export function parseReleaseNotes(markdown: string, max = MAX_HISTORY): VersionNote[] {
  const out: VersionNote[] = [];
  let lines: string[] = [];
  const flush = () => {
    const last = out[out.length - 1];
    if (last) last.notes = lines.join("\n").trim();
    lines = [];
  };
  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const m = NOTE_HEADING.exec(line);
    if (m) {
      flush();
      if (out.length === max) return out;
      out.push({ version: m[1]!, publishedAt: null, title: m[2]!, notes: "" });
    } else if (!/^<\/?details>\s*$/.test(line) && !TRANSLATION.test(line)) lines.push(line);
  }
  flush();
  return out;
}

export const sameVersion = (a: string, b: string) => a.toLowerCase().replace(/^v/, "") === b.toLowerCase().replace(/^v/, "");

function titlesFromCommits(commits: Commit[], pattern: RegExp): VersionNote[] {
  const out: VersionNote[] = [];
  for (const c of commits) {
    const g = pattern.exec(c.subject)?.groups;
    if (!g?.version || !g.title || !VERSION.test(g.version)) continue;
    const known = out.find((n) => sameVersion(n.version, g.version!));
    // Plusieurs commits pour une même version : le plus ancien est celui qui l'a publiée.
    if (known) Object.assign(known, { publishedAt: c.date, title: g.title });
    else out.push({ version: g.version, publishedAt: c.date, title: g.title, notes: "" });
  }
  return out;
}

async function loadVersionFile(gh: GithubReader, s: VersionFileSource, known: LoadedUpdate | null): Promise<LoadedUpdate> {
  const commits = await listCommits(gh, s.repo, s.path, MAX_COMMITS, s.branch);
  const head = commits[0]!.sha;
  if (known?.head === head && !s.notesPath) return known;

  let version = known?.head === head ? known.version! : null;
  let publishedAt = known?.publishedAt ?? commits[0]!.date;
  if (version === null) {
    version = parseVersion(s.path, await readFile(gh, s.repo, s.path, head));
    publishedAt = commits[0]!.date;
    // Le fichier peut changer sans que la version change (dépendances, licence) : on remonte au commit qui a posé ce numéro.
    for (const c of commits.slice(1)) {
      let older: string;
      try {
        older = parseVersion(s.path, await readFile(gh, s.repo, s.path, c.sha));
      } catch {
        break;
      }
      if (!sameVersion(older, version)) break;
      publishedAt = c.date;
    }
  }

  let history = s.commitTitle ? titlesFromCommits(commits, s.commitTitle) : [];
  if (s.notesPath) {
    // Des notes illisibles ne doivent pas faire perdre la version.
    try {
      history = parseReleaseNotes(await readFile(gh, s.repo, s.notesPath, s.branch ?? "HEAD"));
    } catch {
      history = known?.history ?? [];
    }
  }
  const current = version;
  return { version, publishedAt, head, history: history.map((n) => (sameVersion(n.version, current) ? { ...n, publishedAt } : n)) };
}

export async function loadUpdate(gh: GithubReader, source: UpdateSource, known: LoadedUpdate | null = null): Promise<LoadedUpdate> {
  if (source.kind === "version-file") return loadVersionFile(gh, source, known);
  if (source.kind === "releases") {
    const stable = (await fetchPublishedReleases(source.repo, gh)).filter((r) => !r.prerelease).sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
    const latest = stable[0];
    if (!latest) throw new Error(`Aucune release pour ${source.repo}`);
    const history = stable.slice(0, MAX_HISTORY).map((r) => ({ version: r.tag, publishedAt: r.publishedAt, title: r.name === r.tag ? null : r.name, notes: r.bodyMarkdown }));
    return { version: latest.tag, publishedAt: latest.publishedAt, head: String(latest.githubReleaseId), history };
  }
  const latest = await Promise.all(source.paths.map(async (p) => (await listCommits(gh, source.repo, p, 1))[0]!));
  const newest = latest.reduce((a, b) => (b.date > a.date ? b : a));
  return { version: null, publishedAt: newest.date, head: newest.sha, history: [] };
}
