import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/v1";
import { limitByIp } from "@/lib/crash/http";
import { getDb } from "@/db/client";
import { handleGithubWebhook, MAX_WEBHOOK_BYTES } from "@/lib/github/webhook";

export const dynamic = "force-dynamic";
const GITHUB_IP_LIMIT = { max: 120, windowMs: 60 * 1000 };

/** Lit le corps brut en refusant tout ce qui dépasse la limite (sans le charger en entier). */
async function readLimited(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(request: Request) {
  if (!process.env.GITHUB_WEBHOOK_SECRET) {
    return NextResponse.json({ ok: false, message: "Webhook non configuré." }, { status: 503 });
  }
  try {
    await limitByIp(getDb(), request, "github-webhook", GITHUB_IP_LIMIT);
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) {
      return NextResponse.json({ ok: false, message: "Trop de requêtes." }, { status: 429, headers: e.headers });
    }
    throw e;
  }
  const rawBody = await readLimited(request, MAX_WEBHOOK_BYTES);
  if (rawBody === null) return NextResponse.json({ ok: false, message: "Corps trop volumineux." }, { status: 413 });
  const result = await handleGithubWebhook({
    db: getDb(),
    secret: process.env.GITHUB_WEBHOOK_SECRET,
    rawBody,
    signature: request.headers.get("x-hub-signature-256"),
    event: request.headers.get("x-github-event"),
  });
  if (result.revalidateSlug) {
    revalidatePath(`/jeux/${result.revalidateSlug}`);
    revalidatePath("/jeux");
  }
  return NextResponse.json(result.body, { status: result.status });
}
