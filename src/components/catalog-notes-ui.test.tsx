/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BuilderView } from "@/components/BuilderView";
import { freshDraft } from "@/lib/draft";
import { shopperFacingNotes } from "@/lib/shopper-notes";
import type { SavedDeck } from "@/lib/storage";
import type { ArtFile, CardRole, CatalogueNote, DeckCard, DeckCatalogue, Decklist, Edition } from "@/lib/types";
import { loadCardLookup, setCardLookupImportForTests } from "@/lib/use-card-lookup";

import personaJson from "../../public/decks/persona-5.json";
const persona = personaJson as unknown as DeckCatalogue;

const art = (id: string, name: string): ArtFile => ({ id: `art-${id}`, name: `${name}.png`, thumbId: `thumb-${id}`, label: name });
function card(id: string, name: string, role: CardRole, qty: number): DeckCard {
  return { id: `card-${id}`, name, role, defaultQty: qty, faces: [{ id: `face-${id}`, name, defaultArt: art(id, name), alternates: [] }] };
}

const CATALOG_NOTES: CatalogueNote[] = [
  {
    level: "ambiguous",
    name: "Front / Back",
    path: "PDF Partial Foil Map/Full Deck/Front",
    reason: "These print files are numbered masks rather than card titles (Flip 1); tokens: Token 1, Token 2, Token 3, Token 4, Token 5, Token 6, Token 7, Token 8, Token 9, Token 10, Token 11, Token 12, Token 13, Token 14, Token 15, Token 16, Token 17. They could not be renamed from the preview map with confidence.",
  },
  { level: "info", name: "Optional", path: "Optional", reason: "Optional print variants were left out of the main deck." },
  { level: "info", name: "Go En", path: "", reason: "Paired face 1_1 with face 1_2 so the back is printed with its front and is not counted as its own card." },
  { level: "ambiguous", name: "Knights", path: "Tokens/Knights", reason: "Token folder contains 2 different cards (Alice; Bugs)." },
  { level: "info", name: "decklist - Vader.txt", path: "Partial Foil", reason: "This list couldn't be read from Drive, so the copy shipped with BeeLine was used." },
];

const LIST: Decklist = {
  id: "vader",
  label: "Vader",
  fileName: "decklist - Vader.txt",
  commander: [],
  main: [
    { qty: 1, name: "Sol Ring" },
    { qty: 1, name: "Dandan" },
  ],
  sideboard: [{ qty: 1, name: "Languish" }],
};

const PARTIAL: Edition = {
  id: "partial-foil",
  name: "Partial Foil",
  printType: "partial_foil",
  origin: "unlocked",
  cards: [card("sol", "Sol Ring", "main", 1), card("cut", "Cut Card", "main", 1), card("flip", "Flip 1", "main", 1), card("tok", "Token 1", "token", 0)],
  backs: [{ id: "back-a", name: "card back", thumbId: "thumb-deckback" }],
  notes: CATALOG_NOTES,
  decklists: [LIST],
};
const DECK: DeckCatalogue = { id: "test-deck", name: "Test Deck", creator: "Beespair", editions: [PARTIAL] };

let host: HTMLDivElement;
let root: Root;

function Harness({ edition = PARTIAL, deck = DECK }: { edition?: Edition; deck?: DeckCatalogue }) {
  const [draft, setDraft] = useState(() => freshDraft(deck, edition, "draft-1", new Date("2026-12-25T00:00:00Z")));
  return (
    <BuilderView
      draft={draft}
      edition={edition}
      onChange={(next: SavedDeck) => setDraft(next)}
      onBack={() => undefined}
      onSave={() => undefined}
      onSaveNew={() => undefined}
      onToast={() => undefined}
    />
  );
}

async function render(edition?: Edition, deck?: DeckCatalogue) {
  await act(async () => {
    await loadCardLookup();
  });
  act(() => root.render(<Harness edition={edition} deck={deck} />));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

describe("shopperFacingNotes", () => {
  it("keeps list-count notes and drops catalogue grouping diagnostics", () => {
    const kept = shopperFacingNotes(CATALOG_NOTES, [
      { level: "ambiguous", name: "Vader list", path: LIST.fileName, reason: "1 line(s) in the list have no card in this folder, so they were left out: 1x Dandan." },
      { level: "info", name: "Spelling", path: LIST.fileName, reason: "1 list line(s) matched a file spelled a little differently: Assassin's Trophy → Assassn's Trophy." },
      { level: "info", name: "Not in this list", path: LIST.fileName, reason: "1 main-folder card(s) are not in the Vader list, so they open at 0. You can still add them: Cut Card." },
      { level: "info", name: "Basic lands", path: LIST.fileName, reason: "The list sets the basic lands, so 2 basic land art(s) it doesn't need open at 0. You can still add them." },
      { level: "info", name: "Tokens", path: LIST.fileName, reason: "1 token(s) sit in the main deck folder, so they stay in the main deck: Token 1." },
      { level: "info", name: "Unnamed prints", path: LIST.fileName, reason: "1 print(s) have no card title, so the list could not place them and they keep their folder count: Flip 1." },
      { level: "info", name: "Sideboard", path: LIST.fileName, reason: "The list has a 1-card sideboard that is not added to the main deck: 1x Languish." },
    ]);
    expect(kept.map((note) => note.name)).toEqual(["decklist - Vader.txt", "Vader list", "Not in this list", "Basic lands", "Sideboard"]);
  });
});

describe("builder catalog notes", () => {
  it("hides the Partial Foil catalogue notice and other grouping diagnostics", async () => {
    await render();
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("Names the catalogue couldn't place");
    expect(text).not.toContain("These print files are numbered masks rather than card titles");
    expect(text).not.toContain("could not be renamed from the preview map with confidence");
    expect(text).not.toContain("Optional print variants were left out of the main deck.");
    expect(text).not.toContain("Paired face 1_1 with face 1_2");
    expect(text).not.toContain("Token folder contains");
    expect(text).not.toContain("Unnamed prints");
    expect(text).not.toContain("print(s) have no card title");
    expect(document.querySelector("details")).toBeNull();
    expect(PARTIAL.notes.some((note) => note.name === "Front / Back")).toBe(true);
  });

  it("still shows shopper notes about the deck list, and the how-to footer", async () => {
    await render();
    const notes = document.querySelector("[data-shopper-notes]")?.textContent ?? "";
    expect(notes).toContain("This list couldn't be read from Drive, so the copy shipped with BeeLine was used.");
    expect(notes).toContain("1x Dandan");
    expect(notes).toContain("Cut Card");
    expect(notes).toContain("1-card sideboard");
    expect(document.body.textContent).toContain("To add another art of a card, use the + slot after its arts.");
    expect(document.body.textContent).toContain("A deck list sets the opening counts, basic lands included.");
  });

  it("hides shipped Persona 5 catalogue notes while leaving them on the edition", async () => {
    const edition = persona.editions[0]!;
    expect(edition.notes.length).toBeGreaterThan(0);
    await render(edition, persona);
    const text = document.body.textContent ?? "";
    for (const note of edition.notes) {
      if (/couldn't be read/i.test(note.reason)) continue;
      expect(text).not.toContain(note.reason);
    }
    expect(text).not.toContain("Names the catalogue couldn't place");
    expect(text).toContain("To add another art of a card, use the + slot after its arts.");
  });

  it("does not mention the printabee block in the export dialog", async () => {
    await render();
    const exportButton = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Export XML"));
    expect(exportButton).toBeTruthy();
    act(() => exportButton!.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("Partial Foil deck: the XML says partial.");
    expect(dialog?.textContent).not.toContain("printabee");
    expect(dialog?.textContent).not.toContain("Leyline");
  });
});
