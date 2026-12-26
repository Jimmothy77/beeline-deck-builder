import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogueFromTree } from "@/lib/group";
import { attachFoilMaps, splitFoilMasks } from "@/lib/foil-maps";
import type { ArtFile, DeckCard, DeckCatalogue, Edition, RawNode } from "@/lib/types";

const nier = JSON.parse(readFileSync("public/decks/nier.json", "utf8")) as DeckCatalogue;
const file = (id: string, name: string): RawNode => ({ id, name, folder: false });
const folder = (id: string, name: string, children: RawNode[], extra: Partial<RawNode> = {}): RawNode => ({ id, name, folder: true, children, ...extra });
const art = (id: string, name: string): ArtFile => ({ id, name, thumbId: id, label: name });
const oneFace = (id: string, name: string, role: DeckCard["role"], fileName: string): DeckCard => ({
  id,
  name,
  role,
  defaultQty: role === "main" ? 1 : 0,
  faces: [{ id: `${id}:f`, name, defaultArt: art(`${id}-p`, fileName), alternates: [] }],
});
const edition = (cards: DeckCard[]): Edition => ({ id: "pf", name: "Partial Foil", printType: "partial_foil", backs: [], notes: [], cards });
const maskOf = (out: Edition, name: string, face = 0) => out.cards.find((card) => card.name === name)!.faces[face]!.defaultArt?.maskId;

describe("live Beespair mask names", () => {
  it("pairs Ultima with the swapped Zero mask, and does not swap two unrelated titles", () => {
    const [out] = attachFoilMaps(
      [edition([oneFace("ultima", "Ultima, Origin of Oblivion", "main", "Ultima, Origin of Oblivion.pdf")])],
      [{ id: "m-zero", name: "Zero, the Betrayer (Ultima, Origin of Oblivion).png", group: "main" }],
    );
    expect(maskOf(out!, "Ultima, Origin of Oblivion")).toBe("m-zero");
    const [other] = attachFoilMaps(
      [edition([oneFace("forest", "Forest (Greenpath)", "main", "Forest (Greenpath).pdf")])],
      [{ id: "m-fog", name: "Fog Canyon (Forest).png", group: "main" }],
    );
    expect(maskOf(other!, "Forest (Greenpath)")).toBeUndefined();
  });

  it("pairs NieR extras whose masks keep Extra - and drop the subtitle, when that mask is the only one", () => {
    const [out] = attachFoilMaps(
      [
        edition([
          oneFace("vesuva", "Vesuva (City Ruins)", "extra", "Vesuva (City Ruins).pdf"),
          oneFace("arch", "Arid Archway (Abandoned Factory)", "extra", "Arid Archway (Abandoned Factory).pdf"),
        ]),
      ],
      [
        { id: "m-vesuva", name: "Extra - Vesuva.png", group: "extras" },
        { id: "m-arch", name: "Extra - Arid Archway.png", group: "extras" },
      ],
    );
    expect(maskOf(out!, "Vesuva (City Ruins)")).toBe("m-vesuva");
    expect(maskOf(out!, "Arid Archway (Abandoned Factory)")).toBe("m-arch");
  });

  it("does not give Token 1 the Token 9 mask", () => {
    const [out] = attachFoilMaps(
      [edition([oneFace("t1", "Token 1", "token", "Token 1.pdf")])],
      [{ id: "m9", name: "Token 9.png", group: "main" }],
    );
    expect(maskOf(out!, "Token 1")).toBeUndefined();
  });

  it("lets both faces of one double-faced Token 1 share the Copy 1 map", () => {
    const card: DeckCard = {
      id: "token-1",
      name: "Token 1",
      role: "token",
      defaultQty: 0,
      faces: [
        { id: "token-1:front", name: "Token 1", defaultArt: art("t1f", "Token 1.pdf"), alternates: [] },
        { id: "token-1:back", name: "Token 1", defaultArt: art("t1b", "Token 1.pdf"), alternates: [] },
      ],
    };
    const extra = oneFace("copy-1", "Token - Copy 1", "extra", "Token - Copy 1.pdf");
    const [out] = attachFoilMaps([edition([card, extra])], [{ id: "m-copy", name: "Token - Copy 1.png", group: "tokens" }]);
    expect(out!.cards[0]!.faces.map((face) => face.defaultArt?.maskId)).toEqual(["m-copy", "m-copy"]);
    expect(maskOf(out!, "Token - Copy 1")).toBe("m-copy");
  });
});

describe("NieR numbered tokens take the named masks", () => {
  const masks: RawNode[] = [
    "Tokens/Construct/Token - Construct 1.png",
    "Tokens/Construct/Token - Construct 2.png",
    "Tokens/Copies/Automata/Token - Copy - Automata - 21O 2.png",
    "Tokens/Copies/Automata/Token - Copy - Automata - 6O 1.png",
    "Tokens/Copies/Reincarnation/Token - Copy - Reincarnation - 2P 1.png",
    "Tokens/Copies/Reincarnation/Token - Copy - Reincarnation - Argo 1.png",
    "Tokens/Eldrazi Spawn/Token - Eldrazi Spawn 2.png",
    "Tokens/Eldrazi Spawn/Token - Eldrazi Spawn 5.png",
    "Tokens/Spirit/Token - Spirit 11.png",
    "Tokens/Spirit/Token - Spirit 13.png",
    "Tokens/Spirit/Token - Spirit 17.png",
    "Tokens/Tezzeret Tokens/Token - Tezzeret Emblem.png",
    "Tokens/Copies/Reincarnation/Token - Copy - Reincarnation - Yurie 1.png",
    "Extras/Extra - Vesuva.png",
    "Zero, the Betrayer (Ultima, Origin of Oblivion).png",
  ].map((path, i) => {
    const parts = path.split("/");
    return { path, id: `nm${i}`, name: parts[parts.length - 1]! };
  }).reduce<RawNode[]>((nodes, item) => {
    const parts = item.path.split("/");
    let list = nodes;
    for (const part of parts.slice(0, -1)) {
      let next = list.find((node) => node.folder && node.name === part);
      if (!next) {
        next = folder(`nf-${part}`, part, []);
        list.push(next);
      }
      list = next.children!;
    }
    list.push(file(item.id, item.name));
    return nodes;
  }, []);

  const tree: RawNode = folder(
    "nier-live-root",
    "3_Nier Partial Foil Edition",
    [
      folder("nier-live-pdf", "PDF Partial Foil Map", [
        folder("nier-live-full", "Full Deck + Tokens Folder", [
          file("nier-ultima", "Ultima, Origin of Oblivion.pdf"),
          file("nier-sol", "Sol Ring.pdf"),
          file("nier-tomb", "Ancient Tomb (City Ruins).pdf"),
          folder("nier-live-front", "Front", [file("nier-t4f", "Token 4.pdf"), file("nier-t7f", "Token 7.pdf"), file("nier-t8f", "Token 8.pdf"), file("nier-t15f", "Token 15.pdf"), file("nier-t16f", "Token 16.pdf"), file("nier-t17f", "Token 17.pdf")]),
          folder("nier-live-back", "Back", [file("nier-t4b", "Token 4.pdf"), file("nier-t7b", "Token 7.pdf"), file("nier-t8b", "Token 8.pdf"), file("nier-t15b", "Token 15.pdf"), file("nier-t16b", "Token 16.pdf"), file("nier-t17b", "Token 17.pdf")]),
        ]),
        folder("nier-live-extras", "Extras", [file("nier-vesuva", "Vesuva (City Ruins).pdf"), file("nier-spirit11", "Token - Spirit 11.pdf")]),
      ]),
      folder("nier-live-map", "Partial Foil Map", masks, { masks: true }),
    ],
    { maskScan: true },
  );

  it("matches swapped titles, Extra prefixes, and Token N faces without crossing art numbers", () => {
    const catalogue = catalogueFromTree(tree, "Nier", [nier]);
    const partial = catalogue.editions.find((item) => item.printType === "partial_foil")!;
    const names = new Map(splitFoilMasks(tree).masks.map((mask) => [mask.id, mask.name]));
    const got = (cardName: string, face = 0) => names.get(partial.cards.find((card) => card.name === cardName)!.faces[face]!.defaultArt?.maskId ?? "");
    expect(got("Ultima, Origin of Oblivion")).toBe("Zero, the Betrayer (Ultima, Origin of Oblivion).png");
    expect(got("Vesuva (City Ruins)")).toBe("Extra - Vesuva.png");
    expect(got("Token 4", 0)).toBe("Token - Copy - Automata - 21O 2.png");
    expect(got("Token 4", 1)).toBe("Token - Copy - Reincarnation - Argo 1.png");
    expect(got("Token 7", 0)).toBe("Token - Eldrazi Spawn 2.png");
    expect(got("Token 8", 0)).toBe("Token - Eldrazi Spawn 5.png");
    expect(got("Token - Spirit 11")).toBe("Token - Spirit 11.png");
    expect(got("Token 15", 0)).toBe("Token - Spirit 13.png");
    expect(got("Token 16", 0)).toBe("Token - Spirit 17.png");
    expect(got("Token 17", 0)).toBe("Token - Tezzeret Emblem.png");
    expect(got("Token 17", 1)).toBe("Token - Copy - Reincarnation - Yurie 1.png");
  });
});
