import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogueFromTree } from "@/lib/group";
import { maskCardNames } from "@/lib/deck-scope";
import { selectAllCards, selectionToSlots } from "@/lib/selection";
import type { DeckCatalogue, RawNode } from "@/lib/types";

const nier = JSON.parse(readFileSync("public/decks/nier.json", "utf8")) as DeckCatalogue;
const file = (id: string, name: string): RawNode => ({ id, name, folder: false });
const folder = (id: string, name: string, children: RawNode[]): RawNode => ({ id, name, folder: true, children });

/** Live NieR PDF Partial Foil Map names. Ids are fake: paid Drive ids never go in the repo. */
const FULL = [
  "Abstergo Entertainment (Amusement Park).pdf",
  "Adaptive Omnitool (No.7's Staff).pdf",
  "All Is Dust (White Chlorination Syndrome).pdf",
  "Ancient Tomb (City Ruins).pdf",
  "Arc Reactor (Machine Network).pdf",
  "Brotherhood Regalia (YoRHa Visor).pdf",
  "Buried Ruin (Forest Zone).pdf",
  "Buster Sword (Beastlord).pdf",
  "Candelabra of Tawnos (Access Point Transporter).pdf",
  "Cavern of Souls (Kaine's Shack).pdf",
  "Champion's Helm (Pod 042).pdf",
  "Chimil, the Inner Sun (The Sun and the Moon).pdf",
  "Cloud Key (Him and Her).pdf",
  "Commander's Plate (Pod 153).pdf",
  "Crystal Grotto (Seafront).pdf",
  "Darksteel Citadel (Lost Shrine).pdf",
  "Darksteel Forge (Pascal's Dream).pdf",
  "Darksteel Monolith (Weapon No. 6).pdf",
  "Demolition FIeld (Flooded City).pdf",
  "Desecrate Reality.pdf",
  "Deserted Temple (Barren Temple).pdf",
  "Echoes of Eternity (The People and the World).pdf",
  "Eldrazi Confluence (Logic Virus).pdf",
  "Eldritch Immunity (Sealed Verses).pdf",
  "Emergence Zone (Lunar Base).pdf",
  "Excalibur, Sword of Eden (Type-4O Blade).pdf",
  "Expedition Map (Map).pdf",
  "Fomori Vault (Facade).pdf",
  "Forsaken Monument (Weight of the World).pdf",
  "Fractured Powerstone (The Stone Flower).pdf",
  "Genji Glove (Demon's Cry).pdf",
  "Gerrard's Hourglass Pendant (The Lost World).pdf",
  "Glaring Fleshraker (Adam and Eve).pdf",
  "Hammer of Nazahn (Beastcurse).pdf",
  "Inventors' Fair (Forest Castle).pdf",
  "Karn, Living Legacy (Devola and Popola).pdf",
  "Kozilek's Command (Songstress Performance).pdf",
  "Liberator, Urza's Battlethopter (YoRHa Type A No.2).pdf",
  "Liquimetal Torque (Parasite).pdf",
  "Mana Vault (Grimoire Companion).pdf",
  "Manifold Key (Twins' Assistance).pdf",
  "Mishra's Workshop (Abandoned Factory).pdf",
  "Mithril Coat (YoRHa Heavy Armor).pdf",
  "Moonsilver Key (The Fisherman's Gambit).pdf",
  "Mox Opal (Machine Core).pdf",
  "Mystic Forge (Salvation).pdf",
  "Nettlecyst (Zero's Blade).pdf",
  "Nevinyrral's Disk (Black Box).pdf",
  "Null Brooch (Hamelin Deception).pdf",
  "Null Elemental Blast (Project YoRHa Final Phase).pdf",
  "Petrified Hamlet (Pascal's Village).pdf",
  "Planar Nexus (Cathedral City).pdf",
  "Rogue's Passage (Northern Plains).pdf",
  "Sanctum of Ugin (Forest of Myth).pdf",
  "Scavenger Grounds (Desert Zone).pdf",
  "Scorched Ruins (Mammoth Complex).pdf",
  "Scrap Trawler (YorRHa No.9 Type S).pdf",
  "Secluded Starforge (Resistance Camp).pdf",
  "Sensei's Divining Top (Lunar Tear).pdf",
  "Shadowspear (Spear of the Usurper).pdf",
  "Shimmer Myr (YoRHa No.10 Type H).pdf",
  "Shrine of the Forsaken Gods (Alien Mothership).pdf",
  "Silver Shroud Costume (Flight Unit Asura Mode).pdf",
  "Skittering Cicada (Hina and Yuzuki).pdf",
  "Sol Ring.pdf",
  "Strip Mine (Junk Heap).pdf",
  "Swiftfoot Boots (Flight Unit Cygnus Mode).pdf",
  "Sword of Feast and Famine (Virtuous Contract).pdf",
  "Sword of Fire and Ice (Cruel Oath).pdf",
  "Sword of Sinew and Steel (Kaine's Sword).pdf",
  "Sword of Truth and Justice (Ancient Overlord).pdf",
  "Talon Gates of Madara (Shadowlord's Castle).pdf",
  "Tezzeret, Cruel Captain (Kaine, Half-Possessed).pdf",
  "The Aetherspark (Grimoire Weiss).pdf",
  "The Endstone (Pearl Harbor Descent).pdf",
  "The Grey Havens (Eden).pdf",
  "The Mightstone and Weakstone (Grimoire Noir and Rubrum).pdf",
  "The Mycosynth Gardens (Sleeping Beauty).pdf",
  "The Ten Rings (Pods Data Exchange).pdf",
  "The Vision (YoRHa No.2 Type B).pdf",
  "Thespian's Stage (Copied City).pdf",
  "Thought Vessel (The End of YoRHa).pdf",
  "Ugin, Eye of the Storm (Emil, No.7).pdf",
  "Ugin, the Ineffable (Nier, Big Brother).pdf",
  "Ultima, Origin of Oblivion.pdf",
  "Ultron, Artificial Malevolence (Commander White).pdf",
  "Unwinding Clock (Reason to Live).pdf",
  "Urza's Cave (The Bunker).pdf",
  "Urza's Mine (Meat Box).pdf",
  "Urza's Power-Plant (Soul Box).pdf",
  "Urza's Saga (Mount Ka'ala's Server).pdf",
  "Urza's Tower (God Box).pdf",
  "Urza's Workshop (The Tower).pdf",
  "Vedalken Orrery (YoRHa Deployment).pdf",
  "Voltaic Key (Unyielding Devotion).pdf",
  "War Room (Command Center).pdf",
  "Wastes (The Cage) 1.pdf",
  "Wastes (The Cage) 2.pdf",
  "Witch's Clinic (Emil's Manor).pdf",
];

const EXTRAS = [
  "Arid Archway (Abandoned Factory).pdf",
  "Basalt Monolith (Access Point Transporter).pdf",
  "Everflowing Chalice (Grimoire Companion).pdf",
  "Liberator, Urza's Battlethopter (YoRHa Type A No.2) 8.pdf",
  "Mishra's Workshop (Abandoned Factory) 5.pdf",
  "Scrap Trawler (YoRHa No.9 Type S) 8.pdf",
  "The Vision (YoRHa No.2 Type B) 10.pdf",
  "Token - Spirit 11.pdf",
  "Ultron, Artificial Malevolence (Commander White) 2.pdf",
  "Vesuva (City Ruins).pdf",
];

function nierPartialTree(): RawNode {
  const fronts = ["Flip 1.pdf", ...Array.from({ length: 17 }, (_, i) => `Token ${i + 1}.pdf`)];
  return folder("nier-pf-root", "3_Nier Partial Foil Edition", [
    folder("nier-pdf-map", "PDF Partial Foil Map", [
      folder("nier-full-deck", "Full Deck + Tokens Folder", [
        ...FULL.map((name, i) => file(`nier-full-${String(i).padStart(3, "0")}`, name)),
        file("nier-card-back-png", "card back.png"),
        folder(
          "nier-front",
          "Front",
          fronts.map((name, i) => file(`nier-front-${String(i).padStart(3, "0")}`, name)),
        ),
        folder(
          "nier-back",
          "Back",
          fronts.map((name, i) => file(`nier-back-${String(i).padStart(3, "0")}`, name)),
        ),
      ]),
      folder(
        "nier-extras",
        "Extras",
        EXTRAS.map((name, i) => file(`nier-extra-${String(i).padStart(3, "0")}`, name)),
      ),
    ]),
  ]);
}

describe("NieR Partial Foil inventory", () => {
  const catalogue = catalogueFromTree(nierPartialTree(), "Nier", [nier]);
  const edition = catalogue.editions.find((item) => item.printType === "partial_foil")!;
  const standard = nier.editions[0]!;

  it("counts 99 named mains, Flip 1, 17 tokens and 5 extras after matching alternate arts", () => {
    expect(FULL).toHaveLength(99);
    const mains = edition.cards.filter((card) => card.role === "main");
    const tokens = edition.cards.filter((card) => card.role === "token");
    const extras = edition.cards.filter((card) => card.role === "extra");
    expect(mains).toHaveLength(100);
    expect(mains.filter((card) => card.name !== "Flip 1")).toHaveLength(99);
    expect(tokens.map((card) => card.name)).toEqual(Array.from({ length: 17 }, (_, i) => `Token ${i + 1}`));
    expect(extras.map((card) => card.name).sort()).toEqual(
      ["Arid Archway (Abandoned Factory)", "Basalt Monolith (Access Point Transporter)", "Everflowing Chalice (Grimoire Companion)", "Token - Spirit 11", "Vesuva (City Ruins)"].sort(),
    );
    expect(edition.cards).toHaveLength(122);
    expect(selectionToSlots(edition, selectAllCards(edition, [])).length).toBe(122);
  });

  it("keeps the four shared-art extras as their own cards and files numbered extras as alternates", () => {
    const extraNames = edition.cards.filter((card) => card.role === "extra").map((card) => card.name);
    expect(extraNames).toEqual(expect.arrayContaining(["Arid Archway (Abandoned Factory)", "Basalt Monolith (Access Point Transporter)", "Everflowing Chalice (Grimoire Companion)", "Vesuva (City Ruins)"]));
    const alt = (name: string) => edition.cards.find((card) => card.name === name)!.faces[0]!.alternates.map((art) => art.name);
    expect(alt("Liberator, Urza's Battlethopter (YoRHa Type A No.2)")).toEqual(["Liberator, Urza's Battlethopter (YoRHa Type A No.2) 8.pdf"]);
    expect(alt("Mishra's Workshop (Abandoned Factory)")).toEqual(["Mishra's Workshop (Abandoned Factory) 5.pdf"]);
    expect(alt("The Vision (YoRHa No.2 Type B)")).toEqual(["The Vision (YoRHa No.2 Type B) 10.pdf"]);
    expect(alt("Ultron, Artificial Malevolence (Commander White)")).toEqual(["Ultron, Artificial Malevolence (Commander White) 2.pdf"]);
    expect(alt("Scrap Trawler (YorRHa No.9 Type S)")).toEqual(["Scrap Trawler (YoRHa No.9 Type S) 8.pdf"]);
    expect(edition.cards.some((card) => card.role === "extra" && card.name.startsWith("Scrap Trawler"))).toBe(false);
  });

  it("gives Wastes 2 its own Standard preview, not Wastes 1", () => {
    const wastes = edition.cards.filter((card) => card.name === "Wastes (The Cage)");
    expect(wastes).toHaveLength(2);
    const thumbs = wastes.map((card) => card.faces[0]!.defaultArt!.thumbId);
    const standardWastes = standard.cards.filter((card) => card.role === "main" && card.name === "Wastes (The Cage)").map((card) => card.faces[0]!.defaultArt!.id);
    expect(thumbs.sort()).toEqual([...standardWastes].sort());
    expect(new Set(thumbs).size).toBe(2);
  });

  it("previews Flip 1 and Token 1–17 from the Standard edition, including Token 8 whose PDF has no Drive thumbnail", () => {
    const flip = edition.cards.find((card) => card.name === "Flip 1")!;
    const wandering = standard.cards.find((card) => card.name.startsWith("Wandering Archaic"))!;
    expect(flip.faces).toHaveLength(2);
    expect(flip.faces[0]!.defaultArt!.thumbId).toBe(wandering.faces[0]!.defaultArt!.id);
    expect(flip.faces[1]!.defaultArt!.thumbId).toBe(wandering.faces[1]!.defaultArt!.id);

    const token8 = edition.cards.find((card) => card.name === "Token 8")!;
    const spawn = standard.cards.find((card) => card.name === "Eldrazi Spawn")!;
    const griff = standard.cards.find((card) => card.name === "Griff")!;
    expect(token8.faces[0]!.defaultArt!.thumbId).toBe(spawn.faces[0]!.defaultArt!.id);
    expect(token8.faces[1]!.defaultArt!.thumbId).toBe(griff.faces[0]!.defaultArt!.id);
    expect(token8.faces[0]!.defaultArt!.thumbId).not.toBe(token8.faces[0]!.defaultArt!.id);

    for (const card of edition.cards.filter((item) => item.role === "token")) {
      for (const face of card.faces) {
        expect(face.defaultArt!.thumbId).not.toBe(face.defaultArt!.id);
      }
    }
    expect(maskCardNames(edition, [nier]).get(token8.id)).toEqual(["Eldrazi Spawn", "Griff"]);
    expect(maskCardNames(edition, [nier]).get(edition.cards.find((card) => card.name === "Token 1")!.id)).toEqual(["Construct", "2P"]);
  });

  it("keeps the Partial Foil card back and the Standard backs", () => {
    expect(edition.backs[0]!.name).toBe("card back");
    expect(edition.backs.length).toBeGreaterThan(1);
    expect(edition.backs.slice(1).every((back) => standard.backs.some((item) => item.id === back.id))).toBe(true);
  });
});
