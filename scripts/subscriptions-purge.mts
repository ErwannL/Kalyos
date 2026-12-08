import { getDb } from "../src/db/client";
import { purgeExpiredSubscriptions } from "../src/lib/subscriptions/service";

// À planifier (cron quotidien) : supprime les inscriptions non confirmées depuis plus de 7 jours.
const n = await purgeExpiredSubscriptions(getDb());
console.log(`Purge : ${n} inscription(s) non confirmée(s) expirée(s) supprimée(s).`);
