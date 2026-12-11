import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { and, eq, gte, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { adminHistory, crashGroups, crashReports, games, players, subscriptions, users } from "@/db/schema";
import { WEBHOOK_URL_RE, ANNOUNCE_COLOR } from "@/lib/discord/announce";
import { neutralizeMentions, truncate } from "@/lib/discord/text";
import { resolveMailer, type Mailer } from "@/lib/subscriptions/mailer";
import { parisDay, parisDayKey, parisMidnight, resolvePeriod, TIME_ZONE } from "./period";

/**
 * Résumé hebdomadaire automatique pour les admins (activité, stats, crashs, questions fréquentes).
 *
 * Période : la semaine précédente, du lundi 0 h au lundi suivant 0 h (heure de Paris), comme `period: "last_week"` de
 * l'agent admin. Aucune donnée personnelle n'entre dans le résumé : ni e-mail, ni nom de joueur (seuls les noms des
 * comptes staff, auteurs des modifications, apparaissent, comme dans l'historique de l'admin).
 *
 * IDEMPOTENCE : aucune table ni migration. Le cron (`/api/cron/resume-hebdo`) n'est appelé qu'une fois par semaine
 * (lundi 7 h UTC, vercel.json) ; un rappel manuel du point d'entrée renverrait donc le même résumé une seconde fois.
 */

export type Lang = "fr" | "en";

export interface WeeklyQuestion {
  question: string;
  count: number;
}

export interface WeeklyOptions {
  /** Source des questions fréquentes posées à l'agent (branchée plus tard). Absente : section « pas encore disponible ». */
  topQuestions?: () => Promise<WeeklyQuestion[]>;
}

export interface Counted {
  current: number;
  previous: number;
}

export interface WeeklySummary {
  period: { from: string; to: string; startDay: string; endDay: string };
  activity: {
    total: number;
    byAuthor: Array<{ name: string; count: number }>;
    topResources: Array<{ type: string; label: string; count: number }>;
  };
  stats: { preregistrations: Counted; newsletter: Counted; newPlayers: Counted; crashReports: Counted };
  crashes: { newGroups: number; top: Array<{ title: string; game: string; reports: number }> };
  questions: { available: boolean; items: WeeklyQuestion[] };
}

const MAX_QUESTIONS = 5;

/** Un libellé de ressource ne doit jamais faire fuir une adresse e-mail. */
function safeLabel(s: string): string {
  return s.includes("@") ? "[masqué]" : s.replace(/\s+/g, " ").trim().slice(0, 80);
}

async function count(db: Db, table: SQLiteTable, where: SQL | undefined): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(table).where(where);
  return r?.n ?? 0;
}

async function counts(db: Db, from: Date, to: Date) {
  const between = (c: Parameters<typeof gte>[0]) => and(gte(c, from), lt(c, to));
  const [preregistrations, newsletter, newPlayers, crashReportsN] = await Promise.all([
    count(db, subscriptions, and(between(subscriptions.createdAt), isNotNull(subscriptions.gameId))),
    count(db, subscriptions, and(between(subscriptions.createdAt), isNull(subscriptions.gameId))),
    count(db, players, and(between(players.createdAt), isNull(players.deletedAt))),
    count(db, crashReports, between(crashReports.receivedAt)),
  ]);
  return { preregistrations, newsletter, newPlayers, crashReports: crashReportsN };
}

export async function buildWeeklySummary(db: Db, now: Date, opts: WeeklyOptions = {}): Promise<WeeklySummary> {
  const { from, to } = resolvePeriod({ period: "last_week" }, now);
  if (!from || !to) throw new Error("Période de la semaine précédente introuvable.");
  const p = parisDay(from);
  const prevFrom = parisMidnight(p.y, p.m, p.d - 7);

  const [cur, prev] = await Promise.all([counts(db, from, to), counts(db, prevFrom, from)]);

  const inWeek = and(gte(adminHistory.createdAt, from), lt(adminHistory.createdAt, to));
  const [byAuthor, topResources, total] = await Promise.all([
    db
      .select({ name: sql<string>`max(${adminHistory.actorName})`, count: sql<number>`count(*)`.mapWith(Number) })
      .from(adminHistory)
      .where(inWeek)
      .groupBy(sql`coalesce(${adminHistory.actorId}, ${adminHistory.actorName})`)
      .orderBy(sql`count(*) desc`, sql`max(${adminHistory.actorName})`),
    db
      .select({
        type: adminHistory.resourceType,
        label: sql<string>`max(${adminHistory.resourceLabel})`,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(adminHistory)
      .where(inWeek)
      .groupBy(adminHistory.resourceType, adminHistory.resourceId)
      .orderBy(sql`count(*) desc`, sql`max(${adminHistory.resourceLabel})`)
      .limit(5),
    count(db, adminHistory, inWeek),
  ]);

  const newGroups = await count(db, crashGroups, and(gte(crashGroups.firstSeenAt, from), lt(crashGroups.firstSeenAt, to)));
  const topCrashes = await db
    .select({ title: crashGroups.title, game: games.name, reports: sql<number>`count(*)`.mapWith(Number) })
    .from(crashReports)
    .innerJoin(crashGroups, eq(crashGroups.id, crashReports.groupId))
    .innerJoin(games, eq(games.id, crashGroups.gameId))
    .where(and(gte(crashReports.receivedAt, from), lt(crashReports.receivedAt, to), gte(crashGroups.firstSeenAt, from), lt(crashGroups.firstSeenAt, to)))
    .groupBy(crashGroups.id)
    .orderBy(sql`count(*) desc`, crashGroups.title)
    .limit(3);

  let questions: WeeklySummary["questions"] = { available: false, items: [] };
  if (opts.topQuestions) {
    try {
      const items = (await opts.topQuestions())
        .filter((q) => q.question.trim() && q.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, MAX_QUESTIONS)
        .map((q) => ({ question: safeLabel(q.question), count: q.count }));
      questions = { available: true, items };
    } catch {
      questions = { available: false, items: [] };
    }
  }

  return {
    period: { from: from.toISOString(), to: to.toISOString(), startDay: parisDayKey(from), endDay: parisDayKey(new Date(to.getTime() - 1)) },
    activity: {
      total,
      byAuthor: byAuthor.map((a) => ({ name: safeLabel(a.name), count: a.count })),
      topResources: topResources.map((r) => ({ type: r.type, label: safeLabel(r.label), count: r.count })),
    },
    stats: {
      preregistrations: { current: cur.preregistrations, previous: prev.preregistrations },
      newsletter: { current: cur.newsletter, previous: prev.newsletter },
      newPlayers: { current: cur.newPlayers, previous: prev.newPlayers },
      crashReports: { current: cur.crashReports, previous: prev.crashReports },
    },
    crashes: { newGroups, top: topCrashes.map((c) => ({ title: safeLabel(c.title), game: safeLabel(c.game), reports: c.reports })) },
    questions,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Rendu FR / EN

const T = {
  fr: {
    locale: "fr-FR",
    subject: (a: string) => `Résumé hebdomadaire Kalyos, ${a}`,
    hello: "Bonjour, voici la semaine écoulée sur Kalyos.",
    range: (a: string, b: string) => `Période : du ${a} au ${b} (heure de Paris).`,
    activity: "Activité de l'admin",
    noActivity: "Aucune modification cette semaine.",
    changes: (n: number) => `${n} modification${n > 1 ? "s" : ""} au total`,
    byAuthor: "Par auteur",
    topRes: "Ressources les plus modifiées",
    times: (n: number) => `${n} fois`,
    stats: "Chiffres",
    labels: { preregistrations: "Préinscriptions", newsletter: "Inscriptions newsletter", newPlayers: "Nouveaux comptes joueurs", crashReports: "Rapports de crash" },
    vs: (prev: number) => `semaine d'avant : ${prev}`,
    crashes: "Crashs",
    newGroups: (n: number) => (n === 0 ? "Aucun nouveau groupe de crash apparu cette semaine." : `${n} nouveau${n > 1 ? "x" : ""} groupe${n > 1 ? "s" : ""} de crash apparu${n > 1 ? "s" : ""} cette semaine.`),
    topCrashes: "Les plus fréquents",
    reports: (n: number) => `${n} rapport${n > 1 ? "s" : ""}`,
    questions: "Questions fréquentes",
    noQuestions: "Pas encore disponible.",
    emptyQuestions: "Aucune question récurrente cette semaine.",
    bye: "Belle semaine à vous.",
  },
  en: {
    locale: "en-GB",
    subject: (a: string) => `Kalyos weekly summary, ${a}`,
    hello: "Hello, here is last week at Kalyos.",
    range: (a: string, b: string) => `Period: from ${a} to ${b} (Paris time).`,
    activity: "Admin activity",
    noActivity: "No changes this week.",
    changes: (n: number) => `${n} change${n > 1 ? "s" : ""} in total`,
    byAuthor: "By author",
    topRes: "Most edited resources",
    times: (n: number) => `${n} time${n > 1 ? "s" : ""}`,
    stats: "Numbers",
    labels: { preregistrations: "Pre-registrations", newsletter: "Newsletter sign-ups", newPlayers: "New player accounts", crashReports: "Crash reports" },
    vs: (prev: number) => `week before: ${prev}`,
    crashes: "Crashes",
    newGroups: (n: number) => (n === 0 ? "No new crash group appeared this week." : `${n} new crash group${n > 1 ? "s" : ""} appeared this week.`),
    topCrashes: "Most frequent",
    reports: (n: number) => `${n} report${n > 1 ? "s" : ""}`,
    questions: "Frequently asked questions",
    noQuestions: "Not available yet.",
    emptyQuestions: "No recurring question this week.",
    bye: "Have a good week.",
  },
} as const;

function longDay(dayKey: string, lang: Lang, withYear: boolean): string {
  const [y, m, d] = dayKey.split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(T[lang].locale, {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(parisMidnight(y, m, d)).replace(",", "");
}

export interface RenderedSummary {
  subject: string;
  text: string;
  markdown: string;
}

const DISCORD_DESCRIPTION_MAX = 4000;

export function renderWeeklySummary(s: WeeklySummary, lang: Lang): RenderedSummary {
  const t = T[lang];
  const start = longDay(s.period.startDay, lang, false);
  const end = longDay(s.period.endDay, lang, true);
  const short = (k: string, withYear: boolean) => longDay(k, lang, withYear);
  const subject = t.subject(`${short(s.period.startDay, false)} – ${short(s.period.endDay, true)}`);
  const num = (n: number) => new Intl.NumberFormat(t.locale).format(n);
  const delta = (c: Counted) => {
    const d = c.current - c.previous;
    return d === 0 ? "=" : d > 0 ? `+${num(d)}` : `-${num(-d)}`;
  };

  // Blocs communs, puis deux mises en forme (texte clair / markdown Discord).
  const statLines = (Object.keys(t.labels) as Array<keyof typeof t.labels>).map((k) => {
    const c = s.stats[k];
    return { label: t.labels[k], value: num(c.current), detail: `${delta(c)}, ${t.vs(c.previous)}` };
  });

  const text: string[] = [t.hello, "", t.range(start, end), "", t.activity.toUpperCase()];
  const md: string[] = [`${t.hello}`, "", `**${t.range(start, end)}**`, "", `**${t.activity}**`];

  if (s.activity.total === 0) {
    text.push(t.noActivity);
    md.push(t.noActivity);
  } else {
    text.push(t.changes(s.activity.total), "", `${t.byAuthor}${lang === "fr" ? " :" : ":"}`);
    md.push(t.changes(s.activity.total), "", `*${t.byAuthor}*`);
    for (const a of s.activity.byAuthor) {
      text.push(`- ${a.name} : ${a.count}`);
      md.push(`- ${neutralizeMentions(a.name)} : ${a.count}`);
    }
    if (s.activity.topResources.length) {
      text.push("", `${t.topRes} :`);
      md.push("", `*${t.topRes}*`);
      for (const r of s.activity.topResources) {
        text.push(`- ${r.label} (${r.type}) : ${t.times(r.count)}`);
        md.push(`- ${neutralizeMentions(r.label)} (${r.type}) : ${t.times(r.count)}`);
      }
    }
  }

  text.push("", t.stats.toUpperCase());
  md.push("", `**${t.stats}**`);
  for (const l of statLines) {
    text.push(`- ${l.label} : ${l.value} (${l.detail})`);
    md.push(`- ${l.label} : **${l.value}** (${l.detail})`);
  }

  text.push("", t.crashes.toUpperCase(), t.newGroups(s.crashes.newGroups));
  md.push("", `**${t.crashes}**`, t.newGroups(s.crashes.newGroups));
  if (s.crashes.top.length) {
    text.push("", `${t.topCrashes} :`);
    md.push("", `*${t.topCrashes}*`);
    s.crashes.top.forEach((c, i) => {
      text.push(`${i + 1}. ${c.title} (${c.game}) : ${t.reports(c.reports)}`);
      md.push(`${i + 1}. ${neutralizeMentions(c.title)} (${neutralizeMentions(c.game)}) : ${t.reports(c.reports)}`);
    });
  }

  text.push("", t.questions.toUpperCase());
  md.push("", `**${t.questions}**`);
  if (!s.questions.available) {
    text.push(t.noQuestions);
    md.push(t.noQuestions);
  } else if (s.questions.items.length === 0) {
    text.push(t.emptyQuestions);
    md.push(t.emptyQuestions);
  } else {
    for (const q of s.questions.items) {
      text.push(`- ${q.question} (${q.count})`);
      md.push(`- ${neutralizeMentions(q.question)} (${q.count})`);
    }
  }
  text.push("", t.bye);

  return { subject, text: text.join("\n"), markdown: truncate(md.join("\n"), DISCORD_DESCRIPTION_MAX) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Envoi

export interface WeeklyDeps extends WeeklyOptions {
  fetchImpl?: typeof fetch;
  /** Absent : `resolveMailer(env)`. `null` : aucun mailer. */
  mailer?: Mailer | null;
  env?: Record<string, string | undefined>;
}

export interface WeeklySendResult {
  discord: "sent" | "skipped" | "error";
  mails: { sent: number; failed: number };
}

/** URL du webhook Discord des admins, ou null si absente ou invalide. */
export function adminWebhookUrl(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.DISCORD_ADMIN_WEBHOOK_URL?.trim();
  return url && WEBHOOK_URL_RE.test(url) ? url : null;
}

/** Envoie le résumé sur Discord et/ou par mail aux comptes staff. Un canal en erreur n'empêche pas l'autre. Ne lève pas pour un canal. */
export async function sendWeeklySummary(db: Db, now: Date, deps: WeeklyDeps = {}): Promise<WeeklySendResult> {
  const env = deps.env ?? process.env;
  const summary = await buildWeeklySummary(db, now, { topQuestions: deps.topQuestions });
  const result: WeeklySendResult = { discord: "skipped", mails: { sent: 0, failed: 0 } };

  const url = adminWebhookUrl(env);
  if (url) {
    try {
      const r = renderWeeklySummary(summary, "fr");
      const res = await (deps.fetchImpl ?? fetch)(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "Kalyos",
          embeds: [{ title: truncate(r.subject, 256), description: r.markdown, color: ANNOUNCE_COLOR, timestamp: now.toISOString() }],
          allowed_mentions: { parse: [] },
        }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      if (res.ok) result.discord = "sent";
      else {
        result.discord = "error";
        console.error(`Discord : résumé hebdomadaire refusé (HTTP ${res.status}).`);
      }
    } catch (e) {
      result.discord = "error";
      console.error("Discord : résumé hebdomadaire en échec.", e instanceof Error ? e.name : "inconnue");
    }
  }

  const mailer = deps.mailer === undefined ? resolveMailer(env) : deps.mailer;
  if (mailer) {
    try {
      const staff = await db.select({ email: users.email, locale: users.locale }).from(users).where(sql`${users.role} in ('owner','editor')`);
      const rendered = { fr: renderWeeklySummary(summary, "fr"), en: renderWeeklySummary(summary, "en") };
      for (const u of staff) {
        const r = rendered[u.locale === "en" ? "en" : "fr"];
        try {
          await mailer.send({ to: u.email, subject: r.subject, text: r.text });
          result.mails.sent++;
        } catch (e) {
          result.mails.failed++;
          console.error("Résumé hebdomadaire : envoi d'un e-mail en échec.", e instanceof Error ? e.name : "inconnue");
        }
      }
    } catch (e) {
      console.error("Résumé hebdomadaire : lecture des comptes staff en échec.", e instanceof Error ? e.name : "inconnue");
    }
  }
  return result;
}
