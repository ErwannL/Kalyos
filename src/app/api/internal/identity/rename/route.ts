import { identityRoute } from "@/lib/identity/http";
import { identityRename } from "@/lib/identity/service";

export const dynamic = "force-dynamic";

// Compte unique : changement de pseudo depuis un jeu.
export const POST = identityRoute((db, body) => identityRename(db, body));
