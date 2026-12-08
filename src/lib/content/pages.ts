import { randomUUID } from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import type { Db } from "@/db/client";
import { pages, type Page } from "@/db/schema";
import { NotFoundError, SlugTakenError, isUniqueViolation } from "./errors";
import type { PageInput } from "./validation";

export async function getPublishedPage(db: Db, slug: string): Promise<Page | null> {
  const [row] = await db
    .select()
    .from(pages)
    .where(and(eq(pages.slug, slug), eq(pages.published, true)))
    .limit(1);
  return row ?? null;
}

export async function listPublishedPageSlugs(db: Db): Promise<string[]> {
  const rows = await db.select({ slug: pages.slug }).from(pages).where(eq(pages.published, true));
  return rows.map((r) => r.slug);
}

export async function listAllPages(db: Db): Promise<Page[]> {
  return db.select().from(pages).orderBy(asc(pages.slug));
}

export async function getPageById(db: Db, id: string): Promise<Page | null> {
  const [row] = await db.select().from(pages).where(eq(pages.id, id)).limit(1);
  return row ?? null;
}

export async function savePage(
  db: Db,
  input: PageInput,
  now = new Date(),
): Promise<{ page: Page; previousSlug: string | null }> {
  const where = input.id ? and(eq(pages.slug, input.slug), ne(pages.id, input.id)) : eq(pages.slug, input.slug);
  const [clash] = await db.select({ id: pages.id }).from(pages).where(where).limit(1);
  if (clash) throw new SlugTakenError();
  const values = {
    slug: input.slug,
    title: input.title,
    body: input.body,
    published: input.published,
    updatedAt: now,
  };
  try {
    if (input.id) {
      const previous = await getPageById(db, input.id);
      if (!previous) throw new NotFoundError("Page");
      const [page] = await db.update(pages).set(values).where(eq(pages.id, input.id)).returning();
      return { page: page!, previousSlug: previous.slug };
    }
    const [page] = await db
      .insert(pages)
      .values({ id: randomUUID(), ...values })
      .returning();
    return { page: page!, previousSlug: null };
  } catch (e) {
    if (isUniqueViolation(e)) throw new SlugTakenError();
    throw e;
  }
}

export async function deletePage(db: Db, id: string): Promise<Page> {
  const [page] = await db.delete(pages).where(eq(pages.id, id)).returning();
  if (!page) throw new NotFoundError("Page");
  return page;
}
