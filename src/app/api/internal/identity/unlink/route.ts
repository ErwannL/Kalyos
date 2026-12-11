import { identityRoute } from "@/lib/identity/http";
import { identityUnlink } from "@/lib/identity/service";

export const dynamic = "force-dynamic";

// Compte unique : suppression du lien d'un joueur avec un jeu, idempotente.
export const POST = identityRoute((db, body) => identityUnlink(db, body));
