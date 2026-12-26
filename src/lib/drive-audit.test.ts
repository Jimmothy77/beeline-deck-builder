import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogueFromTree, rescopeNamelessPacks } from "@/lib/group";
import type { DeckCatalogue, RawNode } from "@/lib/types";

const deck = (id: string) => JSON.parse(readFileSync(`public/decks/${id}.json`, "utf8")) as DeckCatalogue;
const file = (id: string, name: string): RawNode => ({ id, name, folder: false });
const folder = (id: string, name: string, children: RawNode[]): RawNode => ({ id, name, folder: true, children });

const counts = (catalogue: DeckCatalogue) => {
  const edition = catalogue.editions[0]!;
  return {
    cards: edition.cards.length,
    main: edition.cards.filter((card) => card.role === "main").length,
    token: edition.cards.filter((card) => card.role === "token").length,
    extra: edition.cards.filter((card) => card.role === "extra").length,
  };
};

describe("shipped Standard catalogues match the live Drive grouping", () => {
  it("groups TMNT into 115 cards, with the six (1) mains holding their extra arts", () => {
    const tmnt = deck("tmnt");
    expect(counts(tmnt)).toEqual({ cards: 115, main: 100, token: 10, extra: 5 });
    for (const name of [
      "Callidus Assassin (Alopex, Snowswept Shadow)",
      "Ingenious Infiltrator (Donatello, Who Does Machines)",
      "Satoru Umezawa (Leonardo, One Who Leads)",
      "Silent-Blade Oni (Raphael, Cool but Rude)",
      "Thousand-Faced Shadow (Michelangelo, Party Dude)",
      "Wrexial, the Risen Deep (Leatherhead, Torment Unchained)",
    ]) {
      const card = tmnt.editions[0]!.cards.find((item) => item.role === "main" && item.name === name);
      expect(card, name).toBeTruthy();
      expect(card!.faces[0]!.defaultArt?.name).toBe(`${name}(1).png`);
      expect(card!.faces[0]!.alternates.map((art) => art.name)).toEqual([`${name}.png`]);
      expect(tmnt.editions[0]!.cards.some((item) => item.role === "extra" && item.name === name)).toBe(false);
    }
  });

  it("pairs KPDH's two modal double-faced cards, 138 cards in all", () => {
    const kpdh = deck("kpdh");
    expect(counts(kpdh)).toEqual({ cards: 138, main: 84, token: 0, extra: 54 });
    const silundi = kpdh.editions[0]!.cards.find((card) => card.name.startsWith("Silundi Vision"))!;
    const sink = kpdh.editions[0]!.cards.find((card) => card.name.startsWith("Sink Into Stupor"))!;
    expect(silundi.faces.map((face) => face.defaultArt?.name)).toEqual([
      "2_1_Silundi Vision (Demonic Vision).jpg",
      "2_2_Silundi Isle (Weakened Seonandang Tree).jpg",
    ]);
    expect(sink.faces.map((face) => face.defaultArt?.name)).toEqual(["1_1_Sink Into Stupor.jpg", "1_2_Soporific Springs (Serene Rooftops).jpg"]);
    expect(kpdh.editions[0]!.cards.some((card) => card.name === "Silundi Isle (Weakened Seonandang Tree)")).toBe(false);
    expect(kpdh.editions[0]!.cards.some((card) => card.name === "Soporific Springs (Serene Rooftops)")).toBe(false);
  });

  it("ships all 140 Dr. Eggman Standard cards, including the seven Extra files", () => {
    const eggman = deck("dr-eggman");
    expect(counts(eggman)).toEqual({ cards: 140, main: 100, token: 17, extra: 23 });
    const extras = eggman.editions[0]!.cards.filter((card) => card.role === "extra").map((card) => card.name);
    expect(extras).toEqual(
      expect.arrayContaining([
        "Extra - Buried Ruin",
        "Extra - Ensnared by the Mara",
        "Extra - Liliana's Caress",
        "Extra - Planet Killer",
        "Extra - Raiders' Wake",
        "Extra - Scrapyard Recombiner",
        "Extra - Xander's Lounge",
      ]),
    );
  });
});

describe("Partial Foil previews that Drive cannot thumbnail from the PDF", () => {
  it("gives Vader Token 3 the Standard Shapeshifter 1 preview, and refreshes a stored unlock on load", () => {
    const vader = deck("vader");
    const shapeshifter = vader.editions[0]!.cards.find((card) => card.name === "Shapeshifter 1")!;
    const tree = folder("vader-pf-root", "Vader Partial Foil Edition", [
      folder("vader-pdf-map", "PDF Partial Foil Map", [
        folder("vader-front", "Front", [file("vader-token-3-front", "Token 3.pdf")]),
        folder("vader-back", "Back", [file("vader-token-3-back", "Token 3.jpg")]),
        file("vader-sol", "Sol Ring.pdf"),
        file("vader-dark", "Dark Ritual.pdf"),
        file("vader-tutor", "Demonic Tutor.pdf"),
      ]),
    ]);
    const built = catalogueFromTree(tree, "Vader", [vader]);
    const token3 = built.editions[0]!.cards.find((card) => card.name === "Token 3")!;
    expect(token3.faces[0]!.defaultArt!.thumbId).toBe(shapeshifter.faces[0]!.defaultArt!.id);
    expect(token3.faces[1]!.defaultArt!.thumbId).toBe(shapeshifter.faces[0]!.defaultArt!.id);
    expect(token3.faces[0]!.defaultArt!.thumbId).not.toBe(token3.faces[0]!.defaultArt!.id);

    const stale = structuredClone(built);
    for (const face of stale.editions[0]!.cards.find((card) => card.name === "Token 3")!.faces) {
      face.defaultArt!.thumbId = face.defaultArt!.id;
    }
    const refreshed = rescopeNamelessPacks([{ catalogue: stale }], [vader])[0]!.catalogue;
    const again = refreshed.editions[0]!.cards.find((card) => card.name === "Token 3")!;
    expect(again.faces[0]!.defaultArt!.thumbId).toBe(shapeshifter.faces[0]!.defaultArt!.id);
    expect(again.faces[0]!.defaultArt!.id).toBe("vader-token-3-front");
  });

  it("gives Floating World Dandan and Decklist_Speed the matching Standard previews", () => {
    const floating = deck("floating-world");
    const dandan = floating.editions[0]!.sourceFiles?.find((item) => item.name === "Dandan 1.jpg");
    const heat = floating.editions[0]!.cards.find((card) => card.name === "Decklist_Heat")!;
    expect(dandan, "Optional Dandan 1.jpg is kept as a preview source").toBeTruthy();
    expect(floating.editions[0]!.cards.some((card) => card.name.startsWith("Dandan"))).toBe(false);

    const tree = folder("fw-pf-root", "Floating World Partial Foil Edition", [
      folder("fw-pdf-map", "PDF Partial Foil Map", [
        file("fw-dandan-1", "Dandan 1.pdf"),
        file("fw-dandan-20", "Dandan 20.pdf"),
        folder("fw-extras", "Extras", [file("fw-decklist-speed", "7_1_Decklist_Speed.pdf"), file("fw-decklist-speed-back", "7_2_Decklist_Speed.pdf")]),
      ]),
    ]);
    const built = catalogueFromTree(tree, "Floating World", [floating]);
    const edition = built.editions[0]!;
    const dandan1 = edition.cards.find((card) => card.name === "Dandan 1")!;
    const speed = edition.cards.find((card) => card.name === "Decklist_Speed")!;
    expect(dandan1.faces[0]!.defaultArt!.thumbId).toBe(dandan!.id);
    expect(dandan1.faces[0]!.defaultArt!.thumbId).not.toBe(dandan1.faces[0]!.defaultArt!.id);
    expect(speed.faces[0]!.defaultArt!.thumbId).toBe(heat.faces[0]!.defaultArt!.id);
    expect(speed.faces[1]!.defaultArt!.thumbId).toBe(heat.faces[1]!.defaultArt!.id);
  });
});

describe("NieR Metero / Meteor Golem", () => {
  it("uses the Standard Metero Golem image when Ultimate spells the extra Meteor", () => {
    const nier = deck("nier");
    const standard = nier.editions[0]!.cards.find((card) => card.name === "Extra - Metero Golem")!;
    expect(standard.faces[0]!.defaultArt!.name).toBe("Extra - Metero Golem.jpg");
    const deluxe = catalogueFromTree(
      folder("nier-ult-root", "Nier Ultimate Edition", [
        folder("nier-ult-dpi", "Ultimate Edition (1200 DPI)", [
          folder("nier-ult-full", "Full Deck", [file("nier-ult-sol", "Sol Ring.png")]),
          folder("nier-ult-extra", "Extras", [file("nier-ult-meteor", "Extra - Meteor Golem.pdf")]),
        ]),
      ]),
      "Nier",
      [nier],
    );
    const meteor = deluxe.editions[0]!.cards.find((card) => card.name === "Extra - Meteor Golem")!;
    expect(meteor.faces[0]!.defaultArt!.id).toBe("nier-ult-meteor");
    expect(meteor.faces[0]!.defaultArt!.thumbId).toBe(standard.faces[0]!.defaultArt!.id);
  });
});
