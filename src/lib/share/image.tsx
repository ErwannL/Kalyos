/**
 * Dessin de l'image d'aperçu (1200×630, rendue par satori) : mêmes codes que le site (encre, os, carré vermillon, grille fine).
 * satori ne lit ni les variables CSS ni le woff2 : couleurs recopiées de globals.css, polices en .woff.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { OG_SIZE, previewLabels, type Preview, type PreviewItem } from "./preview";

const C = {
  ink: "#0f0e0c",
  ink2: "#1a1815",
  bone: "#ede6d8",
  bone3: "#aba392",
  rule: "rgba(237, 230, 216, 0.2)",
  grid: "rgba(237, 230, 216, 0.05)",
  signal: "#ff4a1c",
  phosphor: "#b6ff3b",
};

// Un appel par fichier, chemin écrit en entier : le traçage de Next n'embarque alors que ces polices dans la version autonome.
async function loadFonts() {
  const [display, displayExt, text, textExt, mono, monoExt] = await Promise.all([
    readFile(join(process.cwd(), "node_modules/@fontsource/fraunces/files/fraunces-latin-900-italic.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/fraunces/files/fraunces-latin-ext-900-italic.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/fraunces/files/fraunces-latin-400-normal.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/fraunces/files/fraunces-latin-ext-400-normal.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-700-normal.woff")),
  ]);
  return [
    { name: "Display", data: display, weight: 900 as const, style: "italic" as const },
    { name: "DisplayExt", data: displayExt, weight: 900 as const, style: "italic" as const },
    { name: "Text", data: text, weight: 400 as const, style: "normal" as const },
    { name: "TextExt", data: textExt, weight: 400 as const, style: "normal" as const },
    { name: "Mono", data: mono, weight: 700 as const, style: "normal" as const },
    { name: "MonoExt", data: monoExt, weight: 700 as const, style: "normal" as const },
  ];
}

const DISPLAY = "Display, DisplayExt";
const TEXT = "Text, TextExt";
const MONO = "Mono, MonoExt";

/**
 * Seuls les caractères latins sont gardés : pour les autres (emoji, idéogrammes), next/og irait chercher une police chez un
 * tiers au moment du rendu.
 */
export const drawable = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[^\u0020-\u007e\u00a0-\u024f\u1e00-\u1eff\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u20ac]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const clamp = (lines: number) =>
  ({ display: "block", overflow: "hidden", textOverflow: "ellipsis", lineClamp: lines, wordBreak: "break-word" }) as const;

function Card({ item, index, detail, folderLabel }: { item: PreviewItem; index: number; detail: string; folderLabel: string }) {
  const folder = item.kind === "folder";
  const name = drawable(item.name);
  // Un nom long passe sur deux lignes en plus petit et ne laisse qu'une ligne au genre : la carte ne déborde jamais.
  const long = name.length > 14;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 349,
        height: 164,
        padding: "12px 16px",
        backgroundColor: C.ink2,
        overflow: "hidden",
        border: folder ? `3px solid ${C.bone}` : `3px solid ${C.rule}`,
        borderLeft: folder ? `3px solid ${C.bone}` : `8px solid ${C.signal}`,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 26, fontFamily: MONO, fontSize: 20 }}>
        <div style={{ display: "flex", color: C.signal }}>{String(index + 1).padStart(2, "0")}</div>
        {folder ? (
          <div style={{ display: "flex", padding: "0 10px", backgroundColor: C.bone, color: C.ink, textTransform: "uppercase" }}>{folderLabel}</div>
        ) : null}
      </div>
      <div style={{ ...clamp(long ? 2 : 1), marginTop: 6, fontFamily: DISPLAY, fontStyle: "italic", fontWeight: 900, fontSize: long ? 31 : 38, lineHeight: 1.12, color: C.bone }}>
        {name}
      </div>
      <div style={{ ...clamp(long ? 1 : 2), marginTop: 4, fontFamily: TEXT, fontSize: 24, lineHeight: 1.2, color: C.bone3 }}>{drawable(detail)}</div>
    </div>
  );
}

function Picture({ preview }: { preview: Preview }) {
  const labels = previewLabels(preview);
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", backgroundColor: C.ink, position: "relative" }}>
      {Array.from({ length: 19 }, (_, i) => (
        <div key={`v${i}`} style={{ position: "absolute", left: (i + 1) * 60, top: 0, width: 1, height: OG_SIZE.height, backgroundColor: C.grid }} />
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <div key={`h${i}`} style={{ position: "absolute", top: (i + 1) * 60, left: 0, height: 1, width: OG_SIZE.width, backgroundColor: C.grid }} />
      ))}
      <div style={{ display: "flex", width: "100%", height: 8, backgroundColor: C.signal }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "24px 56px 0", height: 236 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", fontFamily: MONO, fontSize: 22, color: C.bone3, textTransform: "uppercase" }}>
            <div style={{ width: 14, height: 14, marginRight: 14, backgroundColor: C.phosphor }} />
            {labels.kicker}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", marginTop: 6 }}>
            <div style={{ display: "flex", fontFamily: DISPLAY, fontStyle: "italic", fontWeight: 900, fontSize: 124, lineHeight: 1.1, color: C.bone }}>Kalyos</div>
            <div style={{ width: 24, height: 24, marginLeft: 12, marginBottom: 30, backgroundColor: C.signal }} />
          </div>
          <div style={{ display: "flex", fontFamily: TEXT, fontSize: 30, color: C.bone }}>{labels.tagline}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          {/* Un bloc par mot : l'espace de la police en italique est trop mince en petit. */}
          {labels.total ? (
            <div style={{ display: "flex", gap: 20, fontFamily: DISPLAY, fontStyle: "italic", fontWeight: 900, fontSize: 72, color: C.signal }}>
              {labels.total.split(" ").map((word, i) => (
                <div key={i} style={{ display: "flex" }}>
                  {word}
                </div>
              ))}
            </div>
          ) : null}
          <div style={{ display: "block", maxWidth: 470, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", fontFamily: MONO, fontSize: 23, color: C.bone }}>
            {preview.host}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "18px 20px", padding: "20px 56px 0" }}>
        {preview.items.map((item, i) => (
          <Card key={i} item={item} index={i} detail={labels.details[i]!} folderLabel={labels.folder} />
        ))}
      </div>
    </div>
  );
}

export async function renderPreview(preview: Preview): Promise<ArrayBuffer> {
  return new ImageResponse(<Picture preview={preview} />, { ...OG_SIZE, fonts: await loadFonts() }).arrayBuffer();
}
