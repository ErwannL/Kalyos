import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("three", async (orig) => ({
  ...(await orig<typeof import("three")>()),
  WebGLRenderer: class {
    constructor() {
      throw new Error("Error creating WebGL context.");
    }
  },
}));
vi.mock("@/lib/cube/theme", async (orig) => ({
  ...(await orig<typeof import("@/lib/cube/theme")>()),
  loadCubeFonts: async () => ({ display: "serif", mono: "monospace" }),
}));

import CubeScene from "./CubeScene";

describe("CubeScene", () => {
  it("bascule en version légère (onLowFps) si le contexte WebGL ne peut pas être créé", async () => {
    const onLowFps = vi.fn();
    const track = document.createElement("div");
    const trackRef = createRef<HTMLElement>();
    (trackRef as { current: HTMLElement | null }).current = track;
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <CubeScene
          trackRef={trackRef}
          hudRef={createRef<HTMLElement>()}
          faces={[]}
          panels={[]}
          watchFps={false}
          onState={() => {}}
          onProgress={() => {}}
          onOpenGame={() => {}}
          onOpenFolder={() => {}}
          onFaceClick={() => {}}
          onLowFps={onLowFps}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onLowFps).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});
