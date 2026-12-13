import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { freshDraft } from "@/lib/draft";
import { artIdsOf, assignPartialFoilThumbs, catalogueFromTree, pdfIdsInEdition, rescopeNamelessPacks, withStandardBacks } from "@/lib/group";
import { loadUnlocked, mergeCatalogues, packHash, resolveSavedDeck, writeUnlocked, type SavedDeck, type UnlockedPack } from "@/lib/storage";
import type { CardBack, DeckCatalogue, Edition, RawNode } from "@/lib/types";
import { assertIdsAllowed, buildXml, splitExportByPrintType } from "@/lib/xml";

const file = (id: string, name: string): RawNode => ({ id, name, folder: false });
const folder = (id: string, name: string, children: RawNode[]): RawNode => ({ id, name, folder: true, children });

const back = (id: string, name: string): CardBack => ({ id, name, thumbId: id });

function art(id: string, name: string) {
  return { id, name, thumbId: id, label: name.replace(/\.[^.]+$/, "") };
}

function standardEdition(backs: CardBack[], cards: Edition["cards"] = []): Edition {
  return { id: "standard", name: "Standard", printType: "standard", cards, backs, notes: [] };
}

function partialEdition(backs: CardBack[], cards: Edition["cards"] = []): Edition {
  return { id: "partial-foil", name: "Partial Foil", printType: "partial_foil", cards, backs, notes: [] };
}

function deck(id: string, name: string, editions: Edition[]): DeckCatalogue {
  return { id, name, creator: "Beespair", editions };
}

const sol = {
  id: "main-sol-ring",
  name: "Sol Ring",
  role: "main" as const,
  defaultQty: 1,
  faces: [{ id: "main-sol-ring:front", name: "Sol Ring", defaultArt: art("pdfsolring01", "Sol Ring.pdf"), alternates: [] }],
};

describe("v0.1.46: Partial Foil offers the Standard edition's card backs", () => {
  it("keeps the Partial Foil back first, then the four Standard backs, and does not change the default", () => {
    const catalogue = catalogueFromTree(
      folder("silk", "Silksong", [
        folder("std", "1_Silksong Standard Edition", [
          folder("full", "Full Deck", [
            file("stdsol0000001", "Sol Ring.jpg"),
            folder("backs", "Card Back", [
              file("stdback000001", "Card Back 1.jpg"),
              file("stdback000002", "Card Back 2.jpg"),
              file("stdback000003", "Card Back 3.jpg"),
              file("stdback000004", "Card Back 4.jpg"),
            ]),
          ]),
        ]),
        folder("pf", "3_Silksong Partial Foil Edition", [
          folder("pdf", "PDF Partial Foil Map", [
            folder("deck", "Full Deck", [file("pdfsolring01", "Sol Ring.pdf"), file("pfcardback001", "card back.png")]),
          ]),
        ]),
      ]),
    );
    const partial = catalogue.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(partial.backs.map((item) => item.id)).toEqual(["pfcardback001", "stdback000001", "stdback000002", "stdback000003", "stdback000004"]);
    expect(partial.backs.map((item) => item.name)).toEqual(["card back", "Card Back 1", "Card Back 2", "Card Back 3", "Card Back 4"]);
    expect(partial.backs).toHaveLength(5);
    const draft = freshDraft(catalogue, partial, "new-deck", new Date("2026-12-13T00:00:00.000Z"));
    expect(draft.cardbackId).toBe("pfcardback001");
    expect(draft.cardbackId).toBe(partial.backs[0]!.id);
  });

  it("joins Standard backs when the Partial Foil pack is unlocked beside the shipped Standard edition", () => {
    const shipped = deck("silksong", "Silksong", [
      standardEdition([back("stdback000001", "Card Back 1"), back("stdback000002", "Card Back 2"), back("stdback000003", "Card Back 3"), back("stdback000004", "Card Back 4")]),
    ]);
    const unlocked = deck("silksong", "Silksong", [partialEdition([back("pfcardback001", "card back")], [sol])]);
    const merged = mergeCatalogues([shipped], [unlocked]);
    const partial = merged.find((item) => item.id === "silksong")!.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(partial.backs.map((item) => [item.id, item.name])).toEqual([
      ["pfcardback001", "card back"],
      ["stdback000001", "Card Back 1"],
      ["stdback000002", "Card Back 2"],
      ["stdback000003", "Card Back 3"],
      ["stdback000004", "Card Back 4"],
    ]);
    expect(shipped.editions[0]!.backs).toHaveLength(4);
  });

  it("keeps two files that share a name when their ids differ, and labels the Standard one", () => {
    const catalogue = catalogueFromTree(
      folder("silkdup", "Silksong", [
        folder("std", "1_Silksong Standard Edition", [
          folder("full", "Full Deck", [file("stdsol0000002", "Sol Ring.jpg"), file("stdbacksame01", "card back.jpg")]),
        ]),
        folder("pf", "3_Silksong Partial Foil Edition", [
          folder("pdf", "PDF Partial Foil Map", [
            folder("deck", "Full Deck", [file("pfsol00000002", "Sol Ring.pdf"), file("pfbacksame001", "card back.png")]),
          ]),
        ]),
      ]),
    );
    const partial = catalogue.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(partial.backs.map((item) => [item.id, item.name])).toEqual([
      ["pfbacksame001", "card back"],
      ["stdbacksame01", "card back (Standard)"],
    ]);
  });

  it("skips a Standard back that is the same Drive file as one already listed", () => {
    const shared = back("stdback000001", "Card Back 1");
    const catalogue = deck("silksong", "Silksong", [
      standardEdition([shared, back("stdback000002", "Card Back 2")]),
      partialEdition([back("stdback000001", "card back")]),
    ]);
    const partial = withStandardBacks(catalogue).editions.find((edition) => edition.printType === "partial_foil")!;
    expect(partial.backs.map((item) => [item.id, item.name])).toEqual([
      ["stdback000001", "card back"],
      ["stdback000002", "Card Back 2"],
    ]);
  });

  it("leaves a Partial Foil edition unchanged when the deck has no Standard edition", () => {
    const catalogue = catalogueFromTree(
      folder("pfroot", "3_Silksong Partial Foil Edition", [
        folder("dx", "2_Silksong Deluxe Edition", [
          folder("full", "Full Deck", [file("dxsol00000001", "Sol Ring.png"), file("dxback0000001", "Card Back 9.jpg")]),
        ]),
        folder("pdf", "PDF Partial Foil Map", [
          folder("deck", "Full Deck", [file("pdfsol0000001", "Sol Ring.pdf"), file("pfback0000001", "card back.png")]),
        ]),
      ]),
    );
    const partial = catalogue.editions.find((edition) => edition.printType === "partial_foil")!;
    const deluxe = catalogue.editions.find((edition) => edition.id.includes("deluxe"))!;
    expect(partial.backs.map((item) => item.id)).toEqual(["pfback0000001"]);
    expect(deluxe.backs.map((item) => item.id)).toEqual(["dxback0000001"]);
    expect(artIdsOf(partial).has("dxback0000001")).toBe(false);

    const other = deck("other", "Other Game", [partialEdition([back("pfonlyback001", "card back")])]);
    const shipped = deck("silksong", "Silksong", [standardEdition([back("stdback000001", "Card Back 1")])]);
    const merged = mergeCatalogues([shipped], [other]);
    expect(merged.find((item) => item.name === "Other Game")!.editions[0]!.backs.map((item) => item.id)).toEqual(["pfonlyback001"]);
  });

  it("leaves a Partial Foil edition with no backs of its own empty at every join", () => {
    const stdBacks = [back("stdback000001", "Card Back 1"), back("stdback000002", "Card Back 2"), back("stdback000003", "Card Back 3"), back("stdback000004", "Card Back 4")];
    const fromTree = catalogueFromTree(
      folder("silk0", "Silksong", [
        folder("std", "1_Silksong Standard Edition", [
          folder("full", "Full Deck", [
            file("stdsol0000003", "Sol Ring.jpg"),
            folder("backs", "Card Back", stdBacks.map((item) => file(item.id, `${item.name}.jpg`))),
          ]),
        ]),
        folder("pf", "3_Silksong Partial Foil Edition", [
          folder("pdf", "PDF Partial Foil Map", [folder("deck", "Full Deck", [file("pdfsolring01", "Sol Ring.pdf")])]),
        ]),
      ]),
    );
    const treePartial = fromTree.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(treePartial.backs).toEqual([]);
    expect(freshDraft(fromTree, treePartial, "empty-back", new Date("2026-12-13T00:00:00.000Z")).cardbackId).toBeNull();

    const shipped = deck("silksong", "Silksong", [standardEdition(stdBacks, [
      { id: "std-sol", name: "Sol Ring", role: "main", defaultQty: 1, faces: [{ id: "std-sol:front", name: "Sol Ring", defaultArt: art("jpg-sol", "Sol Ring.jpg"), alternates: [] }] },
    ])]);
    const emptyPf = deck("silksong", "Silksong", [partialEdition([], [sol])]);
    const thumbs = assignPartialFoilThumbs(structuredClone(emptyPf), [shipped]);
    expect(thumbs.editions.find((edition) => edition.printType === "partial_foil")!.backs).toEqual([]);

    const merged = mergeCatalogues([shipped], [emptyPf]);
    const mergedPartial = merged.find((item) => item.id === "silksong")!.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(mergedPartial.backs).toEqual([]);
    const saved: SavedDeck = {
      id: "old-empty",
      name: "Old empty",
      deckId: "silksong",
      deckName: "Silksong",
      editionId: "partial-foil",
      editionName: "Partial Foil",
      printType: "partial_foil",
      treatment: null,
      cardbackId: null,
      cards: [{ cardId: "main-sol-ring", locked: false, pairs: [{ art: "pdfsolring01", qty: 1 }] }],
      updatedAt: "2026-11-02T00:00:00.000Z",
    };
    const resolved = resolveSavedDeck(saved, [], merged);
    expect(resolved.deck.cardbackId).toBeNull();
    expect(resolved.edition!.backs).toEqual([]);
    expect(() =>
      buildXml({
        slots: [{ front: { id: "pdfsolring01", name: "Sol Ring.pdf", query: "sol ring" } }],
        cardback: resolved.deck.cardbackId || resolved.edition!.backs[0]?.id || "",
        deck: "Silksong",
        printType: "partial_foil",
        pdfIds: new Set(["pdfsolring01"]),
      }),
    ).toThrow(/card back/);

    const names = ["Sol Ring", "Island", "Plains", "Swamp"];
    const pfCards = names.map((name) => ({
      id: `pf-${name}`,
      name,
      role: "main" as const,
      defaultQty: 1,
      faces: [{ id: `pf-${name}:front`, name, defaultArt: art(`pdf-${name}`, `${name}.pdf`), alternates: [] }],
    }));
    const stdCards = names.map((name) => ({
      id: `std-${name}`,
      name,
      role: "main" as const,
      defaultQty: 1,
      faces: [{ id: `std-${name}:front`, name, defaultArt: art(`jpg-${name}`, `${name}.jpg`), alternates: [] }],
    }));
    const identified = deck("silksong", "Silksong", [standardEdition(stdBacks, stdCards)]);
    const lost = deck("partial-foil", "Partial Foil", [partialEdition([], pfCards)]);
    const rescoped = rescopeNamelessPacks([{ catalogue: lost }], [identified]);
    expect(rescoped[0]!.catalogue.editions[0]!.backs).toEqual([]);
    const withOwn = deck("partial-foil", "Partial Foil", [partialEdition([back("pfcardback001", "card back")], pfCards)]);
    const rescopedOwn = rescopeNamelessPacks([{ catalogue: withOwn }], [identified]);
    expect(rescopedOwn[0]!.catalogue.editions[0]!.backs.map((item) => item.id)).toEqual(["pfcardback001", "stdback000001", "stdback000002", "stdback000003", "stdback000004"]);
  });

  it("borrows Persona 5's Standard backs for a P5 Partial Foil pack, and a nameless pack's by its files", () => {
    const stdBacks = [back("stdback000001", "Card Back 1"), back("stdback000002", "Card Back 2"), back("stdback000003", "Card Back 3"), back("stdback000004", "Card Back 4")];
    const persona = deck("persona-5", "Persona 5", [standardEdition(stdBacks)]);
    const p5 = deck("p5", "P5", [partialEdition([back("pfcardback001", "card back")])]);
    const byAlias = mergeCatalogues([persona], [p5]).find((item) => item.id === "p5")!;
    expect(byAlias.editions[0]!.backs.map((item) => item.id)).toEqual(["pfcardback001", "stdback000001", "stdback000002", "stdback000003", "stdback000004"]);
    const sxf = deck("sxf", "SxF", [standardEdition(stdBacks)]);
    const spy = deck("spy-x-family", "Spy x Family", [partialEdition([back("pfcardback001", "card back")])]);
    expect(mergeCatalogues([sxf], [spy]).find((item) => item.id === "spy-x-family")!.editions[0]!.backs.map((item) => item.id)).toEqual([
      "pfcardback001",
      "stdback000001",
      "stdback000002",
      "stdback000003",
      "stdback000004",
    ]);

    const collided = deck("p5", "Picnic Supplies", [partialEdition([back("ownback000001", "card back")])]);
    const collidedSpy = deck("spy-x-family", "Spy Games", [partialEdition([back("ownback000002", "card back")])]);
    const unrelated = mergeCatalogues([persona, sxf], [collided, collidedSpy]);
    expect(unrelated.find((item) => item.id === "p5")!.editions[0]!.backs.map((item) => item.id)).toEqual(["ownback000001"]);
    expect(unrelated.find((item) => item.id === "spy-x-family")!.editions[0]!.backs.map((item) => item.id)).toEqual(["ownback000002"]);

    const names = ["Sol Ring", "Island", "Plains", "Swamp"];
    const pfCards = names.map((name) => ({
      id: `pf-${name}`,
      name,
      role: "main" as const,
      defaultQty: 1,
      faces: [{ id: `pf-${name}:front`, name, defaultArt: art(`pdf-${name}`, `${name}.pdf`), alternates: [] }],
    }));
    const stdCards = names.map((name) => ({
      id: `std-${name}`,
      name,
      role: "main" as const,
      defaultQty: 1,
      faces: [{ id: `std-${name}:front`, name, defaultArt: art(`jpg-${name}`, `${name}.jpg`), alternates: [] }],
    }));
    const named = deck("silksong", "Silksong", [standardEdition(stdBacks, stdCards)]);
    const lost = deck("partial-foil", "Partial Foil", [partialEdition([back("pfcardback001", "card back")], pfCards)]);
    const partial = mergeCatalogues([named], [lost]).find((item) => item.name === "Partial Foil")!.editions[0]!;
    expect(partial.backs[0]!.id).toBe("pfcardback001");
    expect(partial.backs.map((item) => item.id)).toEqual(["pfcardback001", "stdback000001", "stdback000002", "stdback000003", "stdback000004"]);
  });

  it("restores an old save on the same back, and still offers the Standard backs", () => {
    const shipped = deck("silksong", "Silksong", [
      standardEdition([back("stdback000001", "Card Back 1"), back("stdback000002", "Card Back 2"), back("stdback000003", "Card Back 3"), back("stdback000004", "Card Back 4")]),
    ]);
    const catalogue = deck("silksong", "Silksong", [partialEdition([back("pfcardback001", "card back")], [sol])]);
    const pack: UnlockedPack = { packHash: packHash("silksong-pf-folder"), savedAt: "2026-11-01T00:00:00.000Z", catalogue };
    const map = new Map<string, string>();
    const store = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
    writeUnlocked(store, [pack]);
    const loaded = loadUnlocked(store);
    expect(loaded[0]!.catalogue.editions[0]!.backs.map((item) => item.id)).toEqual(["pfcardback001"]);
    const merged = mergeCatalogues([shipped], loaded);
    const partial = merged[0]!.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(partial.backs.map((item) => item.id)).toEqual(["pfcardback001", "stdback000001", "stdback000002", "stdback000003", "stdback000004"]);
    const saved: SavedDeck = {
      id: "old-silk",
      name: "Old Silksong",
      deckId: "silksong",
      deckName: "Silksong",
      editionId: "partial-foil",
      editionName: "Partial Foil",
      packHash: pack.packHash,
      printType: "partial_foil",
      treatment: null,
      cardbackId: "pfcardback001",
      cards: [{ cardId: "main-sol-ring", locked: false, pairs: [{ art: "pdfsolring01", qty: 1 }] }],
      updatedAt: "2026-11-02T00:00:00.000Z",
    };
    const resolved = resolveSavedDeck(saved, loaded, merged);
    expect(resolved.deck.cardbackId).toBe("pfcardback001");
    expect(resolved.edition!.backs[0]!.id).toBe("pfcardback001");
    expect(resolved.edition!.backs).toHaveLength(5);
    expect(loaded[0]!.catalogue.editions[0]!.backs).toHaveLength(1);
  });

  it("accepts a Standard back as the cardback of a partial foil order, including a split order", () => {
    const shipped = deck("silksong", "Silksong", [
      standardEdition(
        [back("stdback000001", "Card Back 1"), back("stdback000002", "Card Back 2"), back("stdback000003", "Card Back 3"), back("stdback000004", "Card Back 4")],
        [{ id: "std-sol", name: "Sol Ring", role: "main", defaultQty: 1, faces: [{ id: "std-sol:front", name: "Sol Ring", defaultArt: art("stdsolring001", "Sol Ring.jpg"), alternates: [] }] }],
      ),
    ]);
    const unlocked = deck("silksong", "Silksong", [partialEdition([back("pfcardback001", "card back")], [sol])]);
    const partial = mergeCatalogues([shipped], [unlocked])[0]!.editions.find((edition) => edition.printType === "partial_foil")!;
    const slots = [{ front: { id: "pdfsolring01", name: "Sol Ring.pdf", query: "sol ring" } }];
    const cardback = "stdback000001";
    expect(artIdsOf(partial).has(cardback)).toBe(true);
    expect(() => assertIdsAllowed(slots, cardback, artIdsOf(partial))).not.toThrow();
    const xml = buildXml({
      slots,
      cardback,
      deck: "Silksong",
      printType: "partial_foil",
      pdfIds: pdfIdsInEdition(partial),
      foilMode: "partial",
    });
    expect(xml).toContain("<cardback>stdback000001</cardback>");
    expect(xml).toContain("<printType>partial_foil</printType>");
    expect(xml).toContain("<foilmode>partial</foilmode>");
    expect(xml).toContain("<id>pdfsolring01</id>");
    expect(() =>
      buildXml({
        slots: [{ front: { id: "stdback000001", name: "Card Back 1.jpg", query: "card back" } }],
        cardback,
        deck: "Silksong",
        printType: "partial_foil",
        pdfIds: pdfIdsInEdition(partial),
      }),
    ).toThrow(/PDF fronts/);

    const xmls = splitExportByPrintType({
      deck: "Silksong",
      cardback,
      pdfIds: pdfIdsInEdition(partial),
      foilMode: "foil",
      slots: [
        { printType: "standard", front: { id: "stdsolring001", name: "Sol Ring.jpg", query: "sol ring" } },
        { printType: "partial_foil", front: { id: "pdfsolring01", name: "Sol Ring.pdf", query: "sol ring" } },
      ],
    });
    expect(xmls).toHaveLength(2);
    expect(xmls[0]).toContain("<printType>standard</printType>");
    expect(xmls[0]).toContain("<foilmode>foil</foilmode>");
    expect(xmls[0]).toContain("<cardback>stdback000001</cardback>");
    expect(xmls[0]).toContain("stdsolring001");
    expect(xmls[0]).not.toContain("pdfsolring01");
    expect(xmls[1]).toContain("<printType>partial_foil</printType>");
    expect(xmls[1]).toContain("<foilmode>partial</foilmode>");
    expect(xmls[1]).toContain("<cardback>stdback000001</cardback>");
    expect(xmls[1]).toContain("pdfsolring01");
    expect(xmls[1]).not.toContain("stdsolring001");
  });

  it("does not write Partial Foil editions into the shipped deck JSON", () => {
    const files = readdirSync("public/decks").filter((name) => name.endsWith(".json") && name !== "index.json");
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const catalogue = JSON.parse(readFileSync(`public/decks/${name}`, "utf8")) as DeckCatalogue;
      expect(catalogue.editions.every((edition) => edition.printType !== "partial_foil"), name).toBe(true);
    }
  });
});
