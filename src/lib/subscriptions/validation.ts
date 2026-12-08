import { z } from "zod";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const subscribeSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Adresse e-mail invalide.").max(254, "Adresse e-mail invalide.")),
  // Consentement explicite : case cochée (« on » pour un formulaire, true en JSON). Jamais pré-cochée.
  consent: z.union([z.literal("on"), z.literal(true)], {
    error: "Vous devez cocher la case de consentement pour vous inscrire.",
  }),
  // Slug d'un jeu « en-projet » ; absent = newsletter du studio.
  game: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type SubscribeInput = z.infer<typeof subscribeSchema>;
