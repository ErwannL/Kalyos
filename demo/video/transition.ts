import type { Browser, Page } from "@playwright/test";
import { ease, OUT_SIZE, type Recorder } from "./engine";

/** Page vide 1920 x 1080 (échelle 1) qui joue la transition « quart de tour de cube » entre deux images JPEG. */
export async function newTransitionPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: OUT_SIZE, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const W = OUT_SIZE.width;
  const H = OUT_SIZE.height;
  await page.setContent(`<!doctype html><body style="margin:0;background:#0F0E0C;overflow:hidden">
  <div style="position:fixed;inset:0;perspective:${W * 1.4}px;background:#0F0E0C;overflow:hidden">
    <div id="c" style="position:absolute;inset:0;transform-style:preserve-3d">
      <img id="a" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform:translateZ(${W / 2}px);backface-visibility:hidden">
      <img id="b" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform:rotateY(90deg) translateZ(${W / 2}px);backface-visibility:hidden">
    </div>
  </div></body>`);
  return page;
}

/** Quart de tour (vers la gauche) de `a` vers `b` en `frames` images, écrites dans le flux de `rec`. */
export async function cubeTurn(rec: Recorder, tp: Page, a: Buffer, b: Buffer, frames = 12): Promise<void> {
  const W = OUT_SIZE.width;
  await tp.evaluate(
    ([sa, sb]) =>
      Promise.all(
        [["a", sa], ["b", sb]].map(([id, src]) => {
          const img = document.getElementById(id!) as HTMLImageElement;
          img.src = src!;
          return img.decode();
        }),
      ).then(() => undefined),
    [`data:image/jpeg;base64,${a.toString("base64")}`, `data:image/jpeg;base64,${b.toString("base64")}`] as const,
  );
  for (let i = 1; i <= frames; i++) {
    const e = ease(i / (frames + 1));
    await tp.evaluate(
      ([deg, k, w]) => {
        (document.getElementById("c") as HTMLElement).style.transform = `translateZ(${-w / 2}px) rotateY(${deg}deg)`;
        (document.getElementById("a") as HTMLElement).style.filter = `brightness(${1 - 0.55 * k})`;
        (document.getElementById("b") as HTMLElement).style.filter = `brightness(${0.45 + 0.55 * k})`;
      },
      [-90 * e, e, W] as const,
    );
    await rec.push(await tp.screenshot({ type: "jpeg", quality: 93 }));
  }
}
