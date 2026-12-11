import { expect, test } from "@playwright/test";
import { clearShots, dialog, o, say, walk } from "./helpers";

/** Démo filmée du chapitre 3 (mobile, projet « mobile » de la config) : la visite en feuille du bas, lancée depuis « Aide ». */
test("4. Mobile : la même visite en feuille du bas", async ({ page }) => {
  clearShots("mobile");
  await page.goto("/studio");
  await page.waitForLoadState("networkidle");
  await say(page, "Sur mobile, depuis le menu « Aide »", "top");
  await page.getByRole("button", { name: o.ui.help }).click();
  await page.getByRole("button", { name: o.ui.startUserTour }).click();
  await expect(dialog(page)).toHaveAttribute("data-mode", "sheet");
  await say(page, "La carte devient une feuille du bas, lisible au pouce", "top");
  // Quelques cartes suffisent : la fin de visite est montrée sur ordinateur.
  for (let i = 0; i < 3; i++) await walk(page, "mobile", {}, 1).catch(() => undefined);
  await dialog(page).getByRole("button", { name: o.ui.skip }).click();
  await expect(dialog(page)).toBeHidden();
});
