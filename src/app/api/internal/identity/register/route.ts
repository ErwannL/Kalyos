import { identityRoute } from "@/lib/identity/http";
import { identityRegister } from "@/lib/identity/service";

export const dynamic = "force-dynamic";

// Compte unique : création d'un joueur depuis un jeu (sans e-mail) et de son lien.
export const POST = identityRoute((db, body) => identityRegister(db, body));
