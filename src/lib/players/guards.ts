import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import type { Player } from "@/db/schema";
import { localizePath } from "@/i18n/config";
import { getLang } from "@/i18n/server";
import { PLAYER_COOKIE, getPlayerBySession } from "./sessions";

export const PLAYER_LOGIN_PATH = "/compte/connexion";

export async function getCurrentPlayer(): Promise<Player | null> {
  const token = (await cookies()).get(PLAYER_COOKIE)?.value;
  return getPlayerBySession(getDb(), token);
}

/** À appeler dans chaque page, Server Action et route handler du compte joueur. */
export async function requirePlayer(): Promise<Player> {
  const player = await getCurrentPlayer();
  if (!player) redirect(localizePath(await getLang(), PLAYER_LOGIN_PATH));
  return player;
}
