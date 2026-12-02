import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { artSourceLabel } from "@/lib/art-source";
import { artIdsOf, catalogueFromTree, isLessTextFolderName } from "@/lib/group";
import { dropIdenticalArts } from "@/lib/identical";
import { artsOf, backOptions, lessTextCount, selectAllCards } from "@/lib/selection";
import type { DeckCard, DeckCatalogue, Edition, RawNode } from "@/lib/types";

const file = (id: string, name: string): RawNode => ({ id, name, folder: false });
const folder = (id: string, name: string, children: RawNode[]): RawNode => ({ id, name, folder: true, children });

/** A Standard folder shaped like X-Men's: Joshua // Phoenix, a Ring token pair that shares Joshua's 1_1_/1_2_, Less Text twins and an Alt folder. */
function tree(): RawNode {
  return folder("root000001", "Test Standard Edition", [
    folder("fulldeck001", "Full Deck", [
      folder("cardbacks01", "Card Back", [file("backfile001", "Card Back.jpg")]),
      file("joshuafront", "1_1_Joshua, Phoenix's Dominant (Marvel Girl).jpg"),
      file("phoenixback", "1_2_Phoenix, Warden of Fire (Phoenix).jpg"),
      file("solringmain", "Sol Ring (Bracelet).jpg"),
      file("arcanemain1", "Arcane Signet (Crown).jpg"),
      file("islandmain1", "Island.jpg"),
    ]),
    folder("extras00001", "Extras", [
      // Not a Less Text folder: the Ring pair numbered 1_1_ / 1_2_ must not be filed under Joshua.
      file("ringloose01", "1_1_The Ring (The Prophecy).jpg"),
      file("ringloose02", "1_2_The Ring Tempts You (The Prophecy Advances).jpg"),
      folder("altfolder01", "Alt", [
        file("arcanealt01", "Arcane Signet (Crown) 2.jpg"),
        folder("lesstext001", "Less Text Versions", [
          file("lessjoshua1", "1_1_Joshua, Phoenix's Dominant (Marvel Girl).jpg"),
          file("lessphoenix", "1_2_Phoenix, Warden of Fire (Phoenix).jpg"),
          file("lesssolring", "Sol Ring (Bracelet).jpg"),
          file("lessarcane1", "Arcane Signet (Crown).jpg"),
          folder("lesstokens1", "Tokens", [
            file("lessring001", "1_1_The Ring (The Prophecy).jpg"),
            file("lessring002", "1_2_The Ring Tempts You (The Prophecy Advances).jpg"),
            file("lessclone01", "Clone Copy 1.jpg"),
          ]),
        ]),
      ]),
      file("solringext2", "Sol Ring (Bracelet) 2.jpg"),
    ]),
  ]);
}

function standard(): Edition {
  const edition = catalogueFromTree(tree(), "Test").editions.find((item) => item.id === "standard");
  if (!edition) throw new Error("no standard edition");
  return edition;
}
const byName = (edition: Edition, name: string): DeckCard => {
  const card = edition.cards.find((item) => item.name.startsWith(name));
  if (!card) throw new Error(`no card ${name}`);
  return card;
};
const artIds = (card: DeckCard, face = 0) => artsOf(card.faces[face]!).map((art) => art.id);

describe("N_F_ pairing needs the card name to agree", () => {
  it("does not file the Ring pair under Joshua, whether it sits in Extras or in Less Text", () => {
    const edition = standard();
    const joshua = byName(edition, "Joshua, Phoenix's Dominant (Marvel Girl) // Phoenix");
    expect(joshua.role).toBe("main");
    expect(joshua.lessText).toBeUndefined();
    expect(artIds(joshua, 0)).toEqual(["joshuafront"]);
    expect(artIds(joshua, 1)).toEqual(["phoenixback"]);
    const ring = edition.cards.filter((card) => card.name.startsWith("The Ring"));
    expect(ring.map((card) => card.name).sort()).toEqual(["The Ring (The Prophecy) // The Ring Tempts You (The Prophecy Advances)", "The Ring (The Prophecy) // The Ring Tempts You (The Prophecy Advances)"]);
    expect(ring.every((card) => card.faces.length === 2)).toBe(true);
    expect(ring.flatMap((card) => card.faces.flatMap((_, index) => artIds(card, index))).sort()).toEqual(["lessring001", "lessring002", "ringloose01", "ringloose02"]);
  });

  it("still pairs one double-faced card's own front and back, and a themed twin of the same name", () => {
    const joshua = byName(standard(), "Joshua, Phoenix's Dominant (Marvel Girl) // Phoenix");
    expect(joshua.faces).toHaveLength(2);
  });
});

describe("Less Text Variants", () => {
  it("recognises the folder names", () => {
    for (const name of ["Less Text", "Less Text Versions", "less text version", "Less_Text-Versions"]) expect(isLessTextFolderName(name), name).toBe(true);
    for (const name of ["Text", "Less Text Tokens", "Alt", "Extras"]) expect(isLessTextFolderName(name), name).toBe(false);
  });

  it("puts same-name Less Text prints in their own cards, not as alternates of the main card", () => {
    const edition = standard();
    const sol = edition.cards.filter((card) => card.name.startsWith("Sol Ring"));
    const main = sol.find((card) => card.role === "main")!;
    expect(artIds(main)).not.toContain("lesssolring");
    const less = sol.find((card) => card.lessText)!;
    expect(less.role).toBe("extra");
    expect(less.defaultQty).toBe(0);
    expect(artIds(less)).toEqual(["lesssolring"]);
    expect(less.id.startsWith("less-text-")).toBe(true);
    const arcane = edition.cards.find((card) => card.role === "main" && card.name.startsWith("Arcane Signet"))!;
    expect(artIds(arcane)).toEqual(["arcanemain1", "arcanealt01"]);
  });

  it("keeps each Less Text folder's 1_1_/1_2_ pairs apart, including the Tokens folder's", () => {
    const less = standard().cards.filter((card) => card.lessText);
    expect(less.filter((card) => card.faces.length === 2).map((card) => card.id.replace(/^less-text-\d+-/, "")).sort()).toEqual(["joshua-phoenix-dominant-marvel-girl", "ring-prophecy"]);
    expect(lessTextCount({ cards: less })).toBe(less.length);
  });

  it("leaves Less Text Variants at 0 when All cards is pressed, and adds everything else", () => {
    const edition = standard();
    const picks = selectAllCards(edition, [], null);
    const qty = (id: string) => picks.find((item) => item.cardId === id)?.pairs.reduce((sum, pair) => sum + pair.qty, 0) ?? 0;
    for (const card of edition.cards) expect(qty(card.id), card.id).toBe(card.lessText ? 0 : 1);
    expect(edition.cards.filter((card) => card.lessText).length).toBeGreaterThan(0);
  });

  it("keeps a Less Text Variant the user added by hand when All cards is pressed", () => {
    const edition = standard();
    const less = edition.cards.find((card) => card.lessText && card.name.startsWith("Sol Ring"))!;
    const mine = [{ cardId: less.id, locked: false, pairs: [{ art: less.faces[0]!.defaultArt!.id, qty: 2 }] }];
    const picks = selectAllCards(edition, mine, null);
    expect(picks.find((item) => item.cardId === less.id)?.pairs[0]?.qty).toBe(2);
  });

  it("does not offer a Less Text copy of a card as an Alt Back", () => {
    const edition = standard();
    const options = backOptions(edition, "no-such-card");
    const ids = [...options.alt, ...options.token].map((item) => item.id);
    expect(ids).not.toContain("lesssolring");
    expect(ids).not.toContain("lessarcane1");
  });

  it("uses no file id that is not in the folder it was built from", () => {
    const edition = standard();
    const fromTree = new Set<string>();
    const walk = (node: RawNode) => (node.folder ? node.children?.forEach(walk) : fromTree.add(node.id));
    walk(tree());
    for (const id of artIdsOf(edition)) expect(fromTree.has(id), id).toBe(true);
  });
});

describe("art source labels", () => {
  it("tags files from an Alt folder as alternate and from any other Extras folder as extras, and none from the Full Deck", () => {
    const edition = standard();
    const arcane = edition.cards.find((card) => card.role === "main" && card.name.startsWith("Arcane Signet"))!;
    const [own, alt] = artsOf(arcane.faces[0]!);
    expect(own!.source).toBeUndefined();
    expect(alt!.source).toBe("alternate");
    const sol = edition.cards.find((card) => card.role === "main" && card.name.startsWith("Sol Ring"))!;
    expect(artsOf(sol.faces[0]!).map((art) => art.source)).toEqual([undefined, "extras"]);
  });

  it("labels tiles Color, Black and White, Alternate Art or Extras, and the deck's own file with nothing", () => {
    expect(artSourceLabel({ tone: "color" })).toBe("Color");
    expect(artSourceLabel({ tone: "bw", source: "extras" })).toBe("Black and White");
    expect(artSourceLabel({ source: "alternate" })).toBe("Alternate Art");
    expect(artSourceLabel({ source: "extras" })).toBe("Extras");
    expect(artSourceLabel({})).toBeNull();
  });
});

describe("byte-identical files", () => {
  const art = (id: string, extra: object = {}) => ({ id, name: `${id}.jpg`, thumbId: id, label: id, ...extra });
  const card = (alternates: ReturnType<typeof art>[], defaultArt = art("full")): DeckCard => ({ id: "c", name: "C", role: "main", defaultQty: 1, faces: [{ id: "c:front", name: "C", defaultArt, alternates }] });
  const catalogue = (cards: DeckCard[]) => ({ id: "d", name: "D", creator: "Beespair" as const, editions: [{ id: "standard", name: "Standard", printType: "standard" as const, cards, backs: [], notes: [], decklists: [] }] });

  it("drops the copy and keeps the Full Deck file, and leaves other arts and other cards alone", () => {
    const out = dropIdenticalArts(catalogue([card([art("music", { source: "alternate" }), art("other", { source: "alternate" })]), { ...card([art("keepme")]), id: "z" }]), [{ keep: "full", drop: ["music"] }]);
    const cards = out.editions[0]!.cards;
    expect(artIds(cards[0]!)).toEqual(["full", "other"]);
    expect(artIds(cards[1]!)).toEqual(["full", "keepme"]);
  });

  it("only drops a file from a card that also has the file it duplicates", () => {
    const out = dropIdenticalArts(catalogue([card([art("music")], art("different"))]), [{ keep: "full", drop: ["music"] }]);
    expect(artIds(out.editions[0]!.cards[0]!)).toEqual(["different", "music"]);
  });

  it("clears a tone tag that the dropped copy disagreed with", () => {
    const out = dropIdenticalArts(catalogue([card([art("bw", { tone: "bw" })], art("full", { tone: "color" }))]), [{ keep: "full", drop: ["bw"] }]);
    expect(out.editions[0]!.cards[0]!.faces[0]!.defaultArt!.tone).toBeUndefined();
  });
});

describe("N_F_ pairing inside the main deck folder", () => {
  it("leaves two cards that share 1_1_ apart instead of merging them into one double-faced card", () => {
    const root = folder("r000000001", "Test Standard Edition", [
      folder("fulldeck001", "Full Deck", [
        file("joshuafront", "1_1_Joshua, Phoenix's Dominant (Marvel Girl).jpg"),
        file("phoenixback", "1_2_Phoenix, Warden of Fire (Phoenix).jpg"),
        file("ringfront01", "1_1_The Ring (The Prophecy).jpg"),
        file("ringback001", "1_2_The Ring Tempts You (The Prophecy Advances).jpg"),
        file("islandmain1", "Island.jpg"),
      ]),
    ]);
    const edition = catalogueFromTree(root, "Test").editions.find((item) => item.id === "standard")!;
    for (const card of edition.cards) {
      const ids = card.faces.flatMap((face) => artsOf(face).map((item) => item.id));
      const joshua = ids.some((id) => id === "joshuafront" || id === "phoenixback");
      const ring = ids.some((id) => id === "ringfront01" || id === "ringback001");
      expect(joshua && ring, card.name).toBe(false);
    }
    expect(edition.cards.flatMap((card) => card.faces.flatMap((face) => artsOf(face).map((item) => item.id))).sort()).toEqual(["islandmain1", "joshuafront", "phoenixback", "ringback001", "ringfront01"]);
  });
});

describe("the shipped X-Men and KPDH catalogues", () => {
  const deck = (id: string) => JSON.parse(readFileSync(path.join(import.meta.dirname, "../../public/decks", `${id}.json`), "utf8")) as DeckCatalogue;
  const identical = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../scripts/identical-standard-files.json"), "utf8")) as { groups: { keep: string; drop: string[] }[] };

  it("lists X-Men's Less Text prints in their own section, 100 main cards each with its own art, and none as an alternate", () => {
    const edition = deck("x-men").editions[0]!;
    const less = edition.cards.filter((card) => card.lessText);
    expect(less).toHaveLength(122);
    expect(less.every((card) => card.role === "extra" && card.defaultQty === 0 && card.id.startsWith("less-text-"))).toBe(true);
    const mains = edition.cards.filter((card) => card.role === "main");
    expect(mains).toHaveLength(100);
    // Only 4 main cards have a second file, and none of those is a Less Text print.
    expect(mains.filter((card) => card.faces.some((face) => face.alternates.length > 0))).toHaveLength(4);
    const lessIds = new Set(less.flatMap((card) => card.faces.flatMap((face) => artsOf(face).map((item) => item.id))));
    for (const card of edition.cards.filter((item) => !item.lessText)) for (const face of card.faces) for (const item of artsOf(face)) expect(lessIds.has(item.id), `${card.name}: ${item.id}`).toBe(false);
    const joshua = mains.find((card) => card.id === "main-1-joshua-phoenix-dominant-marvel-girl")!;
    expect(joshua.faces.map((face) => artsOf(face).length)).toEqual([1, 1]);
    expect(selectAllCards(edition, [], null).filter((item) => less.some((card) => card.id === item.cardId) && item.pairs.some((pair) => pair.qty > 0))).toEqual([]);
  });

  it("has no byte-identical copy left in KPDH, and keeps the Full Deck file", () => {
    const ids = new Set(artIdsOf(deck("kpdh").editions[0]!));
    const dropped = identical.groups.flatMap((group) => group.drop);
    expect(dropped).toHaveLength(10);
    for (const id of dropped) expect(ids.has(id), id).toBe(false);
    for (const group of identical.groups) expect(ids.has(group.keep), group.keep).toBe(true);
  });

  it("tags every non-Full-Deck alternate with where it came from", () => {
    for (const id of ["kpdh", "vader", "x-men"]) {
      const sources = new Set<string | undefined>();
      for (const card of deck(id).editions[0]!.cards) for (const face of card.faces) for (const item of face.alternates) sources.add(item.source);
      expect([...sources].filter((value) => value !== "alternate" && value !== "extras" && value !== undefined)).toEqual([]);
    }
    const kpdh = deck("kpdh").editions[0]!.cards.flatMap((card) => card.faces.flatMap((face) => face.alternates));
    expect(kpdh.every((item) => item.source === "alternate")).toBe(true);
  });
});
