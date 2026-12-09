import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { ApiError, readBodyBytes } from "@/lib/api/v1";
import { attemptLogin } from "@/lib/auth/login";
import { clientIp, isSameOrigin } from "@/lib/auth/origin";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth/session";

const MAX_LOGIN_BODY_BYTES = 4096;

export async function POST(request: Request) {
  const h = await headers();
  if (!isSameOrigin(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) {
    return NextResponse.json({ error: "Origine refusée." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = JSON.parse((await readBodyBytes(request, MAX_LOGIN_BODY_BYTES)).toString("utf8"));
  } catch (e) {
    if (e instanceof ApiError && e.status === 413) return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const result = await attemptLogin(getDb(), body, clientIp((n) => h.get(n)));
  switch (result.status) {
    case 200:
      (await cookies()).set(SESSION_COOKIE, result.token, sessionCookieOptions(result.expiresAt));
      return NextResponse.json({ ok: true });
    case 429:
      return NextResponse.json(
        { error: "Trop de tentatives. Réessayez plus tard." },
        { status: 429, headers: { "Retry-After": String(result.retryAfter) } },
      );
    case 400:
      return NextResponse.json({ error: "Adresse e-mail ou mot de passe manquant ou invalide." }, { status: 400 });
    default:
      return NextResponse.json({ error: "Identifiants incorrects." }, { status: 401 });
  }
}
