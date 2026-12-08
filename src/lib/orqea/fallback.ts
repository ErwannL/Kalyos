import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { bugReports } from "@/db/schema";
import type { BugCreated, BugInput, BugTracker } from "./types";

/** Repli : enregistre le bug en base (visible dans /admin/bugs). */
export class DbBugTracker implements BugTracker {
  constructor(private readonly db: Db, private readonly now: () => Date = () => new Date()) {}

  async createBug(input: BugInput): Promise<BugCreated> {
    const id = randomUUID();
    const description = input.version ? `${input.description}\n\nVersion : ${input.version}` : input.description;
    await this.db.insert(bugReports).values({
      id,
      gameId: input.gameId,
      gameName: input.gameName,
      title: input.title,
      description,
      author: input.author,
      source: "discord",
      createdAt: this.now(),
    });
    return { backend: "database", id: id.slice(0, 8) };
  }
}

/** Essaie le principal ; en cas d'échec (loggé sans détail sensible), bascule sur le repli. */
export class FallbackTracker implements BugTracker {
  constructor(private readonly primary: BugTracker, private readonly fallback: BugTracker) {}

  async createBug(input: BugInput): Promise<BugCreated> {
    try {
      return await this.primary.createBug(input);
    } catch (e) {
      console.error("Orqea : création de carte en échec, repli en base.", e instanceof Error ? e.message : "inconnue");
      return this.fallback.createBug(input);
    }
  }
}
