import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalDeckId } from "@/data/deck-aliases";
import { SPLASH_ASSETS, SPLASH_FALLBACK } from "@/data/splash-assets";
import { artIdsOf, catalogueFromTree, looksLikePaidName, nameUnlockedCatalogue, productEditionKind, rescopeNamelessPacks } from "@/lib/group";
import { cleanDeckName, preferDeckName } from "@/lib/names";
import { splashFor } from "@/lib/splash";
import { isDeluxeEdition, mergeCatalogues, packHash, resolveSavedDeck, type SavedDeck, type UnlockedPack } from "@/lib/storage";
import type { DeckCatalogue, RawNode } from "@/lib/types";
import { buildXml } from "@/lib/xml";
import { importPrintOrder } from "@/lib/xml-import";

const deck = (id: string): DeckCatalogue => JSON.parse(readFileSync(`public/decks/${id}.json`, "utf8")) as DeckCatalogue;
const shipped = [deck("nier"), deck("dr-eggman"), deck("persona-5"), deck("sxf")];

const file = (id: string, name: string): RawNode => ({ id, name, folder: false });
const folder = (id: string, name: string, children: RawNode[]): RawNode => ({ id, name, folder: true, children });

const NIER_MAIN = [
  "Buried Ruin (Forest Zone)",
  "Chimil, the Inner Sun (The Sun and the Moon)",
  "Darksteel Forge (Pascal's Dream)",
  "Excalibur, Sword of Eden (Type-4O Blade)",
  "Glaring Fleshraker (Adam and Eve)",
  "Mystic Forge (Salvation)",
];

function eggmanNames(): string[] {
  const names = new Set<string>();
  for (const card of deck("dr-eggman").editions[0]!.cards) {
    if (card.role !== "main") continue;
    const art = card.faces[0]?.defaultArt?.name.replace(/^\d+_[12]_/, "").replace(/\.[a-z]+$/i, "");
    if (art) names.add(art);
    if (names.size >= 6) break;
  }
  return [...names];
}

function personaNames(): string[] {
  const names = new Set<string>();
  for (const card of deck("persona-5").editions[0]!.cards) {
    if (card.role !== "main") continue;
    const art = card.faces[0]?.defaultArt?.name.replace(/^\d+_[12]_/, "").replace(/\.[a-z]+$/i, "");
    if (art) names.add(art);
    if (names.size >= 6) break;
  }
  return [...names];
}

/** A Partial Foil folder whose own name is only "Partial Foil", the link a buyer pastes. */
function partialFoilTree(tag: string, names: string[]): RawNode {
  return folder(`${tag}-root`, "Partial Foil", [
    folder(`${tag}-pdf`, "PDF Partial Foil Map", [
      folder(`${tag}-full`, "Full Deck + Tokens Folder", [
        ...names.map((name, index) => file(`${tag}main${index}aaaa`, `${name}.pdf`)),
        file(`${tag}cardback01`, "card back.png"),
      ]),
    ]),
  ]);
}

function packOf(catalogue: DeckCatalogue, stamp: string): UnlockedPack {
  return { packHash: packHash(stamp), savedAt: "2026-12-01T00:00:00.000Z", catalogue };
}

function artId(catalogue: DeckCatalogue): string {
  return catalogue.editions[0]!.cards[0]!.faces[0]!.defaultArt!.id;
}

describe("Ultimate Edition is Deluxe, and a Partial Foil folder is the deck its files belong to", () => {
  it("reads Ultimate the same way as Deluxe, and still reads the old Deluxe and Partial Foil names", () => {
    expect(cleanDeckName("Nier Ultimate Edition")).toBe("Nier");
    expect(cleanDeckName("P5 Ultimate Edition")).toBe("P5");
    expect(cleanDeckName("Spy x Family Ultimate Edition")).toBe("Spy x Family");
    expect(cleanDeckName("X-Men Ultimate Edition")).toBe("X-Men");
    expect(cleanDeckName("Dr. Eggman Ultimate Edition")).toBe("Dr. Eggman");
    expect(cleanDeckName("Ultimate Edition (1200DPI)")).toBe("");
    expect(cleanDeckName("2_Nier Deluxe Edition")).toBe("Nier");
    expect(cleanDeckName("3_Nier Partial Foil Edition")).toBe("Nier");
    expect(cleanDeckName("Partial Foil")).toBe("");
    expect(preferDeckName("Nier Ultimate Edition")).toBe("Nier");
    expect(preferDeckName("Partial Foil")).toBe("Partial Foil");
    expect(productEditionKind("Nier Ultimate Edition")).toBe("deluxe");
    expect(productEditionKind("Ultimate Edition (1200DPI)")).toBe("deluxe");
    expect(productEditionKind("2_Nier Deluxe Edition")).toBe("deluxe");
    expect(productEditionKind("Partial Foil")).toBe("partial_foil");
    expect(productEditionKind("Deluxe Partial Foil")).toBe("deluxe");
    expect(looksLikePaidName("Nier Ultimate Edition")).toBe(true);
    expect(looksLikePaidName("Full Deck")).toBe(false);
    expect(looksLikePaidName("Standard Edition")).toBe(false);
  });

  it("names a pasted Ultimate folder for the deck, and keeps a Deluxe folder a Foil / Non-Foil edition", () => {
    const ultimate = catalogueFromTree(
      folder("nier-ult", "Nier Ultimate Edition", [
        folder("nier-pf", "Partial Foil", [
          folder("nier-pdf", "PDF Partial Foil Map", [
            folder("nier-full", "Full Deck", [file("nierpdfcard1", "Buried Ruin (Forest Zone).pdf"), file("niercardback1", "card back.png")]),
          ]),
        ]),
      ]),
    );
    expect(ultimate.name).toBe("Nier");
    expect(ultimate.id).toBe("nier");
    expect(ultimate.editions.map((edition) => edition.printType)).toEqual(["partial_foil"]);
    expect(splashFor(canonicalDeckId(ultimate.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.nier);

    const deluxe = catalogueFromTree(
      folder("nier-dx", "2_Nier Deluxe Edition", [folder("nier-dx-full", "Full Deck", [file("nierdxsol001", "Sol Ring.jpg")])]),
    );
    expect(deluxe.name).toBe("Nier");
    expect(deluxe.id).toBe("nier");
    expect(deluxe.editions[0]!.printType).toBe("standard");
    expect(isDeluxeEdition(deluxe.editions[0]!)).toBe(true);
    expect(deluxe.editions[0]!.cards).toHaveLength(1);

    const xmen = catalogueFromTree(
      folder("xmen-ult", "X-Men Ultimate Edition", [
        folder("xmen-deck", "Deck", [
          folder("xmen-dpi", "Ultimate Edition (1200DPI)", [folder("xmen-full", "Full Deck", [file("xmensolring1", "Sol Ring.jpg")])]),
        ]),
      ]),
    );
    expect(xmen.name).toBe("X-Men");
    expect(xmen.id).toBe("x-men");
    expect(xmen.editions[0]!.printType).toBe("standard");
    expect(isDeluxeEdition(xmen.editions[0]!)).toBe(true);
    expect(xmen.editions[0]!.cards.map((card) => card.name)).toEqual(["Sol Ring"]);
    expect(splashFor(canonicalDeckId(xmen.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS["x-men"]);

    const p5 = catalogueFromTree(
      folder("p5-ult", "P5 Ultimate Edition", [folder("p5-full", "Full Deck", [file("p5ultsol001", "Sol Ring.jpg")])]),
    );
    expect(p5.name).toBe("P5");
    expect(p5.id).toBe("p5");
    expect(nameUnlockedCatalogue(p5, shipped)).toBe(p5);
    expect(splashFor(canonicalDeckId(p5.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS["persona-5"]);
    expect(splashFor("p5-ultimate", SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_FALLBACK);
  });

  it("unlocks both the 1200 DPI edition and Partial Foil from an Ultimate Edition root", () => {
    for (const [tag, dpiName] of [
      ["sp", "Ultimate Edition (1200 DPI)"],
      ["ns", "Ultimate Edition (1200DPI)"],
    ] as const) {
      const dpiArt = `${tag}dpiart0001`;
      const pdfArt = `${tag}pfpdf00001`;
      const catalogue = catalogueFromTree(
        folder(`${tag}-root`, "Nier Ultimate Edition", [
          folder(`${tag}-deck`, "Deck", [
            folder(`${tag}-dpi`, dpiName, [folder(`${tag}-full`, "Full Deck", [file(dpiArt, "Sol Ring.jpg")])]),
          ]),
          folder(`${tag}-pf`, "Partial Foil", [
            folder(`${tag}-pdf`, "PDF Partial Foil Map", [
              folder(`${tag}-pfull`, "Full Deck", [file(pdfArt, "Buried Ruin (Forest Zone).pdf"), file(`${tag}pfback0001`, "card back.png")]),
            ]),
          ]),
        ]),
      );
      expect(catalogue.name, dpiName).toBe("Nier");
      expect(catalogue.id, dpiName).toBe("nier");
      expect(catalogue.editions, dpiName).toHaveLength(2);
      const deluxe = catalogue.editions.find((edition) => edition.printType === "standard")!;
      const partial = catalogue.editions.find((edition) => edition.printType === "partial_foil")!;
      expect(isDeluxeEdition(deluxe), dpiName).toBe(true);
      expect(deluxe.cards.map((card) => card.name), dpiName).toEqual(["Sol Ring"]);
      expect(artIdsOf(deluxe).has(dpiArt), dpiName).toBe(true);
      expect(artIdsOf(deluxe).has(pdfArt), dpiName).toBe(false);
      expect(partial.cards.map((card) => card.name), dpiName).toEqual(["Buried Ruin (Forest Zone)"]);
      expect(artIdsOf(partial).has(pdfArt), dpiName).toBe(true);
      expect(artIdsOf(partial).has(dpiArt), dpiName).toBe(false);
      expect(splashFor(canonicalDeckId(catalogue.id), SPLASH_ASSETS, SPLASH_FALLBACK), dpiName).toEqual(SPLASH_ASSETS.nier);
    }
  });

  it("names a folder that is only called Partial Foil from its files, including one already stored that way", () => {
    const nierLost = catalogueFromTree(partialFoilTree("nf", NIER_MAIN), "Partial Foil");
    const eggLost = catalogueFromTree(partialFoilTree("ef", eggmanNames()), "Partial Foil");
    const personaLost = catalogueFromTree(partialFoilTree("pf", personaNames()), "Partial Foil");
    const nierFile = artId(nierLost);
    expect(nierLost.name).toBe("Partial Foil");
    expect(splashFor(canonicalDeckId(nierLost.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_FALLBACK);

    const named = nameUnlockedCatalogue(nierLost, shipped);
    expect(named.name).toBe("Nier");
    expect(named.id).toBe("nier");
    expect(nierLost.name).toBe("Partial Foil");
    expect(artId(nierLost)).toBe(nierFile);
    expect(splashFor(canonicalDeckId(named.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.nier);
    expect(nameUnlockedCatalogue(eggLost, shipped).id).toBe("dr-eggman");
    expect(nameUnlockedCatalogue(personaLost, shipped)).toMatchObject({ id: "persona-5", name: "Persona 5" });
    expect(splashFor("persona-5", SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS["persona-5"]);

    const storedUltimate = catalogueFromTree(partialFoilTree("uf", NIER_MAIN), "Nier Ultimate");
    storedUltimate.id = "nier-ultimate";
    expect(splashFor(canonicalDeckId(storedUltimate.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_FALLBACK);
    const adopted = nameUnlockedCatalogue(storedUltimate, shipped);
    expect(adopted).toMatchObject({ id: "nier", name: "Nier" });
    expect(storedUltimate.name).toBe("Nier Ultimate");
    expect(artId(adopted)).toBe(artId(storedUltimate));

    const nierPack = packOf(nierLost, "stored-nier-partial");
    const eggPack = packOf(eggLost, "stored-egg-partial");
    const scoped = rescopeNamelessPacks([nierPack, eggPack], shipped);
    expect(nierPack.catalogue.name).toBe("Partial Foil");
    expect(artId(nierPack.catalogue)).toBe(nierFile);
    expect(scoped.map((pack) => pack.catalogue.name).sort()).toEqual(["Dr. Eggman", "Nier"]);
    const merged = mergeCatalogues(shipped, scoped);
    const partials = merged.flatMap((catalogue) =>
      catalogue.editions.filter((edition) => edition.printType === "partial_foil").map(() => catalogue.name),
    );
    expect(partials.sort()).toEqual(["Dr. Eggman", "Nier"]);
    expect(merged.some((catalogue) => catalogue.name === "Partial Foil")).toBe(false);
    const nierEdition = merged.find((catalogue) => catalogue.id === "nier")!.editions.find((edition) => edition.printType === "partial_foil")!;
    expect(nierEdition.name).toBe("Partial Foil · Nier");
    expect(splashFor(canonicalDeckId(merged.find((catalogue) => catalogue.id === "nier")!.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.nier);
  });

  it("imports a Nier Partial Foil XML against an already unlocked Partial Foil folder, and plays Nier's splash", () => {
    const lost = catalogueFromTree(partialFoilTree("im", NIER_MAIN), "Partial Foil");
    const stored = packOf(lost, "import-nier-partial");
    const edition = lost.editions[0]!;
    const slots = edition.cards.slice(0, 3).map((card) => {
      const art = card.faces[0]!.defaultArt!;
      return { front: { id: art.id, name: art.name, query: "card" } };
    });
    const xml = buildXml({
      slots,
      cardback: edition.backs[0]!.id,
      deck: "Nier",
      printType: "partial_foil",
      foilMode: "partial",
      pdfIds: new Set(slots.map((slot) => slot.front.id)),
    });
    expect(xml).toContain("<deck>Nier</deck>");
    expect(xml).toContain("<printType>partial_foil</printType>");
    const unnamed = mergeCatalogues(shipped, [stored]);
    expect(() => importPrintOrder(xml, unnamed)).toThrow(/Unlock the Nier Partial Foil folder/);
    expect(() => importPrintOrder(xml, unnamed)).toThrow(/isn't loaded/);

    const merged = mergeCatalogues(shipped, rescopeNamelessPacks([stored], shipped));
    const opened = importPrintOrder(xml, merged, { id: "nier-import", now: new Date("2026-12-17T00:00:00.000Z") });
    expect(opened.deck.deckName).toBe("Nier");
    expect(opened.deck.deckId).toBe("nier");
    expect(opened.deck.printType).toBe("partial_foil");
    expect(opened.deck.cards).toHaveLength(3);
    expect(opened.notice).toBeNull();
    const located = merged.find((catalogue) => catalogue.id === opened.deck.deckId)!;
    expect(splashFor(canonicalDeckId(located.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.nier);

    const home = resolveSavedDeck(
      {
        id: "saved-partial",
        name: "Partial Foil · Partial Foil",
        deckId: "partial-foil",
        deckName: "Partial Foil",
        editionId: "partial-foil",
        editionName: "Partial Foil",
        packHash: stored.packHash,
        printType: "partial_foil",
        treatment: null,
        cardbackId: edition.backs[0]!.id,
        cards: [{ cardId: edition.cards[0]!.id, locked: false, pairs: [{ art: artId(lost), qty: 1 }] }],
        updatedAt: "2026-12-01T00:00:00.000Z",
      } satisfies SavedDeck,
      [stored],
      merged,
    );
    expect(home.catalogue?.id).toBe("nier");
    expect(home.deck.deckName).toBe("Nier");
    expect(home.deck.deckId).toBe("nier");
    expect(home.deck.name).toBe("Nier · Partial Foil · Nier");
    expect(splashFor(canonicalDeckId(home.catalogue!.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.nier);

    const custom = resolveSavedDeck({ ...home.deck, id: "custom", name: "My Nier order", deckName: "Partial Foil", deckId: "partial-foil" }, [stored], merged);
    expect(custom.deck.name).toBe("My Nier order");
    expect(custom.deck.deckName).toBe("Nier");

    const storedUltimate = catalogueFromTree(partialFoilTree("sv", NIER_MAIN), "Nier Ultimate");
    storedUltimate.id = "nier-ultimate";
    const ultimatePack = packOf(storedUltimate, "saved-nier-ultimate");
    const ultimateMerged = mergeCatalogues(shipped, rescopeNamelessPacks([ultimatePack], shipped));
    const ultimateEdition = storedUltimate.editions[0]!;
    const savedUltimate: SavedDeck = {
      id: "saved-ultimate",
      name: "Nier Ultimate · Partial Foil",
      deckId: "nier-ultimate",
      deckName: "Nier Ultimate",
      editionId: "partial-foil",
      editionName: "Partial Foil",
      packHash: ultimatePack.packHash,
      printType: "partial_foil",
      treatment: null,
      cardbackId: ultimateEdition.backs[0]!.id,
      cards: [{ cardId: ultimateEdition.cards[0]!.id, locked: false, pairs: [{ art: artId(storedUltimate), qty: 1 }] }],
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const recovered = resolveSavedDeck(savedUltimate, [ultimatePack], ultimateMerged);
    expect(recovered.catalogue?.id).toBe("nier");
    expect(recovered.deck.deckId).toBe("nier");
    expect(recovered.deck.deckName).toBe("Nier");
    expect(recovered.deck.name).toBe("Nier · Partial Foil · Nier");
    expect(splashFor(canonicalDeckId(recovered.catalogue!.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.nier);
    const already = resolveSavedDeck({ ...savedUltimate, id: "already", deckId: "nier" }, [ultimatePack], ultimateMerged);
    expect(already.deck.deckId).toBe("nier");
    expect(already.deck.deckName).toBe("Nier Ultimate");
    const titled = resolveSavedDeck({ ...savedUltimate, id: "titled", name: "My foils" }, [ultimatePack], ultimateMerged);
    expect(titled.deck.name).toBe("My foils");
    expect(titled.deck.deckName).toBe("Nier");
    expect(titled.deck.deckId).toBe("nier");
  });

  it("matches a Persona 5 XML to a P5 Ultimate catalogue, and an SxF XML to Spy x Family", () => {
    const persona = catalogueFromTree(partialFoilTree("p5", personaNames()), "P5");
    const art = persona.editions[0]!.cards[0]!.faces[0]!.defaultArt!;
    const xml = buildXml({
      slots: [{ front: { id: art.id, name: art.name, query: "card" } }],
      cardback: persona.editions[0]!.backs[0]!.id,
      deck: "Persona 5",
      printType: "partial_foil",
      foilMode: "partial",
      pdfIds: new Set([art.id]),
    });
    const opened = importPrintOrder(xml, mergeCatalogues(shipped, [packOf(persona, "p5-ultimate-partial")]), { id: "p5-import", now: new Date("2026-12-17T00:00:00.000Z") });
    expect(opened.deck.deckId).toBe("p5");
    expect(opened.deck.printType).toBe("partial_foil");
    expect(splashFor(canonicalDeckId(opened.deck.deckId), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS["persona-5"]);

    const family = catalogueFromTree(partialFoilTree("sx", NIER_MAIN), "Spy x Family");
    family.editions[0]!.cards.forEach((card, index) => {
      const artFile = card.faces[0]!.defaultArt!;
      artFile.id = `spyfamily${index}a`;
      artFile.thumbId = artFile.id;
    });
    const back = family.editions[0]!.backs[0]!;
    back.id = "spyfamilyback";
    const spyArt = family.editions[0]!.cards[0]!.faces[0]!.defaultArt!;
    const spyXml = buildXml({
      slots: [{ front: { id: spyArt.id, name: spyArt.name, query: "card" } }],
      cardback: back.id,
      deck: "SxF",
      printType: "partial_foil",
      foilMode: "partial",
      pdfIds: new Set([spyArt.id]),
    });
    const spy = importPrintOrder(spyXml, [deck("sxf"), family], { id: "sxf-import", now: new Date("2026-12-17T00:00:00.000Z") });
    expect(spy.deck.deckName).toBe("Spy x Family");
    expect(splashFor(canonicalDeckId(family.id), SPLASH_ASSETS, SPLASH_FALLBACK)).toEqual(SPLASH_ASSETS.sxf);
  });
});
