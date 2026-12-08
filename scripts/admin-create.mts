import { parseArgs } from "node:util";
import { ZodError } from "zod";
import { getDb } from "../src/db/client";
import { createUser } from "../src/lib/auth/users";

// Usage : ADMIN_PASSWORD=… npm run admin:create -- --email … --name … --role owner
// Le mot de passe n'est lu que dans l'environnement (jamais en argument).
const { values } = parseArgs({
  options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string" } },
});

try {
  await createUser(getDb(), {
    email: values.email,
    name: values.name,
    role: values.role,
    password: process.env.ADMIN_PASSWORD,
  });
  console.log(`Compte créé : ${values.email} (${values.role}).`);
} catch (e) {
  if (e instanceof ZodError) console.error(e.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join("\n"));
  else console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
