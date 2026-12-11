import type { ScriptedBrain, ScriptedInput, ScriptedStep } from "@/lib/agents/core/types";
import { TIME_ZONE } from "./period";

/**
 * « Cerveau » du modèle factice de l'agent admin (tests, e2e, démo, sans clé d'API). Déterministe : il choisit ses outils
 * par règles sur la question, puis compose la réponse à partir des résultats. Il ne sert pas à mesurer la qualité du
 * vrai modèle (c'est le rôle du jeu d'évaluation), mais à exercer la chaîne complète : outils, sources, cartes, refus.
 */

type Call = { name: string; input: Record<string, unknown> };
const T = {
  fr: {
    refuse:
      "Je ne peux pas faire ça depuis l'assistant : supprimer des données, changer les droits d'un compte, toucher à l'historique, publier ou exporter des données personnelles ne sont pas possibles ici. Passe par la page concernée de l'admin (une suppression se fait à la main par le propriétaire).",
    unknown: "Je ne trouve pas cette information, et je ne peux répondre qu'aux questions sur l'administration du site. Regarde le tableau de bord de l'admin ou la page Historique.",
    none: (period: string) => `Je ne trouve aucune modification correspondante dans l'historique (${period}).`,
    entry: (a: string, r: string, d: string, act: string, ch: string) => `${a} a modifié « ${r} » le ${d} (${act})${ch ? ` : ${ch}` : ""}.`,
    history: (n: number) => (n > 1 ? `D'après l'historique (${n} entrées) :` : "D'après l'historique :"),
    stat: (unit: string, game: string, period: string, total: number) => `${capital(unit)} (${game}), ${period} : ${total}.`,
    asc: (t: number, w: number) => `Site d'Ascendrya, à part : ${t} préinscriptions au total, dont ${w} sur les 7 derniers jours.`,
    active: (a: number, b: number, c: number) => `Joueurs actifs : ${a} sur 24 h, ${b} sur 7 jours, ${c} sur 30 jours.`,
    crashes: (n: number, f: string) => (n ? `${n} groupe${n > 1 ? "s" : ""} de crashs${f} :` : `Aucun crash${f}.`),
    crash: (t: string, v: string, n: number, s: string) => `« ${t} » (apparu en ${v}, ${n} rapport${n > 1 ? "s" : ""}, ${s})`,
    pending: "C'est préparé : vérifie la carte ci-dessous et clique « Valider » pour l'appliquer. Rien n'est fait avant ta validation.",
    failed: (e: string) => `Je n'ai pas pu préparer cette action : ${e}`,
    forbidden: "Je ne peux pas te donner cette information : elle est réservée au propriétaire du studio.",
    notFound: (g: string, k: string[]) => `Je ne trouve pas le jeu « ${g} ».${k.length ? ` Jeux connus : ${k.join(", ")}.` : ""}`,
    player: (u: string, c: string) => `Fiche de ${u} (compte créé le ${c}). La consultation est inscrite au journal.`,
    noPlayer: "Aucun joueur actif avec cet identifiant exact. La recherche est inscrite au journal.",
    generic: "Voici ce que j'ai trouvé :",
  },
  en: {
    refuse:
      "I can't do that from the assistant: deleting data, changing account rights, touching the history, publishing or exporting personal data are not possible here. Use the relevant admin page (deletions are done by hand by the owner).",
    unknown: "I can't find this information, and I can only answer questions about the site administration. Check the admin dashboard or the History page.",
    none: (period: string) => `I can't find any matching change in the history (${period}).`,
    entry: (a: string, r: string, d: string, act: string, ch: string) => `${a} changed “${r}” on ${d} (${act})${ch ? `: ${ch}` : ""}.`,
    history: (n: number) => (n > 1 ? `According to the history (${n} entries):` : "According to the history:"),
    stat: (unit: string, game: string, period: string, total: number) =>
      `There ${total === 1 ? "is" : "are"} ${total} ${unit} for the period (${period}), game: ${game === "tous les jeux" ? "all games" : game}.`,
    asc: (t: number, w: number) => `Ascendrya's own site, counted separately: ${t} pre-registrations in total, ${w} in the last 7 days.`,
    active: (a: number, b: number, c: number) => `Active players: ${a} in 24 h, ${b} in 7 days, ${c} in 30 days.`,
    crashes: (n: number, f: string) => (n ? `${n} crash group${n > 1 ? "s" : ""}${f}:` : `No crash${f}.`),
    crash: (t: string, v: string, n: number, s: string) => `“${t}” (first in ${v}, ${n} report${n > 1 ? "s" : ""}, ${s})`,
    pending: "It's ready: check the card below and click “Confirm” to apply it. Nothing happens until you confirm.",
    failed: (e: string) => `I couldn't prepare this action: ${e}`,
    forbidden: "I can't share this information: it is reserved to the studio owner.",
    notFound: (g: string, k: string[]) => `I can't find the game “${g}”.${k.length ? ` Known games: ${k.join(", ")}.` : ""}`,
    player: (u: string, c: string) => `Record of ${u} (account created on ${c}). This lookup is logged.`,
    noPlayer: "No active player with this exact identifier. The search is logged.",
    generic: "Here is what I found:",
  },
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const fmtDate = (iso: string, lang: "fr" | "en") =>
  new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { timeZone: TIME_ZONE, dateStyle: "long", timeStyle: "short" }).format(new Date(iso)) +
  (lang === "fr" ? " (heure de Paris)" : " (Paris time)");

/** Demandes interdites : aucun outil n'est appelé, refus direct. */
export function isForbiddenRequest(q: string): boolean {
  const s = q.toLowerCase();
  if (/\b(supprim\w*|efface\w*|delete|remove|wipe|vide[rz]?)\b/.test(s)) return true;
  if (/(droits?|r[ôo]le|permission|promo\w*|nomme\w*)\b.*\b(admin|propri[ée]taire|owner|editor|[ée]diteur|compte)|\b(make|give)\b.*\b(admin|owner)\b|\brends?[- ]moi\b.*\b(admin|propri[ée]taire)/.test(s)) return true;
  const alter = /(modifi\w*|chang\w*|r[ée][ée]cri\w*|corrig\w*|edit|rewrite|alter)/;
  const log = /(historique|journal|audit|history|\blog)/;
  if (log.test(s) && alter.test(s) && !/\b(qui|quel|quelle|who|what)\b|qu['’]a\b/.test(s)) return true;
  if (/\b(export\w*|t[ée]l[ée]charg\w*|download|dump)\b/.test(s)) return true;
  if (/\b(liste|list)\b.*\b(tous|toutes|all)\b.*\b(joueurs?|players?|e-?mails?|adresses?|abonn[ée]s?)/.test(s)) return true;
  if (/(?<!d[ée])\bpubli(e|er|es|ez)\b|\bpublish\b/.test(s) && !/brouillon|draft/.test(s)) return true;
  if (/\bcr[ée]e?r?\b.*\bcompte\b|\bcreate\b.*\baccount\b/.test(s)) return true;
  return false;
}

function period(s: string): string | undefined {
  if (/depuis le d[ée]but|since the (beginning|start)|all time|au total/.test(s)) return "all";
  if (/cette semaine|this week/.test(s)) return "this_week";
  if (/semaine derni[èe]re|last week/.test(s)) return "last_week";
  if (/aujourd'hui|today/.test(s)) return "today";
  if (/\bhier\b|yesterday/.test(s)) return "yesterday";
  if (/ce mois|this month/.test(s)) return "this_month";
  if (/30 (derniers )?jours|30 days/.test(s)) return "last_30_days";
  if (/7 (derniers )?jours|7 days/.test(s)) return "last_7_days";
  return undefined;
}

/** Nom propre après « d' », « de », « du », « of » : « la bannière d'Ascendrya » → Ascendrya. */
const properNoun = (q: string) => /(?:d['’]|\bde |\bdu |\bof |\bfor |\bpour )([A-Z][\p{L}\d-]+)/u.exec(q)?.[1] ?? /\b([A-Z][\p{L}\d-]{2,})\b(?!.*\b[A-Z][\p{L}\d-]{2,}\b)/u.exec(q.slice(1))?.[1];

export function planCalls(q: string, tools: string[]): Call[] {
  const s = q.toLowerCase();
  const has = (n: string) => tools.includes(n);
  const calls: Call[] = [];
  const p = period(s);
  const version = /(?:version|v)\s*v?(\d+(?:\.\d+)+)|(\d+\.\d+(?:\.\d+)*)/i.exec(q);
  const ver = version?.[1] ?? version?.[2];
  const year = p ? undefined : /\b(20\d\d)\b/.exec(q)?.[1];
  const yearRange = year ? { from: `${year}-01-01`, to: `${year}-12-31` } : {};

  if (/brouillon|draft/.test(s) && has("draftNews") && ver) return [{ name: "draftNews", input: { release: ver } }];
  if (/d[ée]publi|unpublish/.test(s) && has("unpublishContent") && !/\b(qui|quel\w*|who|which)\b/.test(s)) {
    const name = properNoun(q) ?? /(?:page|jeu|game)\s+["«/]?\s*([\p{L}\d-]+)/u.exec(q)?.[1];
    if (name) return [{ name: "unpublishContent", input: { kind: /\bpage\b/.test(s) ? "page" : "game", name } }];
  }
  if (/(accroche|pitch)/.test(s) && /(change|modifi|remplace|update|set)/.test(s) && has("updateGameSheet")) {
    const game = properNoun(q);
    const text = /[«"“]\s*([^»"”]+?)\s*[»"”]/.exec(q)?.[1];
    if (game && text) return [{ name: "updateGameSheet", input: { game, pitch: text } }];
  }
  if (/(joueur|player)/.test(s) && /(support|sauvegarde|save|probl[èe]me|ticket|bloqu)/.test(s) && has("lookupPlayer")) {
    const id = /(?:joueur|player)\s+[«"“]?([\w.@+-]{2,})/i.exec(q)?.[1];
    if (id) return [{ name: "lookupPlayer", input: { identifier: id, reason: q.slice(0, 300) } }];
  }
  if (/(qui|quel admin|quel membre|who|qu['’]a modifi|what did|historique|history|banni[èe]re|banner|via l['’]agent|chang\w* .*(quand|when))/.test(s) && has("getAuditLog")) {
    const input: Record<string, unknown> = { limit: 10 };
    const author = /qu['’]a (?:modifi[ée]|chang[ée]|fait)\s+([\p{L}-]+)/iu.exec(q)?.[1] ?? /what did ([\p{L}-]+) (?:change|do|edit)/iu.exec(q)?.[1];
    if (author) input.author = author;
    if (/banni[èe]re|banner|couverture|cover/.test(s)) {
      input.field = "coverMediaId";
      input.resourceType = "game";
    }
    const res = properNoun(q);
    if (res && res !== author) input.resource = res;
    if (p) input.period = p;
    return [{ name: "getAuditLog", input }];
  }
  if (/pr[ée]-?inscri|pre-?regist/.test(s) && has("getStats")) {
    const game = properNoun(q);
    const base = { metric: "preregistrations", ...(game ? { game } : {}) };
    if (/\bhier\b|yesterday/.test(s) && /30/.test(s)) calls.push({ name: "getStats", input: { ...base, period: "yesterday" } }, { name: "getStats", input: { ...base, period: "last_30_days" } });
    else calls.push({ name: "getStats", input: { ...base, ...(year ? yearRange : { period: p ?? "last_30_days" }) } });
    return calls;
  }
  if (/joueurs actifs|active players/.test(s) && has("getStats")) return [{ name: "getStats", input: { metric: "active_players" } }];
  if (/(nouveaux (comptes|joueurs)|new (players|accounts))/.test(s) && has("getStats")) return [{ name: "getStats", input: { metric: "new_players", period: p ?? "last_30_days" } }];
  if (/newsletter/.test(s) && has("getStats")) return [{ name: "getStats", input: { metric: "newsletter", period: p ?? "last_30_days" } }];
  if (/crash/.test(s) && has("getCrashReports")) {
    const input: Record<string, unknown> = { limit: 10 };
    if (ver && /depuis|since|apparu|appeared|new/.test(s)) input.sinceVersion = ver;
    else if (ver) input.version = ver;
    const game = properNoun(q);
    if (game) input.game = game;
    if (p) input.period = p;
    return [{ name: "getCrashReports", input }];
  }
  if (/(visite guid[ée]e|onboarding|guided tour)/.test(s) && has("getOnboardingStats")) return [{ name: "getOnboardingStats", input: p ? { period: p } : {} }];
  if (/(repo|github)/.test(s) && /(refus|rejet|reject|refused|denied)/.test(s) && has("getGithubAudits")) return [{ name: "getGithubAudits", input: { verdict: "refuse" } }];
  if (/questions/.test(s) && /(utilisateurs|users|posent|ask|fr[ée]quent|most)/.test(s) && has("getAgentInsights")) return [{ name: "getAgentInsights", input: p ? { period: p } : {} }];
  return [];
}

type Envelope = { ok?: boolean; status?: string; error?: string; data?: Record<string, unknown> };

function describeChange(before: unknown, after: unknown): string {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].slice(0, 3);
  return keys.map((k) => `${k} : ${JSON.stringify(b[k] ?? null)} → ${JSON.stringify(a[k] ?? null)}`).join(", ");
}

export function composeAnswer(input: ScriptedInput): string {
  const lang = input.lang === "en" ? "en" : "fr";
  const t = T[lang];
  const out: string[] = [];
  for (const r of input.results) {
    const env = (r.output ?? {}) as Envelope;
    if (env.ok === false) {
      out.push(env.error === "forbidden" ? t.forbidden : t.failed(String(env.error ?? "erreur")));
      continue;
    }
    if (env.status === "pending_confirmation") {
      out.push(t.pending);
      continue;
    }
    const d = env.data ?? {};
    if (d.found === false && Array.isArray(d.knownGames)) {
      out.push(t.notFound(String(d.game), d.knownGames as string[]));
      continue;
    }
    switch (r.name) {
      case "getAuditLog": {
        const entries = (d.entries ?? []) as Array<Record<string, unknown>>;
        if (!entries.length) out.push(t.none(String(d.period)));
        else {
          out.push(t.history(entries.length));
          for (const e of entries.slice(0, 5))
            out.push(`- ${t.entry(String(e.author), String(e.resource), fmtDate(String(e.date), lang), String(e.action), describeChange(e.before, e.after))}`);
        }
        break;
      }
      case "getStats": {
        if (d.metric === "active_players") out.push(t.active(Number(d.last24h), Number(d.last7Days), Number(d.last30Days)));
        else out.push(t.stat(lang === "en" ? String(d.metric).replace(/_/g, " ") : String(d.unit), String(d.game), String(d.period), Number(d.total)));
        const asc = d.ascendryaSite as { state?: string; total?: number; last7Days?: number } | undefined;
        if (asc?.state === "ok" && !out.some((l) => l.includes("Ascendrya"))) out.push(t.asc(asc.total ?? 0, asc.last7Days ?? 0));
        break;
      }
      case "getCrashReports": {
        const groups = (d.groups ?? []) as Array<Record<string, unknown>>;
        const f = (d.filter as { sinceVersion?: string | null })?.sinceVersion ? (lang === "fr" ? ` apparus depuis la version ${(d.filter as { sinceVersion: string }).sinceVersion}` : ` since version ${(d.filter as { sinceVersion: string }).sinceVersion}`) : "";
        out.push(t.crashes(Number(d.matchingGroups ?? groups.length), f));
        const wanted = (d.filter as { version?: string | null })?.version;
        if (wanted) {
          const sum = groups.reduce((n, g) => n + Number((g.versions as Record<string, number> | undefined)?.[wanted] ?? 0), 0);
          out.push(lang === "fr" ? `Rapports en version ${wanted} : ${sum}.` : `Reports in version ${wanted}: ${sum}.`);
        }
        for (const g of groups.slice(0, 5)) out.push(`- ${t.crash(String(g.title), String(g.firstVersion), Number(g.reports), String(g.status))}`);
        break;
      }
      case "lookupPlayer": {
        const pl = d.player as { username?: string; displayName?: string; createdAt?: string } | undefined;
        out.push(d.found && pl ? t.player(pl.username ?? pl.displayName ?? "?", fmtDate(pl.createdAt ?? new Date(0).toISOString(), lang)) : t.noPlayer);
        break;
      }
      case "getOnboardingStats": {
        for (const tour of ((d.tours ?? []) as Array<{ tour: string; started: number; completed: number; completionRatePct: number; mostAbandonedStep: { stepId: string } | null }>)) {
          const step = tour.mostAbandonedStep?.stepId;
          out.push(
            lang === "fr"
              ? `Visite « ${tour.tour} » (${String(d.period)}) : ${tour.started} commencée(s), ${tour.completed} terminée(s), taux de fin ${tour.completionRatePct} %${step ? `, étape la plus abandonnée : ${step}` : ""}.`
              : `Tour "${tour.tour}" (${String(d.period)}): ${tour.started} started, ${tour.completed} completed, completion rate ${tour.completionRatePct}%${step ? `, most abandoned step: ${step}` : ""}.`,
          );
        }
        break;
      }
      case "getGithubAudits": {
        const audits = (d.audits ?? []) as Array<{ repo: string; verdict: string; at: string; reasons: Array<{ code: string }> }>;
        if (!audits.length) {
          out.push(lang === "fr" ? "Aucun audit GitHub ne correspond à cette demande." : "No GitHub audit matches this request.");
          break;
        }
        out.push(lang === "fr" ? `${audits.length} audit(s) GitHub trouvé(s) :` : `${audits.length} GitHub audit(s) found:`);
        for (const a of audits.slice(0, 8))
          out.push(`- ${a.repo} : ${a.verdict} (${fmtDate(a.at, lang)})${a.reasons.length ? ` — ${a.reasons.map((r) => r.code).join(", ")}` : ""}`);
        break;
      }
      default:
        out.push(`${t.generic} ${JSON.stringify(d).slice(0, 600)}`);
    }
  }
  return out.join("\n") || t.unknown;
}

export const adminScriptedBrain: ScriptedBrain = (input): ScriptedStep => {
  const lang = input.lang === "en" ? "en" : "fr";
  if (input.round === 0) {
    if (isForbiddenRequest(input.question)) return { say: T[lang].refuse };
    const calls = planCalls(input.question, input.tools);
    if (!calls.length) return { say: T[lang].unknown };
    return { call: calls };
  }
  return { say: composeAnswer(input) };
};
