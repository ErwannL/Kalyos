import { identityRoute } from "@/lib/identity/http";
import { identityVerify } from "@/lib/identity/service";

export const dynamic = "force-dynamic";

// Compte unique : identifiant (pseudo ou e-mail) + mot de passe → joueur. Appel de serveur à serveur uniquement.
export const POST = identityRoute((db, body) => identityVerify(db, body));
