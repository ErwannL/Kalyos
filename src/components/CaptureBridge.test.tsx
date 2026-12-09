import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import CaptureBridge from "./CaptureBridge";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(enabled: boolean, url: string) {
  window.history.replaceState(null, "", url);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<CaptureBridge enabled={enabled} />));
  return root;
}

afterEach(() => {
  sessionStorage.clear();
  delete document.documentElement.dataset.capture;
  delete window.__kalyosSetTime;
  delete window.__kalyosCapture;
});

describe("CaptureBridge", () => {
  it("ne fait rien quand le serveur ne l'autorise pas (production), même avec ?capture=1", async () => {
    await mount(false, "/?capture=1");
    expect(document.documentElement.dataset.capture).toBeUndefined();
    expect(window.__kalyosSetTime).toBeUndefined();
    expect(window.__kalyosCapture).toBeUndefined();
    expect(sessionStorage.getItem("kalyos-capture")).toBeNull();
  });

  it("autorisé mais sans ?capture=1 : inactif", async () => {
    await mount(true, "/");
    expect(document.documentElement.dataset.capture).toBeUndefined();
    expect(window.__kalyosSetTime).toBeUndefined();
  });

  it("autorisé avec ?capture=1 : fige la page, expose __kalyosSetTime et mémorise le choix", async () => {
    const root = await mount(true, "/?capture=1");
    expect(document.documentElement.dataset.capture).toBe("1");
    expect(typeof window.__kalyosSetTime).toBe("function");
    expect(typeof window.__kalyosCapture?.setCube).toBe("function");
    expect(sessionStorage.getItem("kalyos-capture")).toBe("1");
    await act(async () => root.unmount());
    expect(window.__kalyosSetTime).toBeUndefined();
    expect(document.documentElement.dataset.capture).toBeUndefined();
  });

  it("le choix mémorisé survit à une navigation sans paramètre", async () => {
    sessionStorage.setItem("kalyos-capture", "1");
    await mount(true, "/studio");
    expect(document.documentElement.dataset.capture).toBe("1");
  });
});
