/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BuilderView } from "@/components/BuilderView";
import { freshDraft } from "@/lib/draft";
import type { SavedDeck } from "@/lib/storage";
import type { ArtFile, CardRole, DeckCard, DeckCatalogue, Edition } from "@/lib/types";
import { loadCardLookup, setCardLookupImportForTests } from "@/lib/use-card-lookup";

// Made-up ids, none shaped like a Drive id.
const art = (id: string, name: string, extra: Partial<ArtFile> = {}): ArtFile => ({ id: `art-${id}`, name: `${name}.png`, thumbId: `thumb-${id}`, label: name, ...extra });
function card(id: string, name: string, role: CardRole, qty: number, extra: Partial<DeckCard> = {}, alternates: ArtFile[] = []): DeckCard {
  return { id: `card-${id}`, name, role, defaultQty: qty, faces: [{ id: `face-${id}`, name, defaultArt: art(id, name), alternates }], ...extra };
}
const EDITION: Edition = {
  id: "ed",
  name: "Standard",
  printType: "standard",
  cards: [
    card("sol", "Sol Ring (Bracelet of Hope)", "main", 1, {}, [art("sol-alt", "Sol Ring (Bracelet of Hope) 2", { source: "alternate" }), art("sol-ext", "Sol Ring (Bracelet of Hope) 3", { source: "extras" })]),
    card("sig", "Arcane Signet", "main", 1),
    card("greaves", "Lightning Greaves", "extra", 0),
    card("sol-less", "Sol Ring (Bracelet of Hope)", "extra", 0, { lessText: true }),
    card("sig-less", "Arcane Signet", "extra", 0, { lessText: true }),
  ],
  backs: [{ id: "back-a", name: "card back", thumbId: "thumb-deckback" }],
  notes: [],
};
const DECK: DeckCatalogue = { id: "test-deck", name: "Test Deck", creator: "Beespair", editions: [EDITION] };

let host: HTMLDivElement;
let root: Root;
let drafts: SavedDeck[];
let toasts: string[];

function Harness({ edition = EDITION }: { edition?: Edition }) {
  const [draft, setDraft] = useState(() => freshDraft(DECK, edition, "draft-1", new Date("2026-11-10T00:00:00Z")));
  return (
    <BuilderView
      draft={draft}
      edition={edition}
      onChange={(next) => {
        drafts.push(next);
        setDraft(next);
      }}
      onBack={() => undefined}
      onSave={() => undefined}
      onSaveNew={() => undefined}
      onToast={(message) => toasts.push(message)}
    />
  );
}
async function render(edition?: Edition) {
  await act(async () => {
    await loadCardLookup();
  });
  act(() => root.render(<Harness edition={edition} />));
}
function click(element: Element | null | undefined) {
  if (!element) throw new Error("nothing to click");
  act(() => (element as HTMLElement).click());
}
const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim().startsWith(text));
const last = () => drafts[drafts.length - 1]!;
const copies = (draft: SavedDeck) => Object.fromEntries(draft.cards.map((item) => [item.cardId, item.pairs.reduce((sum, pair) => sum + pair.qty, 0)]));
const notice = () => document.querySelector("[data-less-text-notice]")?.textContent ?? null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  drafts = [];
  toasts = [];
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }));
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  setCardLookupImportForTests(null);
});

describe("Less Text Variants", () => {
  it("has a section of its own, apart from Extras, with the Less Text cards in it and not in Extras", async () => {
    await render();
    const side = document.querySelector("aside")!;
    expect(side.querySelector('[data-side-tile="lesstext"]')).not.toBeNull();
    expect(side.querySelector('[data-side-tile="extras"]')).not.toBeNull();
    expect(side.querySelector('[data-side-tile="lesstext"] [data-side-tile-summary]')?.textContent).toBe("2 Less Text cards, 0 added");
    expect(side.querySelector('[data-side-tile="extras"] [data-side-tile-summary]')?.textContent).toBe("1 extra, 0 added");
    expect(side.textContent).toContain("Less Text Variants");
  });

  it("shows no Less Text section for a deck that has none", async () => {
    await render({ ...EDITION, cards: EDITION.cards.filter((item) => !item.lessText) });
    expect(document.body.textContent).not.toContain("Less Text Variants");
  });

  it("is left out by All cards, and All cards says so and where to add them", async () => {
    await render();
    expect(notice()).toBeNull();
    click(button("All cards"));
    expect(copies(last())).toEqual({ "card-sol": 1, "card-sig": 1, "card-greaves": 1, "card-sol-less": 0, "card-sig-less": 0 });
    expect(notice()).toBe("All cards did not add the 2 Less Text Variants. If you want Less Text versions in your deck, add them manually from the Less Text Variants section.");
    expect(toasts.at(-1)).toContain("except the Less Text Variants");
  });

  it("drops the warning once the deck changes again", async () => {
    await render();
    click(button("All cards"));
    expect(notice()).not.toBeNull();
    click(button("Clear all"));
    expect(notice()).toBeNull();
  });

  it("does not warn when the deck has no Less Text Variants", async () => {
    await render({ ...EDITION, cards: EDITION.cards.filter((item) => !item.lessText) });
    click(button("All cards"));
    expect(notice()).toBeNull();
    expect(toasts.at(-1)).toBe("Added 1 of each missing card; kept your existing picks.");
  });
});

describe("art picker source labels", () => {
  it("tells the Alternate Art tile from the Extras tile", async () => {
    await render();
    click(document.querySelector('button[aria-label^="Choose front art 1 for Sol Ring"]'));
    const badges = [...document.querySelectorAll("[data-art-source]")].map((item) => item.textContent);
    expect(badges).toEqual(["Alternate Art", "Extras"]);
  });
});
