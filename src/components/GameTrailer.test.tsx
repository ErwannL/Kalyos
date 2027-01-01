import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GameTrailer from "./GameTrailer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const trailer = { video: "/videos/a-1.mp4", poster: "/videos/a-1.jpg", width: 1920, height: 1080, seconds: 30, flashes: false };
let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<GameTrailer trailer={trailer} texts={{ label: "Bande-annonce de A", watch: "Voir", caption: "30 secondes" }} />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const video = () => host.querySelector("video")!;
const button = () => host.querySelector("button");

it("attend l'appui, puis le bouton s'efface", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  expect(video().autoplay).toBe(false);
  expect(video().preload).toBe("none");
  expect(play).not.toHaveBeenCalled();
  await act(async () => button()!.click());
  expect(play).toHaveBeenCalledOnce();
  await act(async () => video().dispatchEvent(new Event("play")));
  expect(button()).toBeNull();
});

it("lecture refusée par le navigateur : pas d'erreur, le bouton reste", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new DOMException("refus", "NotAllowedError"));
  await act(async () => button()!.click());
  expect(button()).not.toBeNull();
});
