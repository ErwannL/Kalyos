import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleInteraction } from "@/lib/discord/interactions";
import { verifyDiscordSignature } from "@/lib/discord/signature";
import { createBugTracker } from "@/lib/orqea";

export const dynamic = "force-dynamic";
const MAX_BYTES = 256 * 1024;

export async function POST(request: Request) {
  const publicKey = process.env.DISCORD_PUBLIC_KEY?.trim();
  if (!publicKey) return NextResponse.json({ message: "Bot Discord non configuré." }, { status: 503 });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) return NextResponse.json({ message: "Corps trop volumineux." }, { status: 413 });
  // Corps brut : la signature porte sur les octets exacts reçus.
  const rawBody = await request.text();
  if (rawBody.length > MAX_BYTES) return NextResponse.json({ message: "Corps trop volumineux." }, { status: 413 });
  const ok = verifyDiscordSignature({
    publicKeyHex: publicKey,
    signatureHex: request.headers.get("x-signature-ed25519"),
    timestamp: request.headers.get("x-signature-timestamp"),
    rawBody,
  });
  if (!ok) return NextResponse.json({ message: "Signature invalide." }, { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ message: "Corps JSON invalide." }, { status: 400 });
  }
  const db = getDb();
  const response = await handleInteraction({ db, body, tracker: createBugTracker(db) });
  return NextResponse.json(response);
}
