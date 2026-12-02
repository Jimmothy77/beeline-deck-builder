import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { selectionToSlots } from "@/lib/selection";
import { resolveSavedDeck, type SavedDeck } from "@/lib/storage";
import type { DeckCatalogue } from "@/lib/types";
import { buildXml } from "@/lib/xml";

/**
 * Old saves of double-faced cards with a separate back row, loaded and exported by v0.1.27's own
 * code (fixtures/v0127-reconcile.json). Only SxF's renamed Hydroelectric pair may load differently
 * in v0.1.28; every other deck must give exactly the same cards and XML.
 *
 * Two X-Men Joshua cases are the exception since Less Text prints became their own section: v0.1.27's
 * "alternate back" on Joshua was really a Less Text print or a Ring token that an old filing mistake had
 * merged into Joshua. Those rows now move to the card that owns the file (the Less Text Variants
 * Joshua // Phoenix and The Ring // The Ring Tempts You) instead of onto the main Joshua.
 */
const root = path.resolve(import.meta.dirname, "../..");
type Golden = { name: string; deck: string; save: SavedDeck; loaded: SavedDeck["cards"]; note: string | null; xml: string };
const golden = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/v0127-reconcile.json"), "utf8")) as { cases: Golden[] };
const deck = (id: string) => JSON.parse(readFileSync(path.join(root, "public/decks", `${id}.json`), "utf8")) as DeckCatalogue;

describe("old saves outside SxF load and export exactly as v0.1.27 did", () => {
  it("covers X-Men Joshua, NieR, Persona 5 Terra, Silksong and TMNT", () => {
    expect(golden.cases.map((item) => item.deck)).toEqual(["x-men", "x-men", "nier", "persona-5", "silksong", "silksong", "tmnt"]);
  });

  const MOVED_TO_LESS_TEXT: Record<string, SavedDeck["cards"]> = {
    "X-Men Joshua: 2 front copies plus a back row on an alternate back (qty 1)": [
      { cardId: "main-1-joshua-phoenix-dominant-marvel-girl", locked: false, pairs: [{ art: "1-kLs8J-crqPBetcUWDYtxwH5eZI66gQt", qty: 2 }] },
      { cardId: "less-text-1-joshua-phoenix-dominant-marvel-girl", locked: false, pairs: [{ art: "1TISTYuwaDzu_XLlQ1xaImW1VHgx0nKMK", qty: 1, back: "1FZlslYozi6uma49CwQQShPgcetyikPGv" }] },
    ],
    "X-Men Joshua: a back row on an alternate back and no front copies": [
      { cardId: "less-text-1-ring-prophecy", locked: true, pairs: [{ art: "1KDoeSc86epzXKXrGaDIVkUYoSgsEma1J", qty: 1, back: "1ygIxPf9hNXG8QtmdkTUhaq5_DS4bWOfG" }] },
    ],
  };

  for (const item of golden.cases) {
    it(`matches v0.1.27: ${item.name}`, () => {
      const loaded = resolveSavedDeck(item.save, [], [deck(item.deck)]);
      expect(loaded.edition).not.toBeNull();
      const moved = MOVED_TO_LESS_TEXT[item.name];
      expect(loaded.deck.cards).toEqual(moved ?? item.loaded);
      expect(loaded.note).toBe(item.note);
      const slots = selectionToSlots(loaded.edition!, loaded.deck.cards, { printFlipBacksAsFronts: false });
      const xml = buildXml({ slots, cardback: item.save.cardbackId!, deck: item.name, printType: "standard" });
      if (moved) {
        // Same files are still printed; only the card that owns them changed.
        expect(xml).toContain(moved.at(-1)!.pairs[0]!.art);
        expect(xml).toContain(moved.at(-1)!.pairs[0]!.back!);
      } else expect(xml).toBe(item.xml);
    });
  }
});
