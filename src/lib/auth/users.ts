import { desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { users, type Locale } from "@/db/schema";
import { hashPassword } from "./password";
import { createUserSchema, localeSchema, type CreateUserInput } from "./validation";

export class EmailTakenError extends Error {
  constructor() {
    super("Un compte existe déjà avec cet e-mail.");
  }
}

/** Valide l'entrée (zod), hache le mot de passe et crée le compte. */
export async function createUser(db: Db, input: unknown) {
  const data: CreateUserInput = createUserSchema.parse(input);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, data.email)).limit(1);
  if (existing) throw new EmailTakenError();
  const id = randomUUID();
  await db.insert(users).values({
    id,
    email: data.email,
    name: data.name,
    role: data.role,
    passwordHash: await hashPassword(data.password),
    createdAt: new Date(),
  });
  return id;
}

export function listUsers(db: Db) {
  return db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role, createdAt: users.createdAt })
    .from(users)
    .orderBy(desc(users.createdAt));
}

/** Enregistre la langue de l'interface d'admin de l'utilisateur (valeur validée : « fr » ou « en »). */
export async function setUserLocale(db: Db, userId: string, locale: unknown): Promise<Locale> {
  const value = localeSchema.parse(locale);
  await db.update(users).set({ locale: value }).where(eq(users.id, userId));
  return value;
}
