import Link from "next/link";

export default function NotFound() {
  return (
    <section className="section">
      <h1>Page introuvable</h1>
      <p className="prose">Cette page n&apos;existe pas.</p>
      <p>
        <Link className="btn" href="/">
          Retour à l&apos;accueil
        </Link>
      </p>
    </section>
  );
}
