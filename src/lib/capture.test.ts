import { describe, expect, it, vi } from "vitest";
import { captureEnabled, getCaptureTime, registerCaptureFrame, setCaptureTime, wantsCapture } from "./capture";

describe("mode capture : garde-fous", () => {
  it("n'est actif que si E2E_TEST_ROUTES vaut exactement 1", () => {
    expect(captureEnabled({})).toBe(false);
    expect(captureEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(captureEnabled({ E2E_TEST_ROUTES: "0" })).toBe(false);
    expect(captureEnabled({ E2E_TEST_ROUTES: "true" })).toBe(false);
    expect(captureEnabled({ E2E_TEST_ROUTES: "1" })).toBe(true);
  });

  it("demande la capture par ?capture=1 ou par le choix mémorisé", () => {
    expect(wantsCapture("", null)).toBe(false);
    expect(wantsCapture("?render=3d", null)).toBe(false);
    expect(wantsCapture("?capture=0", null)).toBe(false);
    expect(wantsCapture("?render=3d&capture=1", null)).toBe(true);
    expect(wantsCapture("", "1")).toBe(true);
  });

  it("setTime avance l'horloge et prévient les abonnés, jusqu'au désabonnement", () => {
    const fn = vi.fn();
    const off = registerCaptureFrame(fn);
    setCaptureTime(1.5);
    expect(fn).toHaveBeenCalledWith(1.5);
    expect(getCaptureTime()).toBe(1.5);
    off();
    setCaptureTime(2);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
