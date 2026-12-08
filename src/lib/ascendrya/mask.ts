/** Masque une adresse e-mail : `jean@exemple.fr` -> `j***@exemple.fr` (minimisation RGPD). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${email[0]}***${email.slice(at)}`;
}
