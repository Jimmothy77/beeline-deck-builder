import { describe, expect, it } from "vitest";
import { PERSONA_MAIN_PRINTS, PERSONA_MAPS } from "@/lib/fixtures/persona-names";
import { attachFoilMaps, splitFoilMasks, type FoilMask } from "@/lib/foil-maps";
import type { ArtFile, DeckCard, Edition, RawNode } from "@/lib/types";

/** The map folder as the crawl returns it: one node per path segment, every file given a short fake id. */
function maskTree(paths: string[]): RawNode {
  const root: RawNode = { id: "pmask-root", name: "Partial Foil Map", folder: true, masks: true, children: [] };
  paths.forEach((path, i) => {
    const parts = path.split("/");
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.children!.find((child) => child.folder && child.name === part);
      if (!next) {
        next = { id: `pfold-${node.children!.length}-${part}`, name: part, folder: true, children: [] };
        node.children!.push(next);
      }
      node = next;
    }
    node.children!.push({ id: `pm${i}`, name: parts[parts.length - 1]!, folder: false });
  });
  return { id: "proot", name: "3_P5 Partial Foil Edition", folder: true, maskScan: true, children: [root] };
}

const masks: FoilMask[] = splitFoilMasks(maskTree(PERSONA_MAPS)).masks;
const maskName = (id: string | undefined) => masks.find((mask) => mask.id === id)?.name;

const art = (name: string, id = name): ArtFile => ({ id: `pdf-${id}`, name, thumbId: `pdf-${id}`, label: "" });
function card(name: string, role: DeckCard["role"], ...faces: string[][]): DeckCard {
  return {
    id: `c-${name}`,
    name,
    role,
    defaultQty: role === "main" ? 1 : 0,
    faces: faces.map((names, index) => ({
      id: `f-${name}-${index}`,
      name: index === 1 && faces.length === 1 ? name : name,
      defaultArt: art(names[0]!, `${name}-${index}-0`),
      alternates: names.slice(1).map((alt, n) => art(alt, `${name}-${index}-${n + 1}`)),
    })),
  };
}
function attach(cards: DeckCard[]): Edition {
  const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards };
  return attachFoilMaps([edition], masks)[0]!;
}
const maskOf = (edition: Edition, cardName: string, face = 0) => maskName(edition.cards.find((item) => item.name === cardName)!.faces[face]!.defaultArt?.maskId);

describe("Persona 5 (Mochisona) foil maps", () => {
  it("reads the token masks from Tokens/, with their folder depth", () => {
    expect(masks.find((mask) => mask.name === "Token - Smaug.png")).toMatchObject({ group: "tokens", depth: 1 });
    expect(masks.find((mask) => mask.name === "Token - Copy 1.png" && mask.depth === 3)).toBeTruthy();
    expect(masks.find((mask) => mask.name === "Sol Ring.png")).toMatchObject({ group: "main", depth: 0 });
  });

  it("pairs Flip 1 and Flip 2 (numbered prints, no card title) with the 1_1_/1_2_ and 2_1_/2_2_ masks, face by face", () => {
    const edition = attach([
      card("Flip 1", "main", ["Flip 1.pdf"], ["Flip 1.pdf"]),
      card("Flip 2", "main", ["Flip 2.pdf"], ["Flip 2.pdf"]),
    ]);
    expect([maskOf(edition, "Flip 1", 0), maskOf(edition, "Flip 1", 1)]).toEqual(["1_1_Terra, Magical Adept.png", "1_2_Esper Terra.png"]);
    expect([maskOf(edition, "Flip 2", 0), maskOf(edition, "Flip 2", 1)]).toEqual(["2_1_The Kami War.png", "2_2_O-Kagachi Made Manifest.png"]);
    expect(edition.foilMaps).toEqual({ found: 4, total: 4 });
  });

  it("does not hand a token pair's mask to a Flip card, or a Flip's mask to the token pair", () => {
    const edition = attach([
      card("Flip 1", "main", ["Flip 1.pdf"], ["Flip 1.pdf"]),
      card("Token - The Ring // Token - The Ring Tempts You", "token", ["1_1_Token - The Ring.pdf"], ["1_2_Token - The Ring Tempts You.pdf"]),
    ]);
    expect(maskOf(edition, "Flip 1", 0)).toBe("1_1_Terra, Magical Adept.png");
    expect(maskOf(edition, "Token - The Ring // Token - The Ring Tempts You", 0)).toBe("1_1_The Ring.png");
    expect(maskOf(edition, "Token - The Ring // Token - The Ring Tempts You", 1)).toBe("1_2_Token - The Ring.png");
  });

  it("never pairs a Flip with a mask that another print file already took by name", () => {
    const edition = attach([
      card("Terra // Esper Terra", "main", ["1_1_Terra, Magical Adept.pdf"], ["1_2_Esper Terra.pdf"]),
      card("Flip 1", "main", ["Flip 1.pdf"], ["Flip 1.pdf"]),
    ]);
    expect(maskOf(edition, "Terra // Esper Terra", 0)).toBe("1_1_Terra, Magical Adept.png");
    expect(maskOf(edition, "Flip 1", 0)).toBeUndefined();
  });

  it("pairs numbered tokens with the 'Token - Copy N' masks, taking the shallower folder, and the Full Art one never by guess", () => {
    const edition = attach([card("Token 3", "token", ["Token 3.pdf"]), card("Token 10", "token", ["Token 10.pdf"])]);
    const three = edition.cards[0]!.faces[0]!.defaultArt!.maskId;
    expect(maskName(three)).toBe("Token - Copy 3.png");
    expect(masks.find((mask) => mask.id === three)?.depth).toBe(2);
    expect(maskOf(edition, "Token 10")).toBe("Token - Copy 10.png");
  });

  it("pairs token prints written with or without the 'Token - ' prefix (Smaug, Kraken 1, Kraken 2)", () => {
    const edition = attach([card("Smaug", "token", ["Smaug.pdf"]), card("Kraken", "token", ["Kraken 1.pdf", "Kraken 2.pdf"])]);
    expect(maskOf(edition, "Smaug")).toBe("Token - Smaug.png");
    expect(maskOf(attach([card("Token - Smaug", "token", ["Token - Smaug.pdf"])]), "Token - Smaug")).toBe("Token - Smaug.png");
    const kraken = edition.cards.find((item) => item.name === "Kraken")!.faces[0]!;
    expect([kraken.defaultArt, ...kraken.alternates].map((item) => maskName(item!.maskId))).toEqual(["Token - Kraken 1.png", "Token - Kraken 2.png"]);
  });

  it("matches the Knights, Treasures and 'Token - Copy N' extras by name", () => {
    const edition = attach([
      card("Bugs", "extra", ["Bugs.pdf"]),
      card("Inugami", "extra", ["Inugami.pdf"]),
      card("Token - Copy 6", "extra", ["Token - Copy 6.pdf"]),
      card("Orichalcum", "extra", ["Orichalcum.pdf"]),
      card("Crystal Skull", "extra", ["Crystal Skull.pdf"]),
    ]);
    expect(maskOf(edition, "Bugs")).toBe("Bugs.png");
    expect(maskOf(edition, "Inugami")).toBe("Inugami.png");
    expect(maskOf(edition, "Token - Copy 6")).toBe("Token - Copy 6.png");
    expect(maskOf(edition, "Orichalcum")).toBe("Orichalcum.png");
    // "Crystal Skull" against the map's "Crystall Skull": one typo apart.
    expect(maskOf(edition, "Crystal Skull")).toBe("Crystall Skull.png");
  });

  it("matches suffix variants (' 1', ' 2', ' 3') and a one-letter typo: every Persona main-deck print gets a map", () => {
    const edition = attach(
      PERSONA_MAIN_PRINTS.map((file) => {
        const name = file.replace(/\.png$/, "");
        return card(name, "main", [`${name}.pdf`]);
      }),
    );
    const unmatched = edition.cards.filter((item) => !item.faces[0]!.defaultArt?.maskId).map((item) => item.name);
    expect(unmatched).toEqual([]);
    expect(maskOf(edition, "Assassn_s Trophy")).toBe("Assassin_s Trophy.png");
    expect(maskOf(edition, "Hall of Heliod_s Generosity 1")).toBe("Hall of Heliod_s Generosity.png");
    expect(maskOf(edition, "Steam Vents 1")).toBe("Steam Vents.png");
    expect(maskOf(edition, "Replenish 2")).toBe("Replenish 2.png");
    expect(maskOf(edition, "Zur, Eternal Schemer")).toBe("Zur, Eternal Schemer.png");
    // Forest 1 has its map by name; the lone unused Forest map ("Forest 2") goes to the lone unmatched "Forest 3".
    expect(maskOf(edition, "Forest 1")).toBe("Forest 1.png");
    expect(maskOf(edition, "Forest 3")).toBe("Forest 2.png");
  });

  it("does not guess when more than one art is left over: Kraken 3 and Kraken 4 take nothing, and Kraken 1 never takes Kraken 2's map", () => {
    const edition = attach([card("Kraken", "token", ["Kraken 1.pdf"], ), card("K3", "token", ["Kraken 3.pdf"]), card("K4", "token", ["Kraken 4.pdf"])]);
    expect(maskOf(edition, "Kraken")).toBe("Token - Kraken 1.png");
    expect(maskOf(edition, "K3")).toBeUndefined();
    expect(maskOf(edition, "K4")).toBeUndefined();
  });
});
