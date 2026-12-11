import { identityRoute } from "@/lib/identity/http";
import { identityImport } from "@/lib/identity/service";

export const dynamic = "force-dynamic";

// Compte unique : reprise des comptes et préinscriptions d'un jeu (corps jusqu'à 5 Mo).
export const POST = identityRoute((db, body) => identityImport(db, body), 5 * 1024 * 1024);
