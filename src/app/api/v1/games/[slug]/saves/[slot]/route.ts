import { getDb } from "@/db/client";
import { MAX_SAVE_BYTES } from "@/db/schema";
import { ApiError, json, readJsonBody, requirePlayerToken, withApi } from "@/lib/api/v1";
import { deleteSave, getSave, putSave, saveBody } from "@/lib/platform/saves";
import { parseParam, putSaveSchema, slotSchema } from "@/lib/platform/validation";

type Ctx = { params: Promise<{ slug: string; slot: string }> };

export const GET = withApi(async (req, { params }: Ctx) => {
  const { slug, slot: rawSlot } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  const slot = parseParam(slotSchema, rawSlot);
  const save = await getSave(getDb(), player.id, game.id, slot);
  if (!save) throw new ApiError(404, "not_found", "Aucune sauvegarde dans cet emplacement.");
  return json(saveBody(save));
});

export const PUT = withApi(async (req, { params }: Ctx) => {
  const { slug, slot: rawSlot } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  const slot = parseParam(slotSchema, rawSlot);
  // Marge pour l'enveloppe JSON ({"data":…,"version":…}) ; la taille de `data` est revérifiée ensuite.
  const body = await readJsonBody(req, MAX_SAVE_BYTES + 4096);
  const parsed = putSaveSchema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "invalid_request", parsed.error.issues[0]?.message ?? "Requête invalide.");
  const save = await putSave(getDb(), player.id, game.id, slot, parsed.data);
  return json(saveBody(save));
});

export const DELETE = withApi(async (req, { params }: Ctx) => {
  const { slug, slot: rawSlot } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  const slot = parseParam(slotSchema, rawSlot);
  await deleteSave(getDb(), player.id, game.id, slot);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
