/**
 * Rangement des jeux en dossiers et sous-dossiers (logique pure, utilisable côté client).
 *
 * Règle du studio : un niveau (accueil ou dossier) montre 6 éléments au plus, jeux et dossiers confondus. Au-delà, on crée un
 * dossier. Seul ce que voit un visiteur compte : les jeux publiés, et les dossiers qui en contiennent au moins un.
 */
export const MAX_PER_LEVEL = 6;

/** Nombre de jeux à partir duquel « Tous les jeux » propose la recherche et les filtres. */
export const SEARCH_FROM = 10;

export type FolderRow = { id: string; slug: string; name: string; parentId: string | null; sortOrder: number };
export type GameRow = { slug: string; name: string; folderId: string | null; sortOrder: number };

export type FolderNode<G> = {
  kind: "folder";
  id: string;
  slug: string;
  name: string;
  items: LevelItem<G>[];
  /** Nombre de jeux du dossier, sous-dossiers compris. */
  count: number;
};
export type GameNode<G> = { kind: "game"; game: G };
export type LevelItem<G> = GameNode<G> | FolderNode<G>;

type Entry<G> = { item: LevelItem<G>; order: number; name: string };

/** Ordre d'un niveau : `sort_order`, commun aux jeux et aux dossiers ; à égalité, le dossier d'abord, puis le nom. */
const byOrder = <G>(a: Entry<G>, b: Entry<G>) =>
  a.order - b.order || Number(a.item.kind === "game") - Number(b.item.kind === "game") || a.name.localeCompare(b.name, "fr");

/**
 * Arbre de l'accueil. Les dossiers vides sont retirés, sauf avec `keepEmpty` (admin). Un jeu dont le dossier n'est pas atteignable
 * (données incohérentes) revient à l'accueil : aucun jeu ne disparaît.
 */
export function buildTree<G extends GameRow>(folders: readonly FolderRow[], games: readonly G[], { keepEmpty = false } = {}): LevelItem<G>[] {
  const seen = new Set<string>();
  const level = (parentId: string | null): Entry<G>[] => [
    ...folders
      .filter((f) => f.parentId === parentId && !seen.has(f.id))
      .map((f): Entry<G> => {
        seen.add(f.id);
        const items = sorted(level(f.id));
        return { item: { kind: "folder", id: f.id, slug: f.slug, name: f.name, items, count: flattenGames(items).length }, order: f.sortOrder, name: f.name };
      })
      .filter((e) => keepEmpty || (e.item.kind === "folder" && e.item.count > 0)),
    ...games.filter((g) => g.folderId === parentId).map(gameEntry),
  ];
  const root = level(null);
  root.push(...games.filter((g) => g.folderId !== null && !seen.has(g.folderId)).map(gameEntry));
  return sorted(root);
}

const gameEntry = <G extends GameRow>(game: G): Entry<G> => ({ item: { kind: "game", game }, order: game.sortOrder, name: game.name });
const sorted = <G>(entries: Entry<G>[]): LevelItem<G>[] => entries.sort(byOrder).map((e) => e.item);

/** Tous les jeux, dans l'ordre où on les rencontre en ouvrant les dossiers. */
export function flattenGames<G>(items: readonly LevelItem<G>[]): G[] {
  return items.flatMap((i) => (i.kind === "game" ? [i.game] : flattenGames(i.items)));
}

/** Même arbre, avec d'autres données de jeu (pour n'envoyer au navigateur que ce qu'il affiche). */
export function mapGames<G, H>(items: readonly LevelItem<G>[], fn: (game: G) => H): LevelItem<H>[] {
  return items.map((i) => (i.kind === "game" ? { kind: "game", game: fn(i.game) } : { ...i, items: mapGames(i.items, fn) }));
}

/** Dossiers à ouvrir depuis l'accueil pour atteindre `match`, le dossier trouvé compris ; `null` s'il n'existe pas. */
export function findFolder<G>(items: readonly LevelItem<G>[], match: (folder: FolderNode<G>) => boolean): FolderNode<G>[] | null {
  for (const i of items) {
    if (i.kind !== "folder") continue;
    if (match(i)) return [i];
    const below = findFolder(i.items, match);
    if (below) return [i, ...below];
  }
  return null;
}

/** Dossiers qui mènent à un jeu (aucun s'il est à l'accueil ou inconnu). */
export function gameTrail<G extends { slug: string }>(items: readonly LevelItem<G>[], slug: string): FolderNode<G>[] {
  return findFolder(items, (f) => f.items.some((i) => i.kind === "game" && i.game.slug === slug)) ?? [];
}

/**
 * Premier niveau qu'un changement ferait dépasser (ou dépasser davantage) la limite : `{ folder: null }` pour l'accueil. Un niveau
 * déjà trop plein qui se vide ou ne change pas ne bloque rien.
 */
export function overflow<G, H>(before: readonly LevelItem<G>[], after: readonly LevelItem<H>[]): { folder: FolderNode<H> | null } | null {
  const sizes = new Map<string | null, number>();
  const measure = (items: readonly LevelItem<G>[], id: string | null) => {
    sizes.set(id, items.length);
    for (const i of items) if (i.kind === "folder") measure(i.items, i.id);
  };
  measure(before, null);
  const check = (items: readonly LevelItem<H>[], folder: FolderNode<H> | null): { folder: FolderNode<H> | null } | null => {
    if (items.length > MAX_PER_LEVEL && items.length > (sizes.get(folder?.id ?? null) ?? 0)) return { folder };
    for (const i of items) {
      const found = i.kind === "folder" ? check(i.items, i) : null;
      if (found) return found;
    }
    return null;
  };
  return check(after, null);
}
