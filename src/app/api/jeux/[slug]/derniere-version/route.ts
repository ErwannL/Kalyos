import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { getPublishedGame } from "@/lib/content/games";
import { latestStableRelease } from "@/lib/github/banner";
import { listReleases } from "@/lib/github/store";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*" };
const NOT_FOUND = { status: 404, headers: { ...CORS, "Cache-Control": "public, max-age=30" } };

/** Dernière version stable d'un jeu, pour que le jeu propose la mise à jour. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = getDb();
  const game = await getPublishedGame(db, slug);
  if (!game) return NextResponse.json({ error: "Introuvable." }, NOT_FOUND);
  const latest = latestStableRelease(await listReleases(db, game.id, 50));
  if (!latest) return NextResponse.json({ error: "Aucune version publiée." }, NOT_FOUND);
  return NextResponse.json(
    { tag: latest.tag, name: latest.name, publishedAt: latest.publishedAt.toISOString(), url: latest.htmlUrl },
    { headers: { ...CORS, "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" } },
  );
}
