import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi, type MockInstance } from "vitest";
import GameTrailer, { type TrailerTexts } from "./GameTrailer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const trailer = { video: "/videos/a-1.mp4", poster: "/videos/a-1.jpg", width: 1920, height: 1080, seconds: 30, flashes: false };
const texts: TrailerTexts = { label: "Bande-annonce de A", watch: "Voir", length: "30 secondes", failed: "Ne se charge pas" };
let host: HTMLDivElement;
let root: Root;
let play: MockInstance<() => Promise<void>>;
let load: MockInstance<() => void>;

const show = (over: Partial<TrailerTexts> = {}) => act(async () => root.render(<GameTrailer trailer={trailer} texts={{ ...texts, ...over }} />));

beforeEach(() => {
  // Posés avant le rendu : un lancement automatique au montage serait vu.
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const video = () => host.querySelector("video")!;
const button = () => host.querySelector("button");

it("attend l'appui, puis le bouton s'efface quand l'image bouge", async () => {
  await show();
  expect(video().autoplay).toBe(false);
  expect(video().preload).toBe("none");
  expect(play).not.toHaveBeenCalled();
  await act(async () => button()!.click());
  expect(play).toHaveBeenCalledOnce();
  expect(load).not.toHaveBeenCalled();
  await act(async () => video().dispatchEvent(new Event("playing")));
  expect(button()).toBeNull();
});

it("vidéo qui ne se charge pas : message, et le bouton redemande le fichier", async () => {
  await show();
  play.mockRejectedValueOnce(new DOMException("échec", "NotSupportedError"));
  await act(async () => button()!.click());
  await act(async () => host.querySelector("source")!.dispatchEvent(new Event("error")));
  expect(host.textContent).toContain("Ne se charge pas");
  await act(async () => button()!.click());
  expect(load).toHaveBeenCalledOnce();
  expect(play).toHaveBeenCalledTimes(2);
  expect(host.textContent).not.toContain("Ne se charge pas");
});

it("avertissement d'éclairs : avant la vidéo, donc avant ses commandes", async () => {
  await show({ warning: "Éclairs" });
  const warning = host.querySelector(".fiche-trailer-warning")!;
  expect(warning.textContent).toBe("Éclairs");
  expect(warning.compareDocumentPosition(video()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
