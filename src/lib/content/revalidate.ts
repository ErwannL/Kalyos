import { revalidatePath } from "next/cache";

/**
 * Rafraîchit les pages publiques concernées après une modification admin (en plus de l'ISR). Les jeux n'ont plus de page
 * sur Kalyos (`/jeux/...` redirige vers leur site) : seuls l'accueil (cube) et la presse les affichent.
 */
export function revalidateGames(..._slugs: (string | null | undefined)[]) {
  revalidatePath("/");
  revalidatePath("/presse");
}

export function revalidatePages(...slugs: (string | null | undefined)[]) {
  revalidatePath("/"); // l'accueil reprend un extrait de la page « studio »
  revalidatePath("/presse"); // la page presse aussi, quand sa présentation est vide
  for (const slug of new Set(slugs)) if (slug) revalidatePath(`/${slug}`);
}

export function revalidatePress() {
  revalidatePath("/presse");
}
