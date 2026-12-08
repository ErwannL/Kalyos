import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/capabilities", async (orig) => ({
  ...(await orig<typeof import("@/lib/capabilities")>()),
  detectWebGL: vi.fn(),
  prefersReducedMotion: vi.fn(),
  measureFps: vi.fn(),
}));

import * as caps from "@/lib/capabilities";
import { useRenderState } from "./useRenderMode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const { mode, ready } = useRenderState();
  return <div id="p" data-mode={mode} data-ready={String(ready)} />;
}

async function render() {
  const el = document.createElement("div");
  const root = createRoot(el);
  await act(async () => root.render(<Probe />));
  await act(async () => {});
  return { p: el.querySelector("#p") as HTMLElement, root };
}

afterEach(() => vi.resetAllMocks());

describe("useRenderState", () => {
  it("lite + ready sans WebGL", async () => {
    vi.mocked(caps.detectWebGL).mockReturnValue(false);
    vi.mocked(caps.prefersReducedMotion).mockReturnValue(false);
    const { p } = await render();
    expect(p.dataset.mode).toBe("lite");
    expect(p.dataset.ready).toBe("true");
    expect(caps.measureFps).not.toHaveBeenCalled();
  });
  it("3d si WebGL et 60 fps", async () => {
    vi.mocked(caps.detectWebGL).mockReturnValue(true);
    vi.mocked(caps.prefersReducedMotion).mockReturnValue(false);
    vi.mocked(caps.measureFps).mockResolvedValue(60);
    const { p } = await render();
    expect(p.dataset.mode).toBe("3d");
    expect(p.dataset.ready).toBe("true");
  });
  it("lite si fps faible", async () => {
    vi.mocked(caps.detectWebGL).mockReturnValue(true);
    vi.mocked(caps.prefersReducedMotion).mockReturnValue(false);
    vi.mocked(caps.measureFps).mockResolvedValue(10);
    const { p } = await render();
    expect(p.dataset.mode).toBe("lite");
    expect(p.dataset.ready).toBe("true");
  });
});
