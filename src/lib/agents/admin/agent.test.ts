import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { adminAgent, allowStaff } from "./agent";

const READ_ONLY = ["getAuditLog", "getStats", "getCrashReports", "getAgentInsights", "getOnboardingStats", "lookupPlayer"];
const WRITES = ["draftNews", "unpublishContent", "updateGameSheet"];

describe("définition de l'agent admin", () => {
  it("réservé au staff : visiteurs et joueurs refusés, owner et editor acceptés", () => {
    expect(adminAgent.audience).toBe("staff");
    expect(allowStaff({ kind: "visitor", visitorId: "v" })).toBe(false);
    expect(allowStaff({ kind: "player", playerId: "p", displayName: "Jean" })).toBe(false);
    expect(allowStaff({ kind: "staff", userId: "u", role: "owner", name: "Erwann" })).toBe(true);
    expect(allowStaff({ kind: "staff", userId: "u", role: "editor", name: "Akan" })).toBe(true);
  });

  it("tous les outils sont staff ; seules les trois actions demandent une confirmation humaine", () => {
    const names = adminAgent.tools.map((t) => t.name).sort();
    expect(names).toEqual([...READ_ONLY, ...WRITES].sort());
    for (const t of adminAgent.tools) {
      expect(t.access).toBe("staff");
      expect(Boolean(t.confirm)).toBe(WRITES.includes(t.name));
      if (t.confirm) expect(t.summarize).toBeTypeOf("function");
    }
    expect(adminAgent.tools.find((t) => t.name === "lookupPlayer")?.roles).toEqual(["owner"]);
  });

  it("aucun outil ne permet de supprimer, changer des droits, toucher à l'historique, publier ou exporter", () => {
    for (const t of adminAgent.tools) {
      expect(t.name).not.toMatch(/^(delete|remove|publish|export|grant|set)/i);
      expect(t.name).not.toMatch(/history|permission|role/i);
    }
  });

  it("l'entrée est revalidée par zod avant run", async () => {
    const tool = adminAgent.tools.find((t) => t.name === "getStats")!;
    await expect(tool.run({ metric: "pas-une-metrique" }, {} as never)).rejects.toThrow();
  });
});
