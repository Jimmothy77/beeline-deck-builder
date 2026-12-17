import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { artIdsOf } from "@/lib/group";
import { selectionToSlots, type SavedCard } from "@/lib/selection";
import { mergeCatalogues, packHash, resolveSavedDeck, type UnlockedPack } from "@/lib/storage";
import type { ArtFile, CardFace, DeckCard, DeckCatalogue, Edition, PrintType } from "@/lib/types";
import { buildXml, type FoilMode } from "@/lib/xml";
import { importPrintOrder, parsePrintOrder } from "@/lib/xml-import";

const NOW = new Date("2026-12-17T00:00:00.000Z");

function art(id: string, name: string, tone?: ArtFile["tone"]): ArtFile {
  return { id, name, thumbId: id, label: name.replace(/\.[a-z0-9]+$/i, ""), ...(tone ? { tone } : {}) };
}

function face(id: string, name: string, file: ArtFile, alts: ArtFile[] = []): CardFace {
  return { id, name, defaultArt: file, alternates: alts };
}

function card(id: string, name: string, role: DeckCard["role"], faces: CardFace[]): DeckCard {
  return { id, name, role, faces, defaultQty: role === "main" ? 1 : 0 };
}

function pondEdition(printType: PrintType = "standard"): Edition {
  const ext = printType === "partial_foil" ? "pdf" : "png";
  return {
    id: printType === "partial_foil" ? "partial-foil" : "standard",
    name: printType === "partial_foil" ? "Partial Foil" : "Standard",
    printType,
    cards: [
      card("card-akroma", "Akroma // Vale", "main", [
        face("akroma-front", "Akroma", art("akroma-front1", `Akroma.${ext}`), [art("akroma-alt001", `Akroma 2.${ext}`)]),
        face("akroma-back", "Vale", art("akroma-back01", `Vale.${ext}`), [art("akroma-back02", `Vale 2.${ext}`)]),
      ]),
      card("card-island", "Fire & Ice", "main", [
        face("island-front", "Fire & Ice", art("island-front1", `Fire & Ice.${ext}`), [
          art("island-alt001", `Fire & Ice 2.${ext}`),
          art("island-bw0001", `Fire & Ice bw.${ext}`, "bw"),
          art("island-co0001", `Fire & Ice color.${ext}`, "color"),
        ]),
      ]),
      card("card-treasure", "Treasure", "token", [face("treasure-face", "Treasure", art("treasure-art1", `Treasure.${ext}`))]),
      card("card-swan", "Swan Song", "extra", [face("swan-face", "Swan Song", art("swansong-art1", `Swan Song.${ext}`))]),
    ],
    backs: [
      { id: "cardback00001", name: "Card Back 1", thumbId: "cardback00001" },
      { id: "cardback00002", name: "Card Back 2", thumbId: "cardback00002" },
    ],
    notes: [],
  };
}

function catalogue(name = "Pond", edition = pondEdition()): DeckCatalogue {
  return { id: name === "Pond" ? "pond" : name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, creator: "Beespair", editions: [edition] };
}

function row(cardId: string, pairs: SavedCard["pairs"]): SavedCard {
  return { cardId, locked: false, pairs };
}

function xmlFor(edition: Edition, deckName: string, cards: SavedCard[], extra: { cardback?: string; foilMode?: FoilMode; treatment?: string | null; cardBacks?: Record<string, string>; printFlip?: boolean } = {}): string {
  const cardback = extra.cardback ?? edition.backs[0]!.id;
  const slots = selectionToSlots(edition, cards, { cardback, cardBacks: extra.cardBacks, printFlipBacksAsFronts: extra.printFlip === true });
  return buildXml({
    slots,
    cardback,
    deck: deckName,
    printType: edition.printType,
    treatment: extra.treatment,
    foil: Boolean(extra.treatment),
    foilMode: extra.foilMode,
    pdfIds: edition.printType === "partial_foil" ? artIdsOf(edition) : undefined,
  });
}

function slotsOf(edition: Edition, cards: SavedCard[], extra: { cardback?: string | null; cardBacks?: Record<string, string>; printFlip?: boolean } = {}) {
  return selectionToSlots(edition, cards, { cardback: extra.cardback, cardBacks: extra.cardBacks, printFlipBacksAsFronts: extra.printFlip === true });
}

describe("parsePrintOrder", () => {
  const edition = pondEdition();
  const sample = () =>
    xmlFor(edition, "Pond", [row("card-island", [{ art: "island-front1", qty: 1 }])], { foilMode: "nonfoil" });

  it("reads the current foilmode block and the older foil spellings", () => {
    const current = parsePrintOrder(sample());
    expect(current.foilMode).toBe("nonfoil");
    expect(current.deck).toBe("Pond");
    expect(current.printType).toBe("standard");
    expect(current.quantity).toBe(1);
    const details = (foil: string) => sample().replace(/\r?\n[ \t]*<foilmode>[^<]*<\/foilmode>/, "").replace(/<foil>[^<]*<\/foil>/, `<foil>${foil}</foil>`);
    expect(parsePrintOrder(details("true")).foilMode).toBe("foil");
    expect(parsePrintOrder(details("false")).foilMode).toBe("nonfoil");
    expect(parsePrintOrder(details("foil")).foilMode).toBe("foil");
    expect(parsePrintOrder(details("nonfoil")).foilMode).toBe("nonfoil");
    const partial = xmlFor(pondEdition("partial_foil"), "Pond", [row("card-island", [{ art: "island-front1", qty: 1 }])], { foilMode: "partial" });
    expect(parsePrintOrder(partial).foilMode).toBe("partial");
    expect(parsePrintOrder(partial.replace(/\r?\n[ \t]*<foilmode>[^<]*<\/foilmode>/, "")).foilMode).toBe("partial");
    expect(parsePrintOrder(details("partial").replace("<printType>standard</printType>", "<printType>partial_foil</printType>")).foilMode).toBe("partial");
  });

  it("unescapes names and keeps a double-faced back on its slot", () => {
    const xml = xmlFor(edition, "Silk & Song", [row("card-akroma", [{ art: "akroma-front1", qty: 1, back: "akroma-back01" }])], { foilMode: "foil" });
    const order = parsePrintOrder(xml.replace("<deck>Silk &amp; Song</deck>", "<deck>Silk &amp; Song</deck>"));
    expect(order.deck).toBe("Silk & Song");
    expect(order.slots[0]).toMatchObject({ front: { id: "akroma-front1", name: "Akroma.png" }, back: { id: "akroma-back01", name: "Vale.png" } });
  });

  it("rejects a file that is not a BeeLine order", () => {
    expect(() => parsePrintOrder("hello")).toThrow(/isn't a BeeLine/);
    expect(() => parsePrintOrder("<html><body>order</body></html>")).toThrow(/isn't a BeeLine/);
    expect(() => parsePrintOrder("<order><fronts></fronts><cardback>cardback00001</cardback></order>")).toThrow(/no BeeLine deck block/);
    expect(() => parsePrintOrder(sample().replace("<printType>standard</printType>", "<printType>shiny</printType>"))).toThrow(/print type/);
    expect(() => parsePrintOrder(sample().replace("<quantity>1</quantity>", "<quantity>4</quantity>"))).toThrow(/says it has 4/);
    expect(() => parsePrintOrder(`${sample()}\n${sample()}`)).toThrow(/more than one print order/);
    const doubled = sample().replace("<slots>0</slots>", "<slots>0,0</slots>");
    expect(() => parsePrintOrder(doubled)).toThrow(/Two fronts claim/);
  });
});

describe("importPrintOrder", () => {
  const edition = pondEdition();
  const pond = catalogue();

  it("restores quantities, separate arts, the deck back, a double-faced back, foil, and treatment", () => {
    const cards = [
      row("card-akroma", [
        { art: "akroma-front1", qty: 2, back: "akroma-back01" },
        { art: "akroma-alt001", qty: 1, back: "akroma-back02" },
      ]),
      row("card-island", [
        { art: "island-front1", qty: 2 },
        { art: "island-alt001", qty: 1 },
      ]),
    ];
    const xml = xmlFor(edition, "Pond", cards, { cardback: "cardback00002", foilMode: "foil", treatment: "Standard Holo Rainbow" });
    const imported = importPrintOrder(xml, [pond], { id: "imported-1", now: NOW });
    expect(imported.notice).toBeNull();
    expect(imported.deck).toMatchObject({
      id: "imported-1",
      name: "Pond · Standard",
      deckId: "pond",
      deckName: "Pond",
      editionId: "standard",
      editionName: "Standard",
      printType: "standard",
      treatment: "Standard Holo Rainbow",
      foilChoice: "foil",
      cardbackId: "cardback00002",
      printFlipBacksAsFronts: false,
      updatedAt: NOW.toISOString(),
    });
    expect(imported.deck.cards).toEqual([
      { cardId: "card-akroma", locked: false, pairs: cards[0]!.pairs },
      { cardId: "card-island", locked: false, pairs: cards[1]!.pairs },
    ]);
    expect(slotsOf(edition, imported.deck.cards, { cardback: imported.deck.cardbackId })).toEqual(slotsOf(edition, cards, { cardback: "cardback00002" }));
  });

  it("restores a per-card back and a flip-card back printed as its own front", () => {
    const cards = [row("card-island", [{ art: "island-front1", qty: 2 }]), row("card-akroma", [{ art: "akroma-front1", qty: 1, back: "akroma-back01" }])];
    const cardBacks = { "card-island": "swansong-art1", "card-akroma": "cardback00002" };
    const xml = xmlFor(edition, "Pond", cards, { cardBacks, foilMode: "nonfoil" });
    const imported = importPrintOrder(xml, [pond], { id: "backs", now: NOW });
    expect(imported.deck.cardBacks).toEqual(cardBacks);
    expect(imported.deck.foilChoice).toBe("nonfoil");
    expect(imported.deck.cards.find((card) => card.cardId === "card-island")!.pairs).toEqual([{ art: "island-front1", qty: 2 }]);
    expect(slotsOf(edition, imported.deck.cards, { cardback: imported.deck.cardbackId, cardBacks: imported.deck.cardBacks })).toEqual(
      slotsOf(edition, cards, { cardback: edition.backs[0]!.id, cardBacks }),
    );

    const partial = pondEdition("partial_foil");
    const partialDeck = catalogue("Pond", partial);
    const flip = [row("card-akroma", [{ art: "akroma-front1", qty: 2, back: "akroma-back01" }])];
    const flipXml = xmlFor(partial, "Pond", flip, { foilMode: "partial", printFlip: true });
    const flipped = importPrintOrder(flipXml, [partialDeck], { id: "flip", now: NOW });
    expect(flipped.deck.printType).toBe("partial_foil");
    expect(flipped.deck.printFlipBacksAsFronts).toBe(true);
    expect(flipped.deck.foilChoice).toBeUndefined();
    expect(flipped.deck.cards[0]!.pairs).toEqual([{ art: "akroma-front1", qty: 2, back: "akroma-back01" }]);
    expect(slotsOf(partial, flipped.deck.cards, { cardback: flipped.deck.cardbackId, printFlip: true })).toEqual(slotsOf(partial, flip, { cardback: partial.backs[0]!.id, printFlip: true }));
  });

  it("keeps a Black and White pick and an older true/false foil flag", () => {
    const cards = [row("card-island", [{ art: "island-bw0001", qty: 3 }])];
    const xml = xmlFor(edition, "Pond", cards, { foilMode: "foil" }).replace(/\r?\n[ \t]*<foilmode>[^<]*<\/foilmode>/, "");
    const imported = importPrintOrder(xml, [pond], { id: "bw", now: NOW });
    expect(imported.deck.foilChoice).toBe("foil");
    expect(imported.deck.tone).toBe("bw");
    expect(imported.deck.cards[0]!.pairs).toEqual([{ art: "island-bw0001", qty: 3 }]);
    const silent = xml.replace(/\r?\n[ \t]*<foil>[^<]*<\/foil>/, "");
    expect(importPrintOrder(silent, [pond], { id: "quiet", now: NOW }).notice).toMatch(/doesn't say Foil or Non-foil/);
  });

  it("loads the cards that match and names the file ids that don't", () => {
    const cards = [row("card-akroma", [{ art: "akroma-front1", qty: 1, back: "akroma-back01" }]), row("card-island", [{ art: "island-front1", qty: 2 }])];
    const xml = xmlFor(edition, "Pond", cards, { foilMode: "nonfoil" })
      .replaceAll("island-front1", "missing-file1")
      .replaceAll("akroma-back01", "missing-back01")
      .replaceAll("cardback00001", "missing-deck01");
    const imported = importPrintOrder(xml, [pond], { id: "partial-match", now: NOW });
    expect(imported.deck.cards.map((card) => card.cardId)).toEqual(["card-akroma"]);
    expect(imported.deck.cardbackId).toBe("cardback00001");
    expect(imported.notice).toMatch(/Fire & Ice \(missing-file1\) ×2/);
    expect(imported.notice).toMatch(/left out/);
    expect(imported.notice).toMatch(/Vale \(missing-back01\)/);
    expect(imported.notice).toMatch(/card back in the file \(missing-deck01\)/);
    expect(imported.notice).toMatch(/Card Back 1/);
    expect(imported.deck.cards[0]!.pairs[0]!.back).toBe("akroma-back01");
  });

  it("names the Deluxe or Partial Foil folder when that edition is not unlocked", () => {
    const deluxe = buildXml({
      slots: [{ front: { id: "not-in-pond1", name: "Sol Ring.jpg", query: "sol ring" } }],
      cardback: "not-in-pond2",
      deck: "Pond",
      printType: "standard",
      foilMode: "foil",
    });
    expect(() => importPrintOrder(deluxe, [pond])).toThrow(/Unlock the Pond Deluxe folder/);
    expect(() => importPrintOrder(deluxe, [pond])).toThrow(/Standard edition is already loaded/);
    expect(() => importPrintOrder(deluxe, [pond])).toThrow(/1 card/);
    expect(() => importPrintOrder(deluxe, [pond])).toThrow(/Sol Ring/);
    const partial = buildXml({
      slots: [{ front: { id: "not-in-pond1", name: "Sol Ring.pdf", query: "sol ring" } }],
      cardback: "not-in-pond2",
      deck: "Pond",
      printType: "partial_foil",
      foilMode: "partial",
      pdfIds: new Set(["not-in-pond1"]),
    });
    expect(() => importPrintOrder(partial, [pond])).toThrow(/Unlock the Pond Partial Foil folder/);
    expect(() => importPrintOrder(partial, [pond])).toThrow(/isn't loaded/);
    expect(() => importPrintOrder(buildXml({
      slots: [{ front: { id: "not-in-pond1", name: "Sol Ring.jpg", query: "sol ring" } }],
      cardback: "not-in-pond2",
      deck: "Not A Real Deck",
      printType: "standard",
      foilMode: "nonfoil",
    }), [pond])).toThrow(/No deck named “Not A Real Deck”/);
  });

  it("keeps a Standard card back on an imported Partial Foil order", () => {
    const partial: Edition = {
      ...pondEdition("partial_foil"),
      backs: [{ id: "pfcardback001", name: "card back", thumbId: "pfcardback001" }],
    };
    const pack: UnlockedPack = {
      packHash: packHash("pond-partial-folder"),
      savedAt: "2026-12-01T00:00:00.000Z",
      catalogue: { id: "pond", name: "Pond", creator: "Beespair", editions: [partial] },
    };
    const merged = mergeCatalogues([pond], [pack]);
    const edition = merged[0]!.editions.find((item) => item.printType === "partial_foil")!;
    expect(edition.backs.map((back) => back.id)).toEqual(["pfcardback001", "cardback00001", "cardback00002"]);
    const cards = [row("card-island", [{ art: "island-front1", qty: 1 }])];
    const xml = xmlFor(edition, "Pond", cards, { cardback: "cardback00001", foilMode: "partial" });
    const imported = importPrintOrder(xml, merged, { id: "pf-std-back", now: NOW });
    expect(imported.deck.printType).toBe("partial_foil");
    expect(imported.deck.cardbackId).toBe("cardback00001");
    expect(imported.deck.foilChoice).toBeUndefined();
    expect(imported.notice ?? "").not.toMatch(/card back in the file/);
    expect(slotsOf(edition, imported.deck.cards, { cardback: imported.deck.cardbackId })).toEqual(slotsOf(edition, cards, { cardback: "cardback00001" }));
  });

  it("opens an unlocked Deluxe edition by its file ids and still opens Standard when those ids are the free ones", () => {
    const deluxeEdition: Edition = {
      ...pondEdition(),
      id: "deluxe",
      name: "Deluxe",
      cards: pondEdition().cards.map((item) => ({
        ...item,
        faces: item.faces.map((side) => ({
          ...side,
          defaultArt: side.defaultArt ? { ...side.defaultArt, id: `d${side.defaultArt.id}` } : null,
          alternates: side.alternates.map((file) => ({ ...file, id: `d${file.id}` })),
        })),
      })),
      backs: pondEdition().backs.map((back) => ({ ...back, id: `d${back.id}`, thumbId: `d${back.id}` })),
    };
    const pack: UnlockedPack = {
      packHash: packHash("pond-deluxe-folder"),
      savedAt: "2026-12-01T00:00:00.000Z",
      catalogue: { id: "pond", name: "Pond", creator: "Beespair", editions: [deluxeEdition] },
    };
    const merged = mergeCatalogues([pond], [pack]);
    const deluxeCards = [row("card-island", [{ art: "disland-front1", qty: 2 }])];
    const deluxeXml = xmlFor(deluxeEdition, "Pond", deluxeCards, { cardback: "dcardback00001", foilMode: "nonfoil" });
    const opened = importPrintOrder(deluxeXml, merged, { id: "deluxe-1", now: NOW });
    expect(opened.deck.editionName).toBe("Deluxe · Pond");
    expect(opened.deck.foilChoice).toBe("nonfoil");
    expect(opened.deck.packHash).toBe(pack.packHash);
    expect(opened.deck.cards[0]!.pairs).toEqual([{ art: "disland-front1", qty: 2 }]);
    const resolved = resolveSavedDeck(opened.deck, [pack], merged);
    expect(resolved.edition?.name).toBe("Deluxe · Pond");
    expect(resolved.note).toBeNull();

    const standardXml = xmlFor(edition, "Pond", [row("card-island", [{ art: "island-front1", qty: 1 }])], { foilMode: "foil" });
    expect(importPrintOrder(standardXml, merged, { id: "std", now: NOW }).deck.editionName).toBe("Standard");
  });

  it("matches a deck under its other name, and a nameless Partial Foil file by its cards", () => {
    const sxf = catalogue("SxF");
    sxf.id = "sxf";
    const xml = xmlFor(sxf.editions[0]!, "Spy x Family", [row("card-island", [{ art: "island-front1", qty: 1 }])], { foilMode: "foil" });
    expect(importPrintOrder(xml, [sxf], { id: "sxf", now: NOW }).deck.deckName).toBe("SxF");

    const nier = catalogue("Nier", pondEdition("partial_foil"));
    nier.id = "nier";
    const eggman = catalogue("Eggman", pondEdition("partial_foil"));
    eggman.id = "eggman";
    eggman.editions[0] = {
      ...eggman.editions[0]!,
      cards: eggman.editions[0]!.cards.map((item) => ({
        ...item,
        faces: item.faces.map((side) => ({
          ...side,
          defaultArt: side.defaultArt ? { ...side.defaultArt, id: `e${side.defaultArt.id}` } : null,
          alternates: side.alternates.map((file) => ({ ...file, id: `e${file.id}` })),
        })),
      })),
    };
    const named = xmlFor(nier.editions[0]!, "Partial Foil", [row("card-akroma", [{ art: "akroma-front1", qty: 1, back: "akroma-back01" }]), row("card-island", [{ art: "island-front1", qty: 1 }])], { foilMode: "partial" });
    const opened = importPrintOrder(named, [nier, eggman], { id: "pf", now: NOW });
    expect(opened.deck.deckName).toBe("Nier");
    expect(opened.notice).toMatch(/Partial Foil/);
    expect(opened.notice).toMatch(/Nier/);
  });

  it("refuses an order whose files match two editions equally", () => {
    const left = catalogue("Left");
    const right = catalogue("Right");
    right.id = "right";
    const xml = xmlFor(left.editions[0]!, "Neither", [row("card-island", [{ art: "island-front1", qty: 1 }])], { foilMode: "foil" });
    expect(() => importPrintOrder(xml, [left, right])).toThrow(/equally/);
    expect(() => importPrintOrder(xml, [left, right])).toThrow(/nothing was opened/);
  });

  it("round-trips a shipped standard card, including a second art", () => {
    const shipped = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../public/decks/silksong.json"), "utf8")) as DeckCatalogue;
    const loaded = shipped.editions[0]!;
    const cardFace = shipped.editions[0]!.cards.find((item) => item.faces[0]?.defaultArt && item.faces[1]?.defaultArt && item.faces[0]?.alternates[0]);
    expect(cardFace).toBeTruthy();
    const front = cardFace!.faces[0]!.defaultArt!;
    const alt = cardFace!.faces[0]!.alternates[0]!;
    const back = cardFace!.faces[1]!.defaultArt!;
    const cards = [row(cardFace!.id, [{ art: front.id, qty: 2, back: back.id }, { art: alt.id, qty: 1, back: back.id }])];
    const xml = xmlFor(loaded, shipped.name, cards, { foilMode: "nonfoil" });
    const imported = importPrintOrder(xml, [shipped], { id: "shipped", now: NOW });
    expect(imported.notice).toBeNull();
    expect(imported.deck.cards).toEqual([{ cardId: cardFace!.id, locked: false, pairs: cards[0]!.pairs }]);
    expect(imported.deck.foilChoice).toBe("nonfoil");
    expect(slotsOf(loaded, imported.deck.cards, { cardback: imported.deck.cardbackId })).toEqual(slotsOf(loaded, cards, { cardback: loaded.backs[0]!.id }));
  });
});
