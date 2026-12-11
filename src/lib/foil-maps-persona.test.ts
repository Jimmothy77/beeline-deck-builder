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
    // v0.1.43: the prefix rule needs a comma subtitle, but the anchored pair rule gives the back its map: its front
    // "1_1_Token - The Ring" has the mask "1_1_The Ring", whose pair has one unclaimed back mask in Tokens.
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

  it("matches suffix variants (' 1', ' 2', ' 3') and a one-letter typo: every Persona main-deck print but Forest 3 gets a map", () => {
    const edition = attach(
      PERSONA_MAIN_PRINTS.map((file) => {
        const name = file.replace(/\.png$/, "");
        return card(name, "main", [`${name}.pdf`]);
      }),
    );
    const unmatched = edition.cards.filter((item) => !item.faces[0]!.defaultArt?.maskId).map((item) => item.name);
    // Forest 3 is the one miss: the leftover pass that paired it with "Forest 2" was dropped (it cannot tell a
    // renumbered art from an art whose own map was removed).
    expect(unmatched).toEqual(["Forest 3"]);
    expect(maskOf(edition, "Assassn_s Trophy")).toBe("Assassin_s Trophy.png");
    expect(maskOf(edition, "Hall of Heliod_s Generosity 1")).toBe("Hall of Heliod_s Generosity.png");
    expect(maskOf(edition, "Steam Vents 1")).toBe("Steam Vents.png");
    expect(maskOf(edition, "Replenish 2")).toBe("Replenish 2.png");
    expect(maskOf(edition, "Zur, Eternal Schemer")).toBe("Zur, Eternal Schemer.png");
    expect(maskOf(edition, "Forest 1")).toBe("Forest 1.png");
    expect(maskOf(edition, "Forest 3")).toBeUndefined();
  });

  it("does not guess when more than one art is left over: Kraken 3 and Kraken 4 take nothing, and Kraken 1 never takes Kraken 2's map", () => {
    const edition = attach([card("Kraken", "token", ["Kraken 1.pdf"], ), card("K3", "token", ["Kraken 3.pdf"]), card("K4", "token", ["Kraken 4.pdf"])]);
    expect(maskOf(edition, "Kraken")).toBe("Token - Kraken 1.png");
    expect(maskOf(edition, "K3")).toBeUndefined();
    expect(maskOf(edition, "K4")).toBeUndefined();
  });
});

describe("foil map fallbacks: safety (v0.1.42 review)", () => {
  type Spec = { name: string; group?: FoilMask["group"]; depth?: number };
  const pool = (specs: Spec[]): FoilMask[] => specs.map((spec, i) => ({ id: `rm${i}`, name: spec.name, group: spec.group ?? "main", depth: spec.depth ?? 0 }));
  /** Runs the match with the given masks and returns, per card name and face, the mask name it got. */
  const run = (cards: DeckCard[], specs: Spec[]) => {
    const list = pool(specs);
    const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards };
    const out = attachFoilMaps([edition], list)[0]!;
    const name = (id: string | undefined) => list.find((mask) => mask.id === id)?.name;
    return out.cards.map((item) => item.faces.map((face) => name(face.defaultArt?.maskId)));
  };
  const one = (cards: DeckCard[], specs: Spec[]) => run(cards, specs).map((faces) => faces[0]);

  it("M1: one free mask wanted by two arts through the fallbacks goes to neither (Lightning Bolt and Lightning Boll, both one typo from the mask)", () => {
    const specs: Spec[] = [{ name: "Token - Lightning Bolt.png", group: "tokens" }];
    expect(one([card("Lightning Bolt", "token", ["Lightning Bolt.pdf"]), card("Lightning Boll", "token", ["Lightning Boll.pdf"])], specs)).toEqual([undefined, undefined]);
    expect(one([card("Lightning Bolt", "token", ["Lightning Bolt.pdf"])], specs)).toEqual(["Token - Lightning Bolt.png"]);
  });

  it("M1: Plains 2 and Plains 3 both take Plains 1 through the older by-card name match, which is unchanged (see report)", () => {
    expect(one([card("Plains", "main", ["Plains 2.pdf"]), card("Plains B", "main", ["Plains 3.pdf"])], [{ name: "Plains 1.png" }])).toEqual(["Plains 1.png", "Plains 1.png"]);
  });

  it("M1: Smaug and Token - Smaug: the exact-name art keeps the mask, the loose one gets nothing", () => {
    expect(
      one([card("Smaug", "token", ["Smaug.pdf"]), card("Token - Smaug", "token", ["Token - Smaug.pdf"])], [{ name: "Token - Smaug.png", group: "tokens" }]),
    ).toEqual([undefined, "Token - Smaug.png"]);
  });

  it("M1: two Flip cards of the same number do not share its masks", () => {
    const specs = [{ name: "1_1_Terra, Magical Adept.png" }, { name: "1_2_Esper Terra.png" }];
    const result = run([card("Flip 1", "main", ["Flip 1.pdf"], ["Flip 1.pdf"]), card("Flip 1 again", "main", ["Flip 1.pdf"], ["Flip 1.pdf"])], specs);
    expect(result).toEqual([[undefined, undefined], [undefined, undefined]]);
  });

  it("L3: 'Copy' is only a marker in 'Token - Copy N' or a trailing ' - Copy'; 'Copy Artifact' never takes 'Artifact'", () => {
    expect(one([card("Copy Artifact", "main", ["Copy Artifact.pdf"])], [{ name: "Artifact.png" }])).toEqual([undefined]);
    expect(one([card("Artifact", "main", ["Artifact.pdf"])], [{ name: "Copy Artifact.png" }])).toEqual([undefined]);
    expect(one([card("Token 3", "token", ["Token 3.pdf"])], [{ name: "Token - Copy 3.png", group: "tokens" }])).toEqual(["Token - Copy 3.png"]);
    expect(one([card("Treasure Demon", "token", ["Treasure Demon.pdf"])], [{ name: "Treasure Demon - Copy.png", group: "tokens" }])).toEqual(["Treasure Demon - Copy.png"]);
  });

  it("L4: the typo rule never turns a plural or a distinct similar name into a match", () => {
    expect(one([card("Angel Wings", "main", ["Angel Wings.pdf"])], [{ name: "Angel Wing.png" }])).toEqual([undefined]);
    expect(one([card("Angel Wing", "main", ["Angel Wing.pdf"])], [{ name: "Angel Wings.png" }])).toEqual([undefined]);
    expect(one([card("Treasure Hunters", "main", ["Treasure Hunters.pdf"])], [{ name: "Treasure Hunter.png" }])).toEqual([undefined]);
    expect(one([card("Lightning Bolt", "main", ["Lightning Bolt.pdf"])], [{ name: "Lightning Boll.png" }])).toEqual(["Lightning Boll.png"]);
    expect(one([card("Crystal Skull", "extra", ["Crystal Skull.pdf"])], [{ name: "Crystall Skull.png", group: "tokens" }])).toEqual(["Crystall Skull.png"]);
  });

  it("L4: a near name under 8 letters takes nothing (the length floor)", () => {
    expect(one([card("Sol Ring", "main", ["Sol Ring.pdf"])], [{ name: "Sol Rang.png" }])).toEqual([undefined]);
    expect(one([card("Opt", "main", ["Opt.pdf"])], [{ name: "Ope.png" }])).toEqual([undefined]);
  });

  it("L4: the typo rule needs the same art number", () => {
    expect(one([card("Lightning Bolt", "main", ["Lightning Bolt 2.pdf"])], [{ name: "Lightning Boll 3.png" }])).toEqual([undefined]);
    expect(one([card("Lightning Bolt", "main", ["Lightning Bolt 2.pdf"])], [{ name: "Lightning Boll 2.png" }])).toEqual(["Lightning Boll 2.png"]);
  });

  it("L4: an art with an ambiguous loose match is not settled by a typo", () => {
    // "Deflecting Swat" loosely matches both token masks "DeflectingSwat" and "Token - Deflecting Swat" (ambiguous);
    // "Deflecting Swot" is one typo away but must not be used.
    const specs: Spec[] = [{ name: "DeflectingSwat.png", group: "tokens" }, { name: "Token - Deflecting Swat.png", group: "tokens" }, { name: "Deflecting Swot.png", group: "tokens" }];
    expect(one([card("Deflecting Swat", "token", ["Deflecting Swat.pdf"])], specs)).toEqual([undefined]);
  });

  it("L2: cross-group fallbacks are only into Tokens: Smaug takes the token mask, a token never takes a main or extras mask", () => {
    expect(one([card("Smaug", "main", ["Smaug.pdf"])], [{ name: "Token - Smaug.png", group: "tokens" }])).toEqual(["Token - Smaug.png"]);
    expect(one([card("Token - Treasure", "token", ["Token - Treasure.pdf"])], [{ name: "TreasureX.png", group: "main" }])).toEqual([undefined]);
    expect(one([card("Treasure Demon", "token", ["Token - Treasure Demon.pdf"])], [{ name: "TreasureDemon.png", group: "extras" }])).toEqual([undefined]);
    expect(one([card("Treasure Demon", "token", ["Token - Treasure Demon.pdf"])], [{ name: "TreasureDemon.png", group: "tokens" }])).toEqual(["TreasureDemon.png"]);
  });

  it("L2: a cross-group pick still needs a single unclaimed candidate", () => {
    expect(one([card("Smaug", "main", ["Smaug.pdf"])], [{ name: "Token - Smaug.png", group: "tokens", depth: 0 }, { name: "Smaug - Copy.png", group: "tokens", depth: 0 }])).toEqual([undefined]);
    // Claimed by name by another art: not in the pool.
    expect(one([card("Smaug", "main", ["Smaug.pdf"]), card("Owner", "token", ["Token - Smaug.pdf"])], [{ name: "Token - Smaug.png", group: "tokens" }])).toEqual([undefined, "Token - Smaug.png"]);
  });

  it("loose face filter: a front of a numbered pair never takes the back's mask by loose key, and the reverse", () => {
    const front = card("Ring", "token", ["1_1_Ring.pdf"]);
    const back = card("Ring back", "token", ["1_2_Ring.pdf"]);
    expect(one([front], [{ name: "1_2_Token - Ring.png", group: "tokens" }])).toEqual([undefined]);
    expect(one([back], [{ name: "1_1_Token - Ring.png", group: "tokens" }])).toEqual([undefined]);
    expect(one([front], [{ name: "1_1_Token - Ring.png", group: "tokens" }])).toEqual(["1_1_Token - Ring.png"]);
  });

  it("Flip: the front takes the pair's front mask and the back its back mask, never the other face", () => {
    const result = run([card("Flip 3", "main", ["Flip 3.pdf"], ["Flip 3.pdf"])], [{ name: "3_2_Back.png" }]);
    expect(result).toEqual([[undefined, "3_2_Back.png"]]);
  });

  it("L5: the leftover rule is gone: Forest 3 does not take the unused Forest 2 map", () => {
    expect(one([card("Forest 1", "main", ["Forest 1.pdf"]), card("Forest 3", "main", ["Forest 3.pdf"])], [{ name: "Forest 1.png" }, { name: "Forest 2.png" }])).toEqual(["Forest 1.png", undefined]);
  });
});

describe("numbered-pair fallback needs the names to agree (r3)", () => {
  type Spec = { name: string; group?: FoilMask["group"]; depth?: number };
  const pool = (specs: Spec[]): FoilMask[] => specs.map((spec, i) => ({ id: `nm${i}`, name: spec.name, group: spec.group ?? "main", depth: spec.depth ?? 0 }));
  const run = (cards: DeckCard[], specs: Spec[]) => {
    const list = pool(specs);
    const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards };
    const out = attachFoilMaps([edition], list)[0]!;
    return out.cards.map((item) => item.faces.map((face) => [face.defaultArt, ...face.alternates].map((a) => list.find((mask) => mask.id === a?.maskId)?.name)));
  };

  it("'1_1_Kraken' does not take the '1_1_Terra' mask", () => {
    expect(run([card("Kraken", "main", ["1_1_Kraken.pdf"], ["1_2_Kraken back.pdf"])], [{ name: "1_1_Terra, Magical Adept.png" }])).toEqual([[[undefined], [undefined]]]);
  });

  it("'2_2_Token - Goblin' does not take the '2_2_Angel' mask", () => {
    expect(run([card("Goblin", "token", ["2_1_Token - Goblin.pdf"], ["2_2_Token - Goblin.pdf"])], [{ name: "2_2_Angel.png", group: "tokens" }])).toEqual([[[undefined], [undefined]]]);
  });

  it("Silksong: 'Cecil ... 3' does not take the 'Cecil ... 2' mask when the face has another art (so the older by-card match is off and only the numbered-pair fallback could pair them)", () => {
    const card3: DeckCard = {
      id: "c-cecil",
      name: "Cecil",
      role: "main",
      defaultQty: 1,
      faces: [
        { id: "f1", name: "Cecil", defaultArt: art("1_1_Cecil, Dark Knight (Lost Lace) 3.pdf", "cecil-a"), alternates: [art("1_1_Other Card.pdf", "cecil-b")] },
        { id: "f2", name: "Cecil back", defaultArt: art("1_2_Cecil, Redeemed Paladin (Lace) 3.pdf", "cecil-c"), alternates: [] },
      ],
    };
    expect(run([card3], [{ name: "1_1_Cecil, Dark Knight (Lost Lace) 2.png" }])).toEqual([[[undefined, undefined], [undefined]]]);
  });

  it("v0.1.43: an un-anchored prefix still fails: without the front mask '1_1_The Ring', '1_2_Token - The Ring Tempts You' takes nothing", () => {
    expect(run([card("Ring", "token", ["1_1_Token - The Ring.pdf"], ["1_2_Token - The Ring Tempts You.pdf"])], [{ name: "1_2_Token - The Ring.png", group: "tokens" }])).toEqual([[[undefined], [undefined]]]);
  });

  it("a prefix that is not on a word boundary does not pair: 'Smaug' does not take 'Smauggish'", () => {
    expect(run([card("S", "token", ["1_1_Smaug.pdf"], ["1_2_Smaug.pdf"])], [{ name: "1_2_Smauggish.png", group: "tokens" }])).toEqual([[[undefined], [undefined]]]);
  });

  it("untitled Flip prints still pair by number and face", () => {
    expect(run([card("Flip 1", "main", ["Flip 1.pdf"], ["Flip 1.pdf"])], [{ name: "1_1_Terra, Magical Adept.png" }, { name: "1_2_Esper Terra.png" }])).toEqual([[["1_1_Terra, Magical Adept.png"], ["1_2_Esper Terra.png"]]]);
  });
});

describe("v0.1.43: Persona Copy tokens and the comma-subtitle prefix", () => {
  type Spec = { name: string; group?: FoilMask["group"]; depth?: number };
  const pool = (specs: Spec[]): FoilMask[] => specs.map((spec, i) => ({ id: `vm${i}`, name: spec.name, group: spec.group ?? "main", depth: spec.depth ?? 0 }));
  const run = (cards: DeckCard[], specs: Spec[]) => {
    const list = pool(specs);
    const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards };
    const out = attachFoilMaps([edition], list)[0]!;
    return out.cards.map((item) => [item.name, item.faces.map((face) => [face.defaultArt, ...face.alternates].map((a) => list.find((mask) => mask.id === a?.maskId)?.name))] as const);
  };
  const flat = (cards: DeckCard[], specs: Spec[]) => run(cards, specs).map(([name, faces]) => [name, faces.flat()] as const);
  const copyMaps = (from = 1, to = 10): Spec[] => Array.from({ length: to - from + 1 }, (_, i) => ({ name: `Token - Copy ${from + i}.png`, group: "tokens" as const }));

  it("Persona: the Tokens 'Token 1' gets the 'Token - Copy 1' map even though the Extras print 'Token - Copy 1' took it by exact name", () => {
    expect(
      flat([card("Token 1", "token", ["Token 1.pdf"]), card("Token - Copy 1", "extra", ["Token - Copy 1.pdf"])], [{ name: "Token - Copy 1.png", group: "tokens" }]),
    ).toEqual([
      ["Token 1", ["Token - Copy 1.png"]],
      ["Token - Copy 1", ["Token - Copy 1.png"]],
    ]);
  });

  it("Persona: Tokens 1-10 all get their Copy map while the Extras 'Token - Copy N' prints keep theirs; 11-16 have no map", () => {
    const tokens = Array.from({ length: 16 }, (_, i) => card(`Token ${i + 1}`, "token", [`Token ${i + 1}.pdf`]));
    const extras = Array.from({ length: 10 }, (_, i) => card(`Token - Copy ${i + 1}`, "extra", [`Token - Copy ${i + 1}.pdf`]));
    const result = flat([...tokens, ...extras], copyMaps());
    const got = Object.fromEntries(result.map(([name, masks]) => [name, masks[0]]));
    for (let n = 1; n <= 10; n += 1) {
      expect(got[`Token ${n}`], `Token ${n}`).toBe(`Token - Copy ${n}.png`);
      expect(got[`Token - Copy ${n}`], `Extras ${n}`).toBe(`Token - Copy ${n}.png`);
    }
    for (let n = 11; n <= 16; n += 1) expect(got[`Token ${n}`], `Token ${n}`).toBeUndefined();
  });

  it("v0.1.44: two token cards both named 'Token 3' do not both take the one shared Copy map", () => {
    const cards = [card("Token 3", "token", ["Token 3.pdf"]), card("Token 3", "token", ["Token 3.pdf"]), card("Token - Copy 3", "extra", ["Token - Copy 3.pdf"])];
    const got = flat(cards, [{ name: "Token - Copy 3.png", group: "tokens" }]);
    expect(got[0]![1]).toEqual([undefined]);
    expect(got[1]![1]).toEqual([undefined]);
    expect(got[2]).toEqual(["Token - Copy 3", ["Token - Copy 3.png"]]);
  });

  it("without an Extras print the earlier loose fallback still gives Token 3 its map", () => {
    expect(flat([card("Token 3", "token", ["Token 3.pdf"])], copyMaps())).toEqual([["Token 3", ["Token - Copy 3.png"]]]);
  });

  it("sharing is only for a token card named 'Token N': a main-deck or extras card 'Token 1' does not share, and 'Token 1' does not take 'Token - Copy 2'", () => {
    expect(flat([card("Token 1", "extra", ["Token 1.pdf"]), card("Token - Copy 1", "extra", ["Token - Copy 1.pdf"])], [{ name: "Token - Copy 1.png", group: "tokens" }])[0]).toEqual(["Token 1", [undefined]]);
    expect(flat([card("Token 1", "token", ["Token 1.pdf"]), card("Token - Copy 2", "extra", ["Token - Copy 2.pdf"])], [{ name: "Token - Copy 2.png", group: "tokens" }])[0]).toEqual(["Token 1", [undefined]]);
    // The mask sits in Extras, so the Tokens-only cross-group limit does not stop it: only the token-card rule does.
    expect(flat([card("Token 1", "extra", ["Token 1.pdf"]), card("Token - Copy 1", "extra", ["Token - Copy 1.pdf"])], [{ name: "Token - Copy 1.png", group: "extras" }])[0]).toEqual(["Token 1", [undefined]]);
  });

  it("sharing never guesses between two claimed Copy maps", () => {
    expect(
      flat(
        [card("Token 1", "token", ["Token 1.pdf"]), card("Token - Copy 1", "extra", ["Token - Copy 1.pdf"]), card("Copies", "token", ["Token Copy 1.pdf"])],
        [{ name: "Token - Copy 1.png", group: "tokens" }, { name: "Token Copy 1.png", group: "tokens" }],
      )[0],
    ).toEqual(["Token 1", [undefined]]);
  });

  it("comma subtitle: 'Sol, the Ring-bearer' style prefix pairs, plain word prefixes do not (Sol / Sol Ring, Goblin / Goblin Guide, Angel / Angel of Mercy)", () => {
    const pair = (artName: string, maskName: string) =>
      flat([card("P", "main", [`1_1_${artName}.pdf`], [`1_2_${artName} back.pdf`])], [{ name: `1_1_${maskName}.png` }])[0]![1][0];
    expect(pair("Sol", "Sol Ring")).toBeUndefined();
    expect(pair("Goblin", "Goblin Guide")).toBeUndefined();
    expect(pair("Angel", "Angel of Mercy")).toBeUndefined();
    expect(pair("Jace, the Mind Sculptor", "Jace")).toBe("1_1_Jace.png");
  });
});

describe("v0.1.43: anchored pair rule for titled numbered prints", () => {
  type Spec = { name: string; group?: FoilMask["group"]; depth?: number };
  const pool = (specs: Spec[]): FoilMask[] => specs.map((spec, i) => ({ id: `am${i}`, name: spec.name, group: spec.group ?? "main", depth: spec.depth ?? 0 }));
  const run = (cards: DeckCard[], specs: Spec[]) => {
    const list = pool(specs);
    const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards };
    const out = attachFoilMaps([edition], list)[0]!;
    return out.cards.map((item) => item.faces.map((face) => [face.defaultArt, ...face.alternates].map((a) => list.find((mask) => mask.id === a?.maskId)?.name)));
  };
  const ring = (role: DeckCard["role"] = "token") => card("Ring", role, ["1_1_Token - The Ring.pdf"], ["1_2_Token - The Ring Tempts You.pdf"]);
  const ringMasks: Spec[] = [{ name: "1_1_The Ring.png", group: "tokens" }, { name: "1_2_Token - The Ring.png", group: "tokens" }];

  it("Persona: the front '1_1_Token - The Ring' has the mask '1_1_The Ring', so the back '1_2_Token - The Ring Tempts You' takes '1_2_Token - The Ring'", () => {
    expect(run([ring()], ringMasks)).toEqual([[["1_1_The Ring.png"], ["1_2_Token - The Ring.png"]]]);
  });

  it("Persona with Flip 1: the Flip keeps its Terra masks and the Ring back still gets its map", () => {
    expect(run([ring(), card("Flip 1", "main", ["Flip 1.pdf"], ["Flip 1.pdf"])], [...ringMasks, { name: "1_1_Terra, Magical Adept.png" }, { name: "1_2_Esper Terra.png" }])).toEqual([
      [["1_1_The Ring.png"], ["1_2_Token - The Ring.png"]],
      [["1_1_Terra, Magical Adept.png"], ["1_2_Esper Terra.png"]],
    ]);
  });

  it("an un-anchored prefix still fails: the front has no mask, so the back takes nothing", () => {
    expect(run([ring()], [{ name: "1_2_Token - The Ring.png", group: "tokens" }])).toEqual([[[undefined], [undefined]]]);
  });

  it("two unclaimed opposite-face masks in the anchor's group: nothing is guessed", () => {
    expect(run([ring()], [...ringMasks, { name: "1_2_Other Thing.png", group: "tokens" }])).toEqual([[["1_1_The Ring.png"], [undefined]]]);
  });

  it("an opposite-face mask in another group does not make the pair ambiguous", () => {
    expect(run([ring()], [...ringMasks, { name: "1_2_Other Thing.png", group: "main" }])).toEqual([[["1_1_The Ring.png"], ["1_2_Token - The Ring.png"]]]);
  });

  it("the opposite-face mask is already taken by name by another print: the back does not share it", () => {
    expect(run([ring(), card("Other", "token", ["1_2_Token - The Ring.pdf"])], ringMasks)).toEqual([
      [["1_1_The Ring.png"], [undefined]],
      [["1_2_Token - The Ring.png"]],
    ]);
  });

  it("Sol / Sol Ring, Goblin / Goblin Guide, Kraken / Terra: the other face anchors nothing, so no match", () => {
    const two = (name: string, back: string) => card(name, "main", [`1_1_${name}.pdf`], [`1_2_${back}.pdf`]);
    expect(run([two("Sol", "Sol back")], [{ name: "1_1_Sol Ring.png" }])).toEqual([[[undefined], [undefined]]]);
    expect(run([two("Goblin", "Goblin back")], [{ name: "1_1_Goblin Guide.png" }])).toEqual([[[undefined], [undefined]]]);
    expect(run([two("Kraken", "Kraken back")], [{ name: "1_1_Terra, Magical Adept.png" }, { name: "1_2_Esper Terra.png" }])).toEqual([[[undefined], [undefined]]]);
  });

  it("a different pair number does not anchor: front mask 2_1_ and back print 1_2_", () => {
    expect(run([card("Ring", "token", ["2_1_Token - The Ring.pdf"], ["1_2_Token - The Ring Tempts You.pdf"])], [{ name: "2_1_The Ring.png", group: "tokens" }, { name: "1_2_Token - The Ring.png", group: "tokens" }])).toEqual([[["2_1_The Ring.png"], [undefined]]]);
  });
});

describe("v0.1.43: anchored pair rule keeps art numbers", () => {
  type Spec = { name: string; group?: FoilMask["group"]; depth?: number };
  const pool = (specs: Spec[]): FoilMask[] => specs.map((spec, i) => ({ id: `km${i}`, name: spec.name, group: spec.group ?? "main", depth: spec.depth ?? 0 }));
  it("Silksong: the front art 'Cecil ... 3' does not take the 'Cecil ... 1' mask through its back face's anchor", () => {
    const cecil: DeckCard = {
      id: "c-cecil",
      name: "Cecil",
      role: "main",
      defaultQty: 1,
      faces: [
        { id: "f1", name: "Cecil", defaultArt: art("1_1_Cecil, Dark Knight (Lost Lace).pdf", "k-a"), alternates: [art("1_1_Cecil, Dark Knight (Lost Lace) 2.pdf", "k-b"), art("1_1_Cecil, Dark Knight (Lost Lace) 3.pdf", "k-c")] },
        { id: "f2", name: "Cecil back", defaultArt: art("1_2_Cecil, Redeemed Paladin (Lace).pdf", "k-d"), alternates: [art("1_2_Cecil, Redeemed Paladin (Lace) 2.pdf", "k-e")] },
      ],
    };
    const list = pool([{ name: "1_1_Cecil, Dark Knight (Lost Lace).png" }, { name: "1_1_Cecil, Dark Knight (Lost Lace) 1.png" }, { name: "1_1_Cecil, Dark Knight (Lost Lace) 2.png" }, { name: "1_2_Cecil, Redeemed Paladin (Lace).png" }, { name: "1_2_Cecil, Redeemed Paladin (Lace) 2.png" }]);
    const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards: [cecil] };
    const out = attachFoilMaps([edition], list)[0]!;
    const names = out.cards[0]!.faces.map((f) => [f.defaultArt, ...f.alternates].map((a) => list.find((m) => m.id === a?.maskId)?.name));
    expect(names).toEqual([["1_1_Cecil, Dark Knight (Lost Lace).png", "1_1_Cecil, Dark Knight (Lost Lace) 2.png", undefined], ["1_2_Cecil, Redeemed Paladin (Lace).png", "1_2_Cecil, Redeemed Paladin (Lace) 2.png"]]);
  });
});

describe("v0.1.45: a numbered back and an unnumbered mask (F3)", () => {
  type Spec = { name: string; group?: FoilMask["group"]; depth?: number };
  const pool = (specs: Spec[]): FoilMask[] => specs.map((spec, i) => ({ id: `f3-${i}`, name: spec.name, group: spec.group ?? "main", depth: spec.depth ?? 0 }));
  const run = (cards: DeckCard[], specs: Spec[]) => {
    const list = pool(specs);
    const edition: Edition = { id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards };
    const out = attachFoilMaps([edition], list)[0]!;
    return out.cards.map((item) => item.faces.map((face) => [face.defaultArt, ...face.alternates].map((a) => list.find((mask) => mask.id === a?.maskId)?.name)));
  };
  const ring = () => card("Ring", "token", ["1_1_Token - The Ring.pdf"], ["1_2_Token - The Ring Tempts You 3.pdf"]);

  it("a back numbered 3 takes the unnumbered opposite mask of its anchored pair", () => {
    expect(run([ring()], [{ name: "1_1_The Ring.png", group: "tokens" }, { name: "1_2_Token - The Ring.png", group: "tokens" }])).toEqual([[["1_1_The Ring.png"], ["1_2_Token - The Ring.png"]]]);
  });

  it("a mask numbered differently is still refused", () => {
    expect(run([ring()], [{ name: "1_1_The Ring.png", group: "tokens" }, { name: "1_2_Token - The Ring 2.png", group: "tokens" }])).toEqual([[["1_1_The Ring.png"], [undefined]]]);
  });

  it("without the anchor nothing is guessed", () => {
    expect(run([ring()], [{ name: "1_2_Token - The Ring.png", group: "tokens" }])).toEqual([[[undefined], [undefined]]]);
  });
});
