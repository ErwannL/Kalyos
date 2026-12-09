import Link from "next/link";

export default function SiteHeader() {
  return (
    <header className="site-header">
      <Link href="/" className="brand">
        Kalyos
      </Link>
      <nav aria-label="Navigation principale">
        <ul className="nav-list">
          <li>
            <Link href="/">Accueil</Link>
          </li>
          <li>
            <Link href="/studio">Studio</Link>
          </li>
          <li>
            <Link href="/jeux">Jeux</Link>
          </li>
          <li>
            <Link href="/presse">Presse</Link>
          </li>
          <li>
            <Link href="/compte">Mon compte</Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
