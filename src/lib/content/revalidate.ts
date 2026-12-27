import { revalidatePath } from "next/cache";

/**
 * Rafraîchit les pages publiques concernées après une modification admin (en plus de l'ISR) : l'accueil, la presse, « Tous les
 * jeux » (`/jeux`) et les fiches (`/jeux/<slug>`), qui montrent toutes les jeux et leur rangement.
 */
export function revalidateGames() {
  revalidatePath("/");
  revalidatePath("/presse");
  revalidatePath("/jeux", "layout");
}

export function revalidatePages(...slugs: (string | null | undefined)[]) {
  revalidatePath("/"); // l'accueil reprend un extrait de la page « studio »
  revalidatePath("/presse"); // la page presse aussi, quand sa présentation est vide
  for (const slug of new Set(slugs)) if (slug) revalidatePath(`/${slug}`);
}

export function revalidatePress() {
  revalidatePath("/presse");
}
