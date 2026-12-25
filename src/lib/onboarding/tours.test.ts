import { describe, expect, it, vi } from "vitest";
import { fr } from "@/i18n/fr";
import { en } from "@/i18n/en";
import type { GameStatus } from "@/db/schema";
import { buildAdminTour } from "./admin-tour";
import type { AdminState, GameState, ReleaseState, StudioState } from "./state";
import { plainParagraph } from "./state";
import { assistantQuestions, buildUserTour, MAX_RELEASED_STEPS, type UserTourContext } from "./user-tour";
import { buildWhatsNewTour, diffSnapshot, parseSnapshot, takeSnapshot } from "./whats-new";

// state.ts lit la configuration des agents (module serveur) : neutralisé pour ces tests purs.
vi.mock("server-only", () => ({}));

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 1, 12);

let releaseSeq = 0;
const release = (tag: string, publishedAt: number, prerelease = false): ReleaseState => ({
  id: `r${++releaseSeq}`,
  tag,
  name: `Version ${tag}`,
  htmlUrl: `https://github.com/ErwannL/x/releases/tag/${tag}`,
  publishedAt,
  prerelease,
});

const game = (slug: string, status: GameStatus, over: Partial<GameState> = {}): GameState => ({
  id: `id-${slug}`,
  slug,
  name: slug.charAt(0).toUpperCase() + slug.slice(1),
  pitch: `Pitch de ${slug}.`,
  genre: "Idle game",
  status,
  placeholder: false,
  externalUrl: null,
  releases: [],
  achievements: 0,
  leaderboards: 0,
  cloudSaves: false,
  ...over,
});

const studio = (games: GameState[]): StudioState => ({ games, studioText: "", features: ["guided-tour", "whats-new"] });
const anon: UserTourContext = { lang: "fr", audience: "anon", name: null, discordUrl: null };
const player: UserTourContext = {
  lang: "fr",
  audience: "player",
  name: "Bob",
  discordUrl: "https://discord.gg/kalyos",
  player: { hasUsername: true, hasEmail: false, subscriptions: [null], linkedGames: 1, saves: 2, unlockedAchievements: 3 },
};
const ids = (steps: { id: string }[]) => steps.map((s) => s.id);
const step = (tour: { steps: { id: string }[] }, id: string) => tour.steps.find((s) => s.id === id) as ReturnType<typeof buildUserTour>["steps"][number];

describe("visite utilisateur générée à partir des données", () => {
  it("1 projet (sorti) : bienvenue chiffrée, puis le jeu détaillé avec ses fonctionnalités", () => {
    const asc = game("ascendrya", "sorti", {
      releases: [release("v1.2", T0), release("v1.3-beta", T0 + DAY, true)],
      achievements: 12,
      leaderboards: 2,
      cloudSaves: true,
      externalUrl: "https://ascendrya.com/",
    });
    const tour = buildUserTour(studio([asc]), anon);
    expect(tour.kind).toBe("user");
    expect(ids(tour.steps)).toEqual(["welcome", "projects", "project-ascendrya", "account", "assistant", "finish"]);
    expect(step(tour, "welcome").body).toContain("Aujourd'hui : 1 projet (1 sorti).");
    const detail = step(tour, "project-ascendrya");
    expect(detail.title).toBe("Ascendrya, sorti");
    // La dernière version stable, pas la préversion.
    expect(detail.body.join(" ")).toContain("Dernière version : v1.2");
    expect(detail.items?.map((i) => i.label)).toEqual(["12 succès à débloquer", "2 classements", fr.onboarding.user.cloudSaves, fr.onboarding.user.visitSite]);
    expect(step(tour, "projects").items?.[0]).toMatchObject({ label: "Ascendrya", detail: "sorti · v1.2", href: "https://ascendrya.com/" });
  });

  it("3 projets de statuts différents : sorti détaillé, en construction montrable détaillé, prévu en une ligne", () => {
    const tour = buildUserTour(
      studio([
        game("ascendrya", "sorti", { releases: [release("v1.0", T0)] }),
        game("riftline", "en-cours", { externalUrl: "https://riftline.example/", releases: [release("v0.3", T0, true)] }),
        game("deep-sweep", "en-projet"),
      ]),
      anon,
    );
    expect(ids(tour.steps)).toEqual(["welcome", "projects", "project-ascendrya", "project-riftline", "account", "assistant", "finish"]);
    const overview = step(tour, "projects");
    expect(overview.body).toEqual([
      "Aujourd'hui : 3 projets (1 sorti, 1 en construction et 1 prévu).",
      "Ascendrya est sorti : on vous le présente juste après.",
      "Les 2 autres sont en construction ou prévus.",
    ]);
    expect(overview.items?.map((i) => i.detail)).toEqual(["sorti · v1.0", "en construction · v0.3", "prévu"]);
    const building = step(tour, "project-riftline");
    expect(building.title).toBe("Riftline, en construction");
    expect(building.body).toContain("Dernière préversion : v0.3, publiée le 1 décembre 2026.");
    // Le projet prévu n'a pas d'étape à lui.
    expect(ids(tour.steps)).not.toContain("project-deep-sweep");
  });

  it("récapitulatif des projets : sortis d'abord, puis en construction, puis prévus, quel que soit l'ordre du site", () => {
    const tour = buildUserTour(
      studio([game("deep-sweep", "en-projet"), game("riftline", "en-cours"), game("ascendrya", "sorti"), game("lanterne", "sorti")]),
      anon,
    );
    expect(step(tour, "projects").items?.map((i) => i.id)).toEqual([
      "project-ascendrya",
      "project-lanterne",
      "project-riftline",
      "project-deep-sweep",
    ]);
  });

  it("exemple du cahier des charges : un seul jeu sorti, détaillé, et les 4 autres en construction ou prévus", () => {
    const tour = buildUserTour(
      studio([
        game("ascendrya", "sorti"),
        game("projet-2", "en-cours", { placeholder: true }),
        game("projet-3", "en-cours", { placeholder: true }),
        game("projet-5", "en-projet", { placeholder: true }),
        game("projet-6", "en-projet", { placeholder: true }),
      ]),
      anon,
    );
    expect(step(tour, "projects").body.slice(1)).toEqual([
      "Ascendrya est sorti : on vous le présente juste après.",
      "Les 4 autres sont en construction ou prévus.",
    ]);
    // Projets provisoires : rien de montrable, donc pas d'étape de détail.
    expect(ids(tour.steps).filter((i) => i.startsWith("project-"))).toEqual(["project-ascendrya"]);
  });

  it("6 projets : le détail est plafonné, tous restent listés dans « Nos projets »", () => {
    const six = ["a", "b", "c", "d", "e", "f"].map((s, i) => game(`jeu-${s}`, (["sorti", "sorti", "sorti", "sorti", "en-cours", "en-projet"] as const)[i]!));
    const tour = buildUserTour(studio(six), anon);
    expect(step(tour, "projects").items).toHaveLength(6);
    expect(ids(tour.steps).filter((i) => i.startsWith("project-"))).toHaveLength(MAX_RELEASED_STEPS + 1);
    expect(step(tour, "welcome").body).toContain("Aujourd'hui : 6 projets (4 sortis, 1 en construction et 1 prévu).");
  });

  it("aucun projet : la visite le dit sans inventer", () => {
    const tour = buildUserTour(studio([]), anon);
    expect(step(tour, "projects").body).toEqual([fr.onboarding.user.projectsNone]);
    expect(step(tour, "welcome").body).toContain(fr.onboarding.user.counts(0, 0, 0, 0));
  });

  it("joueur connecté : trois étapes sur /compte, chiffres de son compte, checklist cochée d'après ses données", () => {
    const tour = buildUserTour(studio([game("ascendrya", "en-cours"), game("projet-5", "en-projet", { name: "Projet 5" })]), player);
    expect(ids(tour.steps)).toEqual([
      "welcome",
      "projects",
      "project-ascendrya",
      "account-subscriptions",
      "account-games",
      "account-privacy",
      "assistant",
      "finish",
    ]);
    expect(step(tour, "welcome").title).toBe("Bienvenue chez Kalyos, Bob !");
    expect(step(tour, "account-subscriptions")).toMatchObject({ route: "/compte", target: '[data-tour="account-subscriptions"]' });
    expect(step(tour, "account-subscriptions").body[0]).toContain("Vous suivez déjà 1 liste. Préinscriptions ouvertes : Projet 5.");
    expect(step(tour, "account-games").body[0]).toContain("2 sauvegardes dans le cloud et 3 succès débloqués");
    const finish = step(tour, "finish");
    expect(finish.checklist).toBe(true);
    expect(finish.items).toEqual([
      { id: "profile", label: "Compléter votre profil", detail: "il manque : une adresse e-mail", href: "/compte", done: false },
      { id: "subscribe", label: "Vous inscrire à un jeu", detail: "Projet 5", href: "/compte", done: false },
      { id: "discord", label: "Rejoindre le Discord du studio", href: "https://discord.gg/kalyos" },
    ]);
  });

  it("aucun jeu en projet : pas de préinscription annoncée, ni de case « Vous inscrire à un jeu » impossible à cocher", () => {
    const s = studio([game("ascendrya", "en-cours"), game("octorail", "sorti")]);
    const tour = buildUserTour(s, player);
    expect(step(tour, "account-subscriptions").body[0]).not.toContain("Préinscriptions ouvertes");
    expect(step(tour, "finish").items?.map((i) => i.id)).toEqual(["profile", "discord"]);
    expect(step(buildUserTour(s, anon), "account").items?.[0]?.label).toBe("Préinscriptions : aucune ouverte pour l'instant");
    expect(step(buildUserTour(s, anon), "finish").items?.map((i) => i.id)).not.toContain("subscribe");
    expect(assistantQuestions(s, player).join(" ")).not.toContain("préinscrit");
    // Déjà préinscrit à un jeu passé « en cours » depuis : la case reste, cochée.
    const subscribed = { ...player, player: { ...player.player!, subscriptions: ["id-ascendrya"] } };
    expect(step(buildUserTour(s, subscribed), "finish").items?.find((i) => i.id === "subscribe")).toMatchObject({ done: true });
  });

  it("l'étape assistant est facultative (sautée sans le widget) et ses 3 questions viennent des projets réels", () => {
    const s = studio([game("ascendrya", "en-cours", { releases: [release("v1.0", T0)] }), game("projet-5", "en-projet", { name: "Projet 5" })]);
    const tour = buildUserTour(s, player);
    expect(step(tour, "assistant")).toMatchObject({ optional: true, target: '[data-tour="assistant"]' });
    expect(assistantQuestions(s, player)).toEqual([
      "De quand date la dernière mise à jour d'Ascendrya ?",
      "Quels jeux sont en développement ?",
      "Suis-je préinscrit à Projet 5 ?",
    ]);
    expect(assistantQuestions(studio([]), anon)).toHaveLength(3);
  });

  it("en anglais, les textes suivent la langue de la page", () => {
    const tour = buildUserTour(studio([game("ascendrya", "sorti")]), { ...anon, lang: "en" });
    expect(tour.title).toBe(en.onboarding.user.title);
    expect(step(tour, "welcome").body).toContain("Today: 1 project (1 released).");
    expect(step(tour, "project-ascendrya").title).toBe("Ascendrya, out now");
  });

  it("le texte « qui » vient de la page studio en français, du dictionnaire en anglais", () => {
    const s = { ...studio([]), studioText: "Kalyos est le studio d'Erwann, Pierre et Akan." };
    expect(step(buildUserTour(s, anon), "welcome").body[0]).toBe("Kalyos est le studio d'Erwann, Pierre et Akan.");
    expect(step(buildUserTour(s, { ...anon, lang: "en" }), "welcome").body[0]).toBe(en.onboarding.user.who);
    expect(plainParagraph("## Titre\n\nKalyos est **un studio** [indé](https://x).\n\nSuite.")).toBe("Kalyos est un studio indé.");
  });
});

describe("« Quoi de neuf »", () => {
  const base = () => studio([game("ascendrya", "en-cours", { releases: [release("v1.0", T0)] }), game("projet-5", "en-projet")]);

  it("une release ajoutée apparaît, et seulement elle", () => {
    const seen = takeSnapshot(base(), T0 + DAY);
    const now = base();
    const v11 = release("v1.1", T0 + 2 * DAY);
    now.games[0]!.releases.unshift(v11);
    const changes = diffSnapshot(seen, now);
    expect(changes).toEqual([{ kind: "release", gameId: "id-ascendrya", game: "Ascendrya", release: v11, href: v11.htmlUrl }]);
    const tour = buildWhatsNewTour(changes, seen, "fr");
    expect(tour.kind).toBe("whats-new");
    expect(ids(tour.steps)).toEqual([`release-${v11.id}`]);
    expect(tour.steps[0]!.title).toBe("Nouvelle version d'Ascendrya : v1.1");
  });

  it("rien n'a changé : aucune nouveauté (et une carte « rien de neuf » si on la demande)", () => {
    const seen = takeSnapshot(base(), T0 + DAY);
    expect(diffSnapshot(seen, base())).toEqual([]);
    expect(buildWhatsNewTour([], seen, "fr").steps).toEqual([{ id: "nothing-new", title: fr.onboarding.ui.whatsNew, body: [fr.onboarding.ui.nothingNew] }]);
  });

  it("une release importée avec une date ancienne n'est pas une nouveauté", () => {
    const seen = takeSnapshot(base(), T0 + DAY);
    const now = base();
    now.games[0]!.releases.push(release("v0.9", T0 - DAY));
    expect(diffSnapshot(seen, now)).toEqual([]);
  });

  it("nouveau projet, changement de statut et nouvelle fonctionnalité, avec une introduction datée", () => {
    const seen = takeSnapshot(base(), T0 + DAY);
    const now = base();
    now.games[0]!.status = "sorti";
    now.games.push(game("riftline", "en-cours"));
    now.features.push("assistant");
    const changes = diffSnapshot(seen, now);
    expect(changes.map((c) => c.kind)).toEqual(["status", "project", "feature"]);
    const tour = buildWhatsNewTour(changes, seen, "fr");
    expect(ids(tour.steps)).toEqual(["whats-new-intro", "status-id-ascendrya", "new-project-id-riftline", "feature-assistant"]);
    expect(tour.steps[0]!.title).toBe("Quoi de neuf depuis le 2 décembre 2026");
    expect(tour.steps[1]!.body).toEqual(["Ascendrya passe de « en construction » à « sorti »."]);
  });

  it("un jeu dépublié n'est pas une nouveauté ; un instantané illisible est ignoré", () => {
    const seen = takeSnapshot(base(), T0);
    const now = base();
    now.games.pop();
    expect(diffSnapshot(seen, now)).toEqual([]);
    expect(parseSnapshot("{oops")).toBeNull();
    expect(parseSnapshot(JSON.stringify({ v: 2 }))).toBeNull();
    expect(parseSnapshot(JSON.stringify(seen))).toEqual(seen);
  });
});

describe("visite admin", () => {
  const state: AdminState = {
    games: 6,
    published: 5,
    byStatus: { sorti: 1, "en-cours": 3, "en-projet": 2 },
    releases: 4,
    latestRelease: { game: "Ascendrya", tag: "v1.2", publishedAt: T0 },
    media: 9,
    linkedRepos: 2,
    firstGameId: "g1",
  };

  it("présente l'admin, les jeux, les médias, les releases, les liens GitHub et l'agent admin, avec les vrais chiffres", () => {
    const tour = buildAdminTour(state, { lang: "fr", name: "Akan", role: "editor" });
    expect(ids(tour.steps)).toEqual([
      "admin-welcome",
      "admin-dashboard",
      "admin-games",
      "admin-media",
      "admin-releases",
      "admin-github",
      "admin-agent",
      "admin-onboarding-stats",
      "admin-finish",
    ]);
    expect(step(tour, "admin-welcome").body[1]).toBe("En ce moment : 6 jeux (5 publiés), 4 releases et 9 médias.");
    expect(step(tour, "admin-github")).toMatchObject({ route: "/admin/jeux/g1", target: '[data-tour="admin-github"], #githubRepo' });
    expect(step(tour, "admin-agent")).toMatchObject({ optional: true, target: '[data-tour="admin-agent"]' });
    expect(step(tour, "admin-releases").body[1]).toBe("Dernière en date : Ascendrya v1.2, le 1 décembre 2026.");
  });

  it("un propriétaire voit en plus l'étape des comptes du staff ; la langue suit sa préférence", () => {
    const tour = buildAdminTour(state, { lang: "en", name: "Erwann", role: "owner" });
    expect(ids(tour.steps)).toContain("admin-owner");
    expect(tour.title).toBe(en.onboarding.admin.title);
  });
});
