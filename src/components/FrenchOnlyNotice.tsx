import type { Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";

/**
 * Avis « contenu disponible en français uniquement » : affiché sur `/en` quand la page montre du contenu saisi dans l'admin
 * (pages, jeux, changelog), qui n'est pas traduit. Rien en français.
 */
export default function FrenchOnlyNotice({ lang }: { lang: Lang }) {
  if (lang === "fr") return null;
  return (
    <p className="french-only-notice" role="note">
      {getDictionary(lang).language.frenchOnlyNotice}
    </p>
  );
}
