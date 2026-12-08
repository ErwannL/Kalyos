import type { Role } from "@/db/schema";

/** Créer et éditer : editor et owner. Supprimer : owner uniquement (à appliquer aussi côté serveur via requireRole). */
export const canDelete = (role: Role): boolean => role === "owner";
