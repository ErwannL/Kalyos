import { ALLOWED_IMAGE_TYPES } from "@/lib/media/magic";
import { BlobStorage } from "@/lib/media/blob-storage";
import { STORAGE_KEY_PATTERN, getStorage } from "@/lib/media/storage";

const MIME_BY_EXT: Record<string, string> = Object.fromEntries(
  Object.entries(ALLOWED_IMAGE_TYPES).map(([mime, ext]) => [ext, mime]),
);

// Sert les fichiers du LocalStorage (redirige vers le Blob sinon). Les clés sont aléatoires et jamais modifiées : cache immuable.
export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!STORAGE_KEY_PATTERN.test(key)) return new Response("Introuvable", { status: 404 });
  const storage = getStorage();
  // Stockage distant (Vercel Blob) : les anciens liens /media/<clé> redirigent vers le CDN.
  if (storage instanceof BlobStorage) return Response.redirect(storage.url(key), 308);
  const bytes = await storage.read(key);
  if (!bytes) return new Response("Introuvable", { status: 404 });
  const mime = MIME_BY_EXT[key.split(".").pop() ?? ""] ?? "application/octet-stream";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
