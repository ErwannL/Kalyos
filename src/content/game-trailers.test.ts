import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAMES } from "./games";
import { GAME_TRAILERS } from "./game-trailers";

const file = (url: string) => `public${url}`;

/** Boîtes de premier niveau d'un MP4, dans l'ordre : type, début et taille. */
function boxes(mp4: Buffer) {
  const found: { type: string; start: number; size: number }[] = [];
  for (let start = 0; start + 8 <= mp4.length; ) {
    const size32 = mp4.readUInt32BE(start);
    const size = size32 === 1 ? Number(mp4.readBigUInt64BE(start + 8)) : size32 || mp4.length - start;
    found.push({ type: mp4.toString("latin1", start + 4, start + 8), start, size });
    start += Math.max(size, 8);
  }
  return found;
}

describe.each(Object.entries(GAME_TRAILERS))("bande-annonce de %s", (slug, t) => {
  const mp4 = readFileSync(file(t.video));
  const top = boxes(mp4);
  const moov = top.find((b) => b.type === "moov");

  it("appartient à un jeu dévoilé du catalogue", () => {
    expect(GAMES.some((g) => g.slug === slug && !g.placeholder)).toBe(true);
  });

  it("fichiers numérotés, à changer de nom à chaque remplacement (gardés un an par le navigateur)", () => {
    expect(t.video).toMatch(new RegExp(`^/videos/${slug}-\\d+\\.mp4$`));
    expect(t.poster).toMatch(new RegExp(`^/videos/${slug}-\\d+\\.jpg$`));
  });

  it("assez légère : 20 Mo au plus, image fixe de 300 Ko au plus", () => {
    expect(statSync(file(t.video)).size).toBeLessThanOrEqual(20_000_000);
    expect(statSync(file(t.poster)).size).toBeLessThanOrEqual(300_000);
  });

  it("démarre sans tout télécharger : index avant les images", () => {
    const order = top.map((b) => b.type);
    expect(order[0]).toBe("ftyp");
    expect(order.indexOf("moov")).toBeGreaterThan(0);
    expect(order.indexOf("moov")).toBeLessThan(order.indexOf("mdat"));
  });

  it("lisible partout : H.264 et AAC, durée annoncée juste", () => {
    const index = mp4.subarray(moov!.start, moov!.start + moov!.size);
    expect(index.includes("avc1")).toBe(true);
    expect(index.includes("mp4a")).toBe(true);
    const mvhd = index.indexOf("mvhd");
    const v1 = index[mvhd + 4] === 1;
    const scale = index.readUInt32BE(mvhd + (v1 ? 24 : 16));
    const length = v1 ? Number(index.readBigUInt64BE(mvhd + 28)) : index.readUInt32BE(mvhd + 20);
    expect(Math.abs(length / scale - t.seconds)).toBeLessThan(1);
  });
});
