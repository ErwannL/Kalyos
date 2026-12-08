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
});
