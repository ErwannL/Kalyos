import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <p>© Kalyos, studio indépendant.</p>
      <nav aria-label="Pied de page">
        <ul className="nav-list">
          <li>
            <Link href="/presse">Presse</Link>
          </li>
          <li>
            <Link href="/mentions-legales">Mentions légales</Link>
          </li>
          <li>
            <Link href="/confidentialite">Confidentialité</Link>
          </li>
        </ul>
      </nav>
    </footer>
  );
}
