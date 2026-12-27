import { serveNordlys } from "@/lib/hosted-page/nordlys";

// NORDLYS, le jeu d'Akan : sa page de téléchargement, tenue par lui dans Axolot691/nordlys-jeu, affichée à notre adresse.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  return serveNordlys((await params).path);
}
