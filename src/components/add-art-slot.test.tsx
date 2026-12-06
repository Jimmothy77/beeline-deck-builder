/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BuilderView } from "@/components/BuilderView";
import { freshDraft } from "@/lib/draft";
import { selectionToSlots, type SavedCard } from "@/lib/selection";
import { exportSavedJson, importSavedJson, loadSaved, writeSaved, type SavedDeck } from "@/lib/storage";
import type { ArtFile, CardFace, CardRole, DeckCard, DeckCatalogue, Edition } from "@/lib/types";

// v0.1.41: the + slot after a card's arts. It reuses the saved pairs (one line per art, each with its own count);
// nothing about the save format changes. Made-up ids, none shaped like a Drive id.
function art(id: string, label: string): ArtFile {
  return { id: `art-${id}`, name: `${label}.png`, thumbId: `thumb-${id}`, label };
}
function face(id: string, name: string, alts: number): CardFace {
  return { id: `face-${id}`, name, defaultArt: art(id, name), alternates: Array.from({ length: alts }, (_, i) => art(`${id}-a${i + 1}`, `${name} alt ${i + 1}`)) };
}
function card(id: string, name: string, role: CardRole, alts = 2, back?: string): DeckCard {
  const faces = [face(id, name, alts)];
  if (back) faces.push(face(`${id}-b`, back, 0));
  return { id: `card-${id}`, name: back ? `${name} // ${back}` : name, role, faces, defaultQty: role === "main" ? 1 : 0 };
}
function edition(): Edition {
  const cards: DeckCard[] = [
    card("m1", "Akroma", "main"),
    card("m2", "Dowsing Dagger", "main", 2, "Lost Vale"),
    card("m3", "Arcane Signet", "main", 0),
    card("t1", "Token - Citizen", "token"),
    card("t2", "Token - Treasure", "token"),
    card("x1", "Extra 1", "extra"),
    card("x2", "Extra 2", "extra"),
  ];
  return { id: "ed", name: "Standard", printType: "standard", cards, backs: [{ id: "back-a", name: "card back", thumbId: "thumb-deckback" }], notes: [] };
}
function deckOf(ed: Edition): DeckCatalogue {
  return { id: "test-deck", name: "Test Deck", creator: "Beespair", editions: [ed] };
}

let host: HTMLDivElement;
let root: Root;
let media: { desktop: boolean };
let drafts: SavedDeck[];

function Harness({ ed, start }: { ed: Edition; start?: SavedDeck }) {
  const [draft, setDraft] = useState(() => start ?? freshDraft(deckOf(ed), ed, "draft-1", new Date("2026-11-09T00:00:00Z")));
  return (
    <BuilderView
      draft={draft}
      edition={ed}
      onChange={(next) => {
        drafts.push(next);
        setDraft(next);
      }}
      onBack={() => undefined}
      onSave={() => undefined}
      onSaveNew={() => undefined}
      onToast={() => undefined}
    />
  );
}
function render(ed: Edition = edition(), start?: SavedDeck) {
  act(() => root.render(<Harness ed={ed} start={start} />));
}
function click(element: Element) {
  act(() => {
    (element as HTMLElement).click();
  });
}
const desktopPane = () => document.querySelector("aside")!.previousElementSibling as HTMLElement;
const aside = () => document.querySelector("aside") as HTMLElement;
const dialogs = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
const picker = () => dialogs().find((item) => item.querySelector("ul button span"))!;
const slot = (name: string, scope: ParentNode) => scope.querySelector<HTMLButtonElement>(`button[data-add-art][aria-label="Add another art of ${name}"]`)!;
const pick = (label: string) => click([...picker().querySelectorAll<HTMLButtonElement>("ul button")].find((item) => item.querySelector("span")?.textContent === label)!);
const rowOf = (cardId: string) => drafts.at(-1)!.cards.find((item) => item.cardId === cardId);
const pairsOf = (cardId: string) => rowOf(cardId)?.pairs.map((pair) => [pair.art, pair.qty]);
const total = (ed: Edition) => selectionToSlots(ed, drafts.at(-1)!.cards).length;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  media = { desktop: true };
  drafts = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width") ? media.desktop : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  }));
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true, writable: true });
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
});

describe("the + slot after a card's arts (v0.1.41)", () => {
  it("is a blank slot with a + at the end of every main card's art row, and the old text link is gone", () => {
    render();
    for (const name of ["Akroma", "Dowsing Dagger // Lost Vale", "Arcane Signet"]) {
      const button = slot(name, desktopPane());
      expect(button).not.toBeNull();
      expect(button.textContent).toBe("");
      expect(button.querySelector("svg")).not.toBeNull();
      expect(button.className).toContain("h-11");
      expect(button.className).toContain("w-full");
      expect(button.className).toContain("border-dashed");
      expect(button.className).not.toContain("aspect-[63/88]");
      // It comes after the art lines, not inside one.
      expect(button.closest("li")!.querySelector("ul")!.contains(button)).toBe(false);
    }
    expect([...document.querySelectorAll("button")].some((item) => item.textContent?.trim() === "Add another art")).toBe(false);
  });

  it("adds a 2nd and a 3rd art of a main card as their own lines with one copy, while the default art is selected", () => {
    const ed = edition();
    render(ed);
    // Main cards open on their deck art with one copy each: one line, the default art.
    expect(desktopPane().querySelector('button[aria-label="Choose front art 1 for Akroma"]')).not.toBeNull();
    expect(desktopPane().querySelector('button[aria-label="Choose front art 2 for Akroma"]')).toBeNull();
    click(slot("Akroma", desktopPane()));
    expect(picker().textContent).toContain("Choose an art to add as its own line");
    // The picker opened from the + slot doesn't offer the back section.
    expect(picker().querySelector("[data-back-override]")).toBeNull();
    pick("Akroma alt 1");
    expect(dialogs()).toEqual([]);
    expect(pairsOf("card-m1")).toEqual([["art-m1", 1], ["art-m1-a1", 1]]);
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 2");
    expect(pairsOf("card-m1")).toEqual([["art-m1", 1], ["art-m1-a1", 1], ["art-m1-a2", 1]]);
    expect(desktopPane().querySelector('button[aria-label="Choose front art 3 for Akroma"]')).not.toBeNull();
    expect(total(ed)).toBe(5);
  });

  it("adds an art to a card at 0 copies as its first line", () => {
    render();
    click(desktopPane().querySelector('button[aria-label="Fewer copies of Akroma art 1"]')!);
    expect(rowOf("card-m1")).toBeUndefined();
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 2");
    expect(pairsOf("card-m1")).toEqual([["art-m1-a2", 1]]);
  });

  it("adds a copy to the line that already has the picked art instead of a duplicate line", () => {
    const ed = edition();
    render(ed);
    click(slot("Akroma", desktopPane()));
    pick("Akroma");
    expect(pairsOf("card-m1")).toEqual([["art-m1", 2]]);
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 1");
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 1");
    click(slot("Akroma", desktopPane()));
    pick("Akroma");
    expect(pairsOf("card-m1")).toEqual([["art-m1", 3], ["art-m1-a1", 2]]);
    // A card with one art only ever bumps its one line.
    click(slot("Arcane Signet", desktopPane()));
    pick("Arcane Signet");
    click(slot("Arcane Signet", desktopPane()));
    pick("Arcane Signet");
    expect(pairsOf("card-m3")).toEqual([["art-m3", 3]]);
    expect(total(ed)).toBe(9);
  });

  it("keeps per-line counts, removes a line at 0, and the totals follow", () => {
    const ed = edition();
    render(ed);
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 1");
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 2");
    click(desktopPane().querySelector('button[aria-label="More copies of Akroma art 2"]')!);
    click(desktopPane().querySelector('button[aria-label="More copies of Akroma art 2"]')!);
    expect(pairsOf("card-m1")).toEqual([["art-m1", 1], ["art-m1-a1", 3], ["art-m1-a2", 1]]);
    expect(total(ed)).toBe(7);
    click(desktopPane().querySelector('button[aria-label="Fewer copies of Akroma art 1"]')!);
    expect(pairsOf("card-m1")).toEqual([["art-m1-a1", 3], ["art-m1-a2", 1]]);
    expect(total(ed)).toBe(6);
    click(desktopPane().querySelector('button[aria-label="Fewer copies of Akroma art 2"]')!);
    expect(pairsOf("card-m1")).toEqual([["art-m1-a1", 3]]);
    expect(total(ed)).toBe(5);
    expect(desktopPane().querySelector('button[aria-label="Choose front art 2 for Akroma"]')).toBeNull();
    for (let i = 0; i < 3; i += 1) click(desktopPane().querySelector('button[aria-label="Fewer copies of Akroma art 1"]')!);
    expect(rowOf("card-m1")).toBeUndefined();
    expect(total(ed)).toBe(2);
  });

  it("puts a new line of a double-faced card on the default back, like every new line", () => {
    render();
    click(slot("Dowsing Dagger // Lost Vale", desktopPane()));
    pick("Dowsing Dagger alt 1");
    expect(rowOf("card-m2")!.pairs).toEqual([
      { art: "art-m2", qty: 1, back: "art-m2-b" },
      { art: "art-m2-a1", qty: 1, back: "art-m2-b" },
    ]);
  });

  it("keeps a card's lock when an art is added", () => {
    render();
    click(desktopPane().querySelector('button[aria-label="Lock Akroma"]')!);
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 1");
    expect(rowOf("card-m1")!.locked).toBe(true);
  });

  it("adds a 2nd and 3rd art of a token in the side list", () => {
    const ed = edition();
    render(ed);
    click(slot("Token - Citizen", aside()));
    pick("Token - Citizen");
    click(slot("Token - Citizen", aside()));
    pick("Token - Citizen alt 1");
    click(slot("Token - Citizen", aside()));
    pick("Token - Citizen alt 2");
    click(slot("Token - Citizen", aside()));
    pick("Token - Citizen alt 1");
    expect(pairsOf("card-t1")).toEqual([["art-t1", 1], ["art-t1-a1", 2], ["art-t1-a2", 1]]);
    expect(aside().querySelector('button[aria-label="Choose art 3 for Token - Citizen"]')).not.toBeNull();
    click(aside().querySelector('button[aria-label="Fewer copies of Token - Citizen art 3"]')!);
    expect(pairsOf("card-t1")).toEqual([["art-t1", 1], ["art-t1-a1", 2]]);
    expect(total(ed)).toBe(6);
  });

  it("adds a 2nd and 3rd art of an extra from the Extras overlay", () => {
    const ed = edition();
    render(ed);
    click([...aside().querySelectorAll("button")].find((item) => item.textContent === "Click for Extras")!);
    const overlay = () => document.querySelector<HTMLElement>('[data-side-overlay="extras"]')!;
    click(slot("Extra 2", overlay()));
    pick("Extra 2 alt 1");
    expect(overlay()).not.toBeNull();
    click(slot("Extra 2", overlay()));
    pick("Extra 2 alt 2");
    click(slot("Extra 2", overlay()));
    pick("Extra 2");
    expect(pairsOf("card-x2")).toEqual([["art-x2-a1", 1], ["art-x2-a2", 1], ["art-x2", 1]]);
    expect(overlay().querySelector('button[aria-label="Choose art 3 for Extra 2"]')).not.toBeNull();
    click(overlay().querySelector('button[aria-label="Fewer copies of Extra 2 art 1"]')!);
    expect(pairsOf("card-x2")).toEqual([["art-x2-a2", 1], ["art-x2", 1]]);
    expect(total(ed)).toBe(5);
  });

  it("works in the phone Add cards tab", () => {
    media.desktop = false;
    render();
    const trigger = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((item) => item.textContent === "Add cards")!;
    act(() => {
      trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    const panel = document.querySelector<HTMLElement>('[role="tabpanel"][data-state="active"]')!;
    expect(panel.textContent).toContain("Tokens");
    click(slot("Token - Treasure", panel));
    pick("Token - Treasure alt 2");
    click(slot("Extra 1", panel));
    pick("Extra 1 alt 1");
    expect(pairsOf("card-t2")).toEqual([["art-t2-a2", 1]]);
    expect(pairsOf("card-x1")).toEqual([["art-x1-a1", 1]]);
    // The phone slot is a short full-width bar, at least 44px tall (h-11).
    expect(slot("Extra 1", panel).className).toContain("h-11");
    expect(slot("Extra 1", panel).className).toContain("w-full");
  });
});

describe("saves with more than one art per card (format unchanged)", () => {
  const legacy: SavedCard[] = [
    { cardId: "card-m1", locked: false, pairs: [{ art: "art-m1", qty: 6 }, { art: "art-m1-a1", qty: 1 }] },
    { cardId: "card-t1", locked: false, pairs: [{ art: "art-t1-a2", qty: 2 }] },
  ];
  function savedDeck(cards: SavedCard[]): SavedDeck {
    const ed = edition();
    return { ...freshDraft(deckOf(ed), ed, "draft-1", new Date("2026-11-09T00:00:00Z")), cards };
  }

  it("loads a save made before v0.1.41 the same, and a + pick bumps its existing line", () => {
    const ed = edition();
    render(ed, savedDeck(legacy));
    expect(desktopPane().querySelector('button[aria-label="Choose front art 2 for Akroma"]')).not.toBeNull();
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 1");
    expect(pairsOf("card-m1")).toEqual([["art-m1", 6], ["art-m1-a1", 2]]);
    click(slot("Token - Citizen", aside()));
    pick("Token - Citizen alt 1");
    expect(pairsOf("card-t1")).toEqual([["art-t1-a2", 2], ["art-t1-a1", 1]]);
    expect(total(ed)).toBe(11);
  });

  it("round-trips through local storage and the saved-deck export with the same pair shape", () => {
    render(edition());
    click(slot("Akroma", desktopPane()));
    pick("Akroma");
    click(slot("Akroma", desktopPane()));
    pick("Akroma alt 1");
    click(slot("Token - Citizen", aside()));
    pick("Token - Citizen alt 2");
    const deck = drafts.at(-1)!;
    // Exactly the shape older saves used: one row per card, one { art, qty } pair per line.
    expect(deck.cards.map((row) => row.cardId)).toEqual(["card-m2", "card-m3", "card-m1", "card-t1"]);
    expect(rowOf("card-m1")).toEqual({ cardId: "card-m1", locked: false, pairs: [{ art: "art-m1", qty: 2 }, { art: "art-m1-a1", qty: 1 }] });
    expect(rowOf("card-t1")).toEqual({ cardId: "card-t1", locked: false, pairs: [{ art: "art-t1-a2", qty: 1 }] });
    for (const row of deck.cards) expect(Object.keys(row).sort()).toEqual(["cardId", "locked", "pairs"]);
    const data = new Map<string, string>();
    const store = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key) };
    writeSaved(store as unknown as Storage, [deck]);
    expect(loadSaved(store as unknown as Storage)[0]!.cards).toEqual(deck.cards);
    expect(importSavedJson(exportSavedJson([deck]))[0]!.cards).toEqual(deck.cards);
  });
});
