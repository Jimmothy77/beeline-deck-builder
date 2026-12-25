import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { foreignDeckFiles, identifyDeck, maskCardNames } from "./deck-scope";
import { artIdsOf, catalogueFromTree, rescopeNamelessPacks } from "./group";
import { freshDraft } from "./draft";
import { selectAllCards, selectionToSlots, xmlFileName } from "./selection";
import { buildXml, splitExportByPrintType } from "./xml";
import { isNumberedMaskName } from "./names";
import type { DeckCatalogue, RawNode } from "./types";

const deck = (id: string): DeckCatalogue => JSON.parse(readFileSync(`public/decks/${id}.json`, "utf8")) as DeckCatalogue;
const shipped = [deck("nier"), deck("dr-eggman"), deck("persona-5"), deck("kpdh")];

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

/** A Partial Foil edition folder that is only called "Partial Foil", the way the Ko-fi order names it. */
function pfTree(tag: string, mains: string[], extras: string[] = [], rootName = "Partial Foil"): RawNode {
  return folder(`${tag}-root`, rootName, [
    folder(`${tag}-pdfmap`, "PDF Partial Foil Map", [
      folder(`${tag}-deck`, "Full Deck + Tokens Folder", [
        ...mains.map((name, i) => file(`${tag}-main-${i}-aaaaaaaaaa`, `${name}.pdf`)),
        file(`${tag}-cardback-aaaaaaa`, "card back.png"),
        folder(`${tag}-front`, "Front", [file(`${tag}-flip-front-aaaa`, "Flip 1.pdf")]),
        folder(`${tag}-back`, "Back", [file(`${tag}-flip-back-aaaaa`, "Flip 1.pdf")]),
      ]),
      folder(`${tag}-extras`, "Extras", extras.map((name, i) => file(`${tag}-extra-${i}-aaaaaaaa`, `${name}.pdf`))),
    ]),
  ]);
}

const EGG_MAIN = ["Blitzwing, Cruel Tormentor (E-105 Zeta)", "Starscream, Power Hungry (E-101 Beta)", "Tergrid, God of Fright (Infinite)"].map(
  (name) => name,
);
function eggmanNames(): string[] {
  const names = new Set<string>();
  for (const card of deck("dr-eggman").editions[0]!.cards) {
    if (card.role !== "main") continue;
    const art = card.faces[0]?.defaultArt?.name.replace(/^\d+_[12]_/, "").replace(/\.[a-z]+$/i, "");
    if (art) names.add(art);
    if (names.size >= 8) break;
  }
  return [...names];
}

describe("Partial Foil editions named only 'Partial Foil'", () => {
  const nier = () => catalogueFromTree(pfTree("nf", NIER_MAIN, ["Arid Archway (Abandoned Factory)", "Vesuva (City Ruins)"]), "Partial Foil", shipped);
  const eggman = () => catalogueFromTree(pfTree("ef", eggmanNames()), "Partial Foil", shipped);

  it("identifies each edition's own deck from its files", () => {
    expect(identifyDeck(nier().editions, shipped)?.id).toBe("nier");
    expect(identifyDeck(eggman().editions, shipped)?.id).toBe("dr-eggman");
  });

  it("names no deck when the files fit none (nothing is guessed)", () => {
    const odd = catalogueFromTree(pfTree("xf", ["Alpha (One)", "Beta (Two)", "Gamma (Three)"]), "Partial Foil", shipped);
    expect(identifyDeck(odd.editions, shipped)).toBeNull();
  });

  it("gives a themed extra the Standard preview of the same card, not its own PDF", () => {
    const pf = nier().editions.find((edition) => edition.printType === "partial_foil")!;
    const arid = pf.cards.find((card) => card.name.startsWith("Arid Archway"))!;
    const art = arid.faces[0]!.defaultArt!;
    expect(art.id).not.toBe(art.thumbId);
    const standard = shipped[0]!.editions[0]!.cards.find((card) => card.name === "Extra - Arid Archway")!;
    expect(art.thumbId).toBe(standard.faces[0]!.defaultArt!.id);
  });

  it("never takes a preview from another deck's pack that has the same 'Partial Foil' name", () => {
    const pack = { catalogue: nier() };
    const other = { catalogue: eggman() };
    const scoped = rescopeNamelessPacks([pack, other], shipped);
    const flip = scoped[0]!.catalogue.editions[0]!.cards.find((card) => card.name === "Flip 1")!;
    const wandering = shipped[0]!.editions[0]!.cards.find((card) => card.name.startsWith("Wandering Archaic"))!;
    expect(flip.faces[0]!.defaultArt!.thumbId).toBe(wandering.faces[0]!.defaultArt!.id);
    expect(flip.faces[1]!.defaultArt!.thumbId).toBe(wandering.faces[1]!.defaultArt!.id);
    expect(scoped[0]!.catalogue).not.toBe(pack.catalogue);
  });

  it("names the numbered mask for the card it is in each deck, and keeps every id", () => {
    const names = (catalogue: DeckCatalogue) => {
      const edition = catalogue.editions[0]!;
      const flip = edition.cards.find((card) => card.name === "Flip 1")!;
      return { edition, flip, real: maskCardNames(edition, shipped).get(flip.id) };
    };
    const n = names(nier());
    expect(n.real).toEqual(["Wandering Archaic (Fio and Levania)", "Explore the Vastlands (Explore Memories)"]);
    const e = names(eggman());
    expect(e.real?.[0]).toMatch(/^Blitzwing, Cruel Tormentor/);
    expect(e.real?.[1]).toMatch(/Zeta Mark II/);
  });

  it("exports NieR's own file ids with a name and query that are not 'Flip 1'", () => {
    const catalogue = nier();
    const edition = catalogue.editions[0]!;
    const draft = freshDraft(catalogue, edition, "t", new Date("2026-12-10T00:00:00Z"));
    const faceNames = maskCardNames(edition, shipped);
    const cardback = edition.backs[0]?.id ?? "nf-cardback-aaaaaaa";
    const slots = selectionToSlots(edition, selectAllCards(edition, draft.cards), { cardback, faceNames });
    const flip = slots.find((slot) => slot.front.id === "nf-flip-front-aaaa")!;
    expect(flip.front).toEqual({ id: "nf-flip-front-aaaa", name: "Wandering Archaic (Fio and Levania) [Flip 1 nf-flip-].pdf", query: "wandering archaic" });
    expect(flip.back?.id).toBe("nf-flip-back-aaaaa");
    expect(flip.back?.name).toBe("Explore the Vastlands (Explore Memories) [Flip 1 nf-flip-].pdf");
    expect(flip.front.name).not.toBe(flip.back?.name);
    const xml = splitExportByPrintType({ slots: slots.map((slot) => ({ ...slot, printType: "partial_foil" as const })), cardback, deck: "Partial Foil", pdfIds: new Set(artIdsOf(edition)) })[0]!;
    expect(xml).not.toContain("<name>Flip 1.pdf</name>");
    expect(xml).not.toContain("<query>flip 1</query>");
  });

  it("still tags an unresolved numbered mask with its file id, so no two decks share the name", () => {
    expect(xmlFileName({ id: "id-flip-front-0001", name: "Flip 1.pdf" }, "Flip 1")).toBe("[Flip 1 id-flip-].pdf");
    expect(xmlFileName({ id: "abcdefghijk", name: "Sol Ring.pdf" }, "Sol Ring")).toBe("Sol Ring.pdf");
    expect(isNumberedMaskName("Flip 12.pdf")).toBe(true);
    expect(isNumberedMaskName("Flip Side.pdf")).toBe(false);
    expect(isNumberedMaskName("Token 1.pdf")).toBe(true);
    expect(isNumberedMaskName("Token - Spirit 11.pdf")).toBe(false);
    expect(xmlFileName({ id: "id-token-front-0001", name: "Token 1.pdf" }, "Token 1")).toBe("[Token 1 id-token].pdf");
  });

  it("flags a file whose themed name belongs to another shipped deck, and not an ordinary extra", () => {
    const clean = nier().editions[0]!;
    expect(foreignDeckFiles(clean, shipped)).toEqual([]);
    const mixed = catalogueFromTree(pfTree("mf", [...NIER_MAIN, EGG_MAIN[0]!]), "Partial Foil", shipped).editions[0]!;
    expect(foreignDeckFiles(mixed, shipped)).toEqual(["Blitzwing, Cruel Tormentor (E-105 Zeta).pdf"]);
  });

  it("buildXml itself is unchanged for ordinary names", () => {
    const xml = buildXml({ slots: [{ front: { id: "abcdefghijk", name: "Sol Ring.pdf", query: "sol ring" } }], cardback: "abcdefghijk", deck: "X", printType: "standard" });
    expect(xml).toContain("<name>Sol Ring.pdf</name>");
  });
});

describe("v0.1.45 boundary cases for deck ownership (F2) and mixed packs (F1)", () => {
  const nierNames = () => {
    const names: string[] = [];
    for (const card of deck("nier").editions[0]!.cards) {
      if (card.role !== "main") continue;
      const art = card.faces[0]?.defaultArt?.name.replace(/^\d+_[12]_/, "").replace(/\.[a-z]+$/i, "");
      if (art && /\(/.test(art) && !names.includes(art)) names.push(art);
    }
    return names;
  };
  const pf = (tag: string, names: string[]) => catalogueFromTree(pfTree(tag, names), "Partial Foil", shipped).editions[0]!;
  const N = () => nierNames();
  const E = () => eggmanNames();
  const junk = (n: number) => Array.from({ length: n }, (_, i) => `Junk Card ${i} (Nowhere ${i})`);
  const id = (names: string[], tag: string) => identifyDeck([pf(tag, names)], shipped)?.id ?? null;

  it("the shipped name lists are themed and long enough", () => {
    expect(N().length).toBeGreaterThanOrEqual(10);
    expect(E().length).toBeGreaterThanOrEqual(6);
  });

  it("3 shared names identify the deck, 2 do not", () => {
    expect(id(N().slice(0, 3), "b1")).toBe("nier");
    expect(id(N().slice(0, 2), "b2")).toBeNull();
  });

  it("exactly half the names shared identifies the deck, less than half does not", () => {
    expect(id([...N().slice(0, 3), ...junk(3)], "b3")).toBe("nier");
    expect(id([...N().slice(0, 3), ...junk(4)], "b4")).toBeNull();
  });

  it("exactly twice the next deck's count identifies the deck, less does not, and a tie identifies nothing", () => {
    expect(id([...N().slice(0, 6), ...E().slice(0, 3)], "b5")).toBe("nier");
    expect(id([...N().slice(0, 5), ...E().slice(0, 3)], "b6")).toBeNull();
    expect(id([...N().slice(0, 3), ...E().slice(0, 3)], "b7")).toBeNull();
  });

  it("F1: a heavy mix is refused even though no deck can be identified", () => {
    for (const [nier, egg, tag] of [[6, 4, "m1"], [5, 3, "m2"], [8, 8, "m3"], [3, 3, "m4"]] as const) {
      const edition = pf(tag, [...N().slice(0, nier), ...E().slice(0, egg)]);
      expect(identifyDeck([edition], shipped), tag).toBeNull();
      expect(foreignDeckFiles(edition, shipped).length, tag).toBeGreaterThan(0);
    }
  });

  it("F1: an unidentified pack whose themed files belong to one deck only, or to none, is not refused", () => {
    expect(foreignDeckFiles(pf("m5", N().slice(0, 2)), shipped)).toEqual([]);
    expect(foreignDeckFiles(pf("m6", junk(5)), shipped)).toEqual([]);
    expect(foreignDeckFiles(pf("m7", [...N().slice(0, 3), ...junk(4)]), shipped)).toEqual([]);
  });

  it("a light mix is still refused and a clean pack is not", () => {
    expect(foreignDeckFiles(pf("m8", [...N().slice(0, 6), ...E().slice(0, 1)]), shipped)).toEqual([`${E()[0]}.pdf`]);
    expect(foreignDeckFiles(pf("m9", N().slice(0, 6)), shipped)).toEqual([]);
  });
});

describe("v0.1.45 r2: the three guards the review found untested (F3)", () => {
  const nierNames2 = () => {
    const names: string[] = [];
    for (const card of deck("nier").editions[0]!.cards) {
      if (card.role !== "main") continue;
      const art = card.faces[0]?.defaultArt?.name.replace(/^\d+_[12]_/, "").replace(/\.[a-z]+$/i, "");
      if (art && /\(/.test(art) && !names.includes(art)) names.push(art);
    }
    return names;
  };
  const pf2 = (tag: string, names: string[]) => catalogueFromTree(pfTree(tag, names), "Partial Foil", shipped).editions[0]!;

  /** A copy of a shipped deck with extra Standard card names added, to build decks that share names. */
  const withNames = (base: DeckCatalogue, id: string, names: string[]): DeckCatalogue => {
    const copy = structuredClone(base);
    copy.id = id;
    copy.name = id;
    const edition = copy.editions[0]!;
    names.forEach((name, i) => {
      edition.cards.push({
        id: `${id}-added-${i}`,
        name,
        role: "main",
        defaultQty: 1,
        faces: [{ id: `${id}-added-${i}:front`, name, defaultArt: { id: `${id}-added-art-${i}`, name: `${name}.jpg`, thumbId: `${id}-added-art-${i}`, label: name }, alternates: [] }],
      });
    });
    return copy;
  };

  it("mine.has: a themed name that is in this deck is not foreign, even when another deck lists it too", () => {
    const names = nierNames2().slice(0, 6);
    const shared = names[0]!;
    const other = withNames(deck("dr-eggman"), "eggman-plus", [shared]);
    const edition = pf2("g1", names);
    expect(identifyDeck([edition], [deck("nier"), other])?.id).toBe("nier");
    expect(foreignDeckFiles(edition, [deck("nier"), other])).toEqual([]);
  });

  it('the "(" test: a name without a theme parenthesis is never reported as another deck\'s file', () => {
    const names = nierNames2().slice(0, 6);
    const edition = pf2("g2", [...names, "Dr. Eggman"]);
    expect(identifyDeck([edition], shipped)?.id).toBe("nier");
    expect(foreignDeckFiles(edition, shipped)).toEqual([]);
  });

  it("hits.length !== 1: a Flip number that fits two different main cards of the deck names neither", () => {
    const persona = deck("persona-5");
    const edition = catalogueFromTree(pfTree("g3", ["Arcane Denial", "Arcane Signet", "Arid Mesa", "Birds of Paradise"]), "Partial Foil", [persona]).editions[0]!;
    const flip = edition.cards.find((card) => card.name === "Flip 1")!;
    // Persona has two different main cards numbered 1 (Terra and the Ring token is a token, so build a deck with two main pair-1 cards).
    const two = structuredClone(persona);
    const std = two.editions[0]!;
    const first = std.cards.find((card) => card.role === "main" && card.faces.length === 2)!;
    const twin = structuredClone(first);
    twin.id = "twin-pair-1";
    twin.name = `${first.name} twin`;
    twin.faces = twin.faces.map((face, i) => ({ ...face, name: `${face.name} twin ${i}` }));
    std.cards.push(twin);
    const names = maskCardNames(edition, [two]);
    expect(names.has(flip.id)).toBe(false);
    // With only the one card, the same Flip is named.
    expect(maskCardNames(edition, [persona]).has(flip.id)).toBe(true);
  });
});
