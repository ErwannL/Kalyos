import { writeFileSync } from "node:fs";
import { sampleCrashArchive } from "../src/lib/crash/test-archive";

// Usage : npm run crash:sample [-- fichier.cr1]
// Écrit une archive CR1 factice (contexte, log, faux minidump) pour tester l'ingestion sans moteur Unreal :
//   curl -X POST --data-binary @crash-test.cr1 "<DataRouterUrl>?AppVersion=0.0.1"
// Chaque lancement produit un CrashGUID différent (sinon un second envoi serait ignoré comme doublon).
const out = process.argv[2] ?? "crash-test.cr1";
const guid = `UE4CC-Windows-${Date.now().toString(16).toUpperCase().padStart(16, "0")}_0000`;
writeFileSync(out, sampleCrashArchive({ guid, buildVersion: "0.0.1" }));
console.log(`Archive écrite : ${out} (CrashGUID ${guid}).`);
