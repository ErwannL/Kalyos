import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Markdown from "./Markdown";

const html = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>);

describe("Markdown", () => {
  it("rend titres, listes et liens", () => {
    const out = html("## Titre\n\n- a\n- b\n\n[jeux](/jeux)");
    expect(out).toContain("<h2>Titre</h2>");
    expect(out).toContain("<li>a</li>");
    expect(out).toContain('<a href="/jeux">jeux</a>');
  });

  it("n'interprète pas le HTML brut", () => {
    const out = html('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
  });

  it("neutralise les liens javascript:", () => {
    expect(html("[x](javascript:alert(1))")).not.toContain("javascript:");
  });

  it("sur /en, les liens internes gardent le préfixe de langue ; pas l'admin, pas les liens externes", () => {
    const md = "[jeux](/jeux) [admin](/admin/jeux) [ext](https://exemple.test/jeux) [proto](//exemple.test)";
    const out = renderToStaticMarkup(<Markdown lang="en">{md}</Markdown>);
    expect(out).toContain('<a href="/en/jeux">jeux</a>');
    expect(out).toContain('<a href="/admin/jeux">admin</a>');
    expect(out).toContain('<a href="https://exemple.test/jeux">ext</a>');
    expect(out).toContain('<a href="//exemple.test">proto</a>');
    expect(renderToStaticMarkup(<Markdown lang="fr">{md}</Markdown>)).toContain('<a href="/jeux">jeux</a>');
  });

  it("pose l'attribut lang du contenu", () => {
    expect(renderToStaticMarkup(<Markdown contentLang="fr">texte</Markdown>)).toContain('lang="fr"');
  });
});
