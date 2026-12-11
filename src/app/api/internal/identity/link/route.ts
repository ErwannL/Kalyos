import { identityRoute } from "@/lib/identity/http";
import { identityLink } from "@/lib/identity/service";

export const dynamic = "force-dynamic";

// Compte unique : lien (jeu, identifiant du jeu) → joueur, idempotent.
export const POST = identityRoute((db, body) => identityLink(db, body));
