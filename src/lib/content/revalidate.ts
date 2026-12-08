import { revalidatePath } from "next/cache";

/** Rafraîchit les pages publiques concernées après une modification admin (en plus de l'ISR). */
export function revalidateGames(...slugs: (string | null | undefined)[]) {
  revalidatePath("/");
  revalidatePath("/jeux");
  for (const slug of new Set(slugs)) if (slug) revalidatePath(`/jeux/${slug}`);
}

export function revalidatePages(...slugs: (string | null | undefined)[]) {
  revalidatePath("/"); // l'accueil reprend un extrait de la page « studio »
  for (const slug of new Set(slugs)) if (slug) revalidatePath(`/${slug}`);
}
