/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { splashKey } from "@/lib/splash";
import { TOUR_KEY } from "@/lib/tour";
import type { DeckCatalogue } from "@/lib/types";
import { buildXml } from "@/lib/xml";

const POND: DeckCatalogue = {
  id: "pond",
  name: "Pond",
  creator: "Beespair",
  editions: [
    {
      id: "standard",
      name: "Standard",
      printType: "standard",
      notes: [],
      backs: [{ id: "cardback00001", name: "Card Back 1", thumbId: "cardback00001" }],
      cards: [
        {
          id: "card-island",
          name: "Island",
          role: "main",
          defaultQty: 1,
          faces: [
            {
              id: "island-face",
              name: "Island",
              defaultArt: { id: "island-front1", name: "Island.png", thumbId: "island-front1", label: "Island" },
              alternates: [],
            },
          ],
        },
      ],
    },
  ],
};

const orderXml = buildXml({
  deck: "Pond",
  printType: "standard",
  cardback: "cardback00001",
  foilMode: "foil",
  treatment: "White Holo Rainbow",
  slots: [
    { front: { id: "island-front1", name: "Island.png", query: "island" } },
    { front: { id: "island-front1", name: "Island.png", query: "island" } },
  ],
});

let host: HTMLDivElement;
let reactRoot: Root;

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function mount() {
  await act(async () => {
    reactRoot.render(<App />);
  });
  for (let i = 0; i < 5; i += 1) await settle();
}

function button(text: string) {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === text || item.getAttribute("aria-label") === text);
}

async function click(element: Element | null | undefined) {
  if (!element) throw new Error("nothing to click");
  await act(async () => (element as HTMLElement).click());
  await settle();
}

async function chooseXml(name: string, contents: string) {
  const input = document.querySelector<HTMLInputElement>("[data-import-xml]");
  if (!input) throw new Error("no import xml input");
  const file = new File([contents], name, { type: "text/xml" });
  const files = { 0: file, length: 1, item: () => file } as unknown as FileList;
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: files });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  for (let i = 0; i < 10; i += 1) await settle();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(TOUR_KEY, "declined");
  sessionStorage.setItem(splashKey("pond"), "1");
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal("fetch", async (url: string) => {
    const name = String(url).split("/").pop();
    if (name === "index.json") return new Response(JSON.stringify({ decks: [{ id: "pond", name: "Pond", file: "decks/pond.json" }] }));
    if (name === "pond.json") return new Response(JSON.stringify(POND));
    return new Response("missing", { status: 404 });
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  reactRoot = createRoot(host);
});

afterEach(() => {
  act(() => reactRoot.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Import XML", () => {
  it("opens a BeeLine order in the builder, keeps foil and treatment, and saves it like any draft", async () => {
    await mount();
    const input = document.querySelector<HTMLInputElement>("[data-import-xml]");
    expect(input?.accept).toContain(".xml");
    expect(document.body.textContent).toContain("Import XML");
    await chooseXml("pond.xml", orderXml);
    expect(document.querySelector("[data-deck-heading]")?.textContent).toContain("Pond");
    expect(document.body.textContent).toMatch(/2 cards/);
    await click(button("Export XML"));
    const foil = document.querySelector<HTMLInputElement>('input[name="foil-choice"][value="foil"]');
    expect(foil?.checked).toBe(true);
    expect(document.body.textContent).toContain("White Holo Rainbow");
    await click(button("Save"));
    await click(button("Decks"));
    expect(document.body.textContent).toContain("Pond · Standard");
    expect(document.body.textContent).toContain("White Holo Rainbow");
  });

  it("stays on the home page for a file that is not a BeeLine order, and names an id the edition doesn't have", async () => {
    await mount();
    const scroll = Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>;
    scroll.mockClear();
    await chooseXml("notes.txt", "not xml");
    expect(document.querySelector("[data-deck-heading]")).toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/isn't a BeeLine/);
    expect(scroll).toHaveBeenCalled();
    const missing = orderXml.replaceAll("island-front1", "missing-file1");
    await chooseXml("pond.xml", missing);
    expect(document.querySelector("[data-deck-heading]")).toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/Deluxe/);
    const oneKnown = buildXml({
      deck: "Pond",
      printType: "standard",
      cardback: "cardback00001",
      foilMode: "nonfoil",
      slots: [
        { front: { id: "island-front1", name: "Island.png", query: "island" } },
        { front: { id: "missing-file1", name: "Sol Ring.jpg", query: "sol ring" } },
      ],
    });
    await chooseXml("pond.xml", oneKnown);
    expect(document.querySelector("[data-deck-heading]")?.textContent).toContain("Pond");
    expect(document.body.textContent).toMatch(/Sol Ring \(missing-file1\)/);
    expect(document.body.textContent).toMatch(/1 card\b/);
  });
});
