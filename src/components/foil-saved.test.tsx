/**
 * @vitest-environment jsdom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { freshDraft } from "@/lib/draft";
import { SAVED_KEY, writeSaved, type SavedDeck } from "@/lib/storage";
import { TOUR_KEY } from "@/lib/tour";
import { splashKey } from "@/lib/splash";
import type { DeckCatalogue } from "@/lib/types";

const root = path.resolve(import.meta.dirname, "../..");
const nier = JSON.parse(readFileSync(path.join(root, "public/decks/nier.json"), "utf8")) as DeckCatalogue;

let host: HTMLDivElement;
let reactRoot: Root;
let downloads: string[];

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
async function mount() {
  await act(async () => {
    reactRoot.render(<App />);
  });
  for (let i = 0; i < 6; i += 1) await settle();
}
async function click(element: Element | null | undefined) {
  if (!element) throw new Error("nothing to click");
  await act(async () => (element as HTMLElement).click());
  await settle();
}
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>("button")];
const button = (text: string) => buttons().find((item) => item.textContent?.trim() === text || item.getAttribute("aria-label") === text);
const stored = () => JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]") as SavedDeck[];

function savedDeck(choice?: "foil" | "nonfoil"): SavedDeck {
  const deck = freshDraft(nier, nier.editions[0]!, "saved-nier-1", new Date("2026-12-11T00:00:00Z"));
  return choice ? { ...deck, foilChoice: choice } : deck;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(TOUR_KEY, "declined");
  sessionStorage.setItem(splashKey("nier"), "1");
  downloads = [];
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(_callback: IntersectionObserverCallback) {}
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal("fetch", async (url: string) => {
    const name = String(url).split("/").pop()!;
    const file = path.join(root, "public/decks", name);
    try {
      return new Response(readFileSync(file, "utf8"), { status: 200, headers: { "content-type": "application/json" } });
    } catch {
      return new Response("", { status: 404 });
    }
  });
  URL.createObjectURL = vi.fn(() => "blob:made-up") as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
  HTMLAnchorElement.prototype.click = function () {
    downloads.push(this.download);
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  reactRoot = createRoot(host);
});
afterEach(() => {
  act(() => reactRoot.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("F2: the Foil / Non-foil pick is stored as soon as it is picked", () => {
  it("changing the pick of a saved deck in the export dialog updates the saved deck, so the Home XML export uses it", async () => {
    writeSaved(localStorage, [savedDeck("foil")]);
    await mount();
    const open = buttons().find((item) => /open|continue/i.test(item.textContent ?? "") && !/tour/i.test(item.textContent ?? ""));
    // Open the saved deck from the saved list.
    const savedOpen = buttons().find((item) => item.textContent?.trim() === "Open") ?? open;
    await click(savedOpen);
    await click(button("Export XML"));
    const radio = document.querySelector<HTMLInputElement>('input[type="radio"][value="nonfoil"]')!;
    expect(radio).not.toBeNull();
    await click(radio);
    expect(stored()[0]!.foilChoice).toBe("nonfoil");
    // Back to the deck list, then the saved deck's XML button.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await settle();
    const back = buttons().find((item) => /back to decks|decks$/i.test(item.textContent?.trim() ?? "") || /back/i.test(item.getAttribute("aria-label") ?? ""));
    if (back) await click(back);
    const xmlButton = buttons().find((item) => item.textContent?.trim() === "XML");
    if (xmlButton) {
      let text = "";
      const RealBlob = Blob;
      vi.stubGlobal(
        "Blob",
        class extends RealBlob {
          constructor(parts: BlobPart[], options?: BlobPropertyBag) {
            super(parts, options);
            text = parts.map(String).join("");
          }
        },
      );
      await click(xmlButton);
      expect(downloads.length).toBe(1);
      expect(text).toContain("<foilmode>nonfoil</foilmode>");
    } else {
      throw new Error(`no XML button; buttons: ${buttons().map((b) => b.textContent?.trim()).join(" / ")}`);
    }
  });
});
