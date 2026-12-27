import { expect, test } from "@playwright/test";

// La page d'Akan est simulée par e2e/fake-github.mjs (NORDLYS_PAGE_URL).
test("/nordlys : la page de NORDLYS s'affiche à notre adresse, avec son style et ses images, sans exécuter de script", async ({ page }) => {
  const failed: string[] = [];
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });
  await page.goto("/nordlys");
  await expect(page).toHaveURL(/\/nordlys$/);
  await expect(page.getByRole("heading", { level: 1, name: "NORDLYS" })).toBeVisible();
  await expect(page).toHaveTitle("NORDLYS : télécharger le jeu"); // le script de la page simulée changerait ce titre
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(7, 9, 12)");
  await expect.poll(() => page.getByAltText("Le garage").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await expect(page.getByRole("link", { name: "Télécharger pour Windows" })).toHaveAttribute(
    "href",
    "https://github.com/Axolot691/nordlys-jeu/releases/download/v1.0.0/NORDLYS-Windows.zip",
  );
  await page.getByRole("link", { name: "Licences" }).click();
  await expect(page).toHaveURL(/\/nordlys\/LICENCES\.txt$/);
  await expect(page.getByText("ce qui vient d'ailleurs")).toBeVisible();
  expect(failed).toEqual([]);
});

test("/nordlys : barre finale et version anglaise mènent à la page, un fichier inconnu reste introuvable", async ({ request }) => {
  for (const path of ["/nordlys", "/nordlys/", "/en/nordlys"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["content-security-policy"], path).toMatch(/^default-src 'none'/);
    expect(await res.text(), path).toContain('href="/nordlys/style.css"');
  }
  // Fichiers et erreurs compris : le proxy ne passe pas sur les images ni les textes, la route pose alors la CSP elle-même.
  for (const [path, status] of [
    ["/nordlys/style.css", 200],
    ["/nordlys/img/icone.png", 200],
    ["/nordlys/absent.css", 404],
    ["/nordlys/absent.png", 404],
    ["/nordlys/jeu.js", 404],
    ["/nordlys/autre.html", 404],
  ] as const) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(status);
    expect(res.headers()["content-security-policy"], path).toMatch(/^default-src 'none'/);
  }
});
