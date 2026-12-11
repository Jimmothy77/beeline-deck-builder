import { describe, expect, it } from "vitest";
import { foilModeFor, needsFoilChoice } from "./foil-mode";
import { buildXml, splitExportByPrintType } from "./xml";

const slot = (id: string, name: string) => ({ front: { id, name, query: "q" } });

describe("foil mode", () => {
  it("Standard and Deluxe need a choice; Partial Foil is always partial", () => {
    expect(needsFoilChoice("standard")).toBe(true);
    expect(needsFoilChoice("partial_foil")).toBe(false);
    expect(foilModeFor("standard", undefined)).toBeNull();
    expect(foilModeFor("standard", "foil")).toBe("foil");
    expect(foilModeFor("standard", "nonfoil")).toBe("nonfoil");
    expect(foilModeFor("partial_foil", undefined)).toBe("partial");
    expect(foilModeFor("partial_foil", "foil")).toBe("partial");
  });

  it("keeps <foil> true/false and writes the mode as <foilmode> in the printabee block", () => {
    for (const mode of ["foil", "nonfoil", "partial"] as const) {
      const xml = buildXml({ slots: [slot("aaaaaaaaaaa", "Sol Ring.jpg")], cardback: "bbbbbbbbbbb", deck: "X", printType: "standard", foilMode: mode, foil: true });
      expect(xml).toContain(`<foil>${mode === "foil" ? "true" : "false"}</foil>`);
      expect(xml).toContain(`<foilmode>${mode}</foilmode>`);
      expect(xml.indexOf("<foilmode>")).toBeGreaterThan(xml.indexOf("<printabee>"));
    }
  });

  it("without a mode <foil> is true/false as before", () => {
    expect(buildXml({ slots: [slot("aaaaaaaaaaa", "Sol Ring.jpg")], cardback: "bbbbbbbbbbb", deck: "X", printType: "standard", foil: true })).toContain("<foil>true</foil>");
    expect(buildXml({ slots: [slot("aaaaaaaaaaa", "Sol Ring.jpg")], cardback: "bbbbbbbbbbb", deck: "X", printType: "standard" })).toContain("<foil>false</foil>");
  });

  it("a mixed order gives each XML its own mode: the standard one the choice, the partial one partial", () => {
    const xmls = splitExportByPrintType({
      deck: "X",
      cardback: "bbbbbbbbbbb",
      slots: [
        { ...slot("aaaaaaaaaaa", "Sol Ring.jpg"), printType: "standard" },
        { ...slot("pdffile12345", "Sol Ring.pdf"), printType: "partial_foil" },
      ],
      pdfIds: new Set(["pdffile12345"]),
      foilMode: "nonfoil",
    });
    expect(xmls).toHaveLength(2);
    expect(xmls[0]).toContain("<foil>false</foil>");
    expect(xmls[0]).toContain("<foilmode>nonfoil</foilmode>");
    expect(xmls[1]).toContain("<foil>false</foil>");
    expect(xmls[1]).toContain("<foilmode>partial</foilmode>");
  });
});

import { exportSavedJson, importSavedJson } from "./storage";
import { freshDraft } from "./draft";
import nierJson from "../../public/decks/nier.json";
import type { DeckCatalogue } from "./types";

describe("the Foil / Non-foil pick is saved with the deck", () => {
  const nier = nierJson as unknown as DeckCatalogue;
  const base = () => freshDraft(nier, nier.editions[0]!, "saved-1", new Date("2026-12-11T00:00:00Z"));
  it("survives export and import, and a deck without one stays without one", () => {
    const picked = { ...base(), foilChoice: "nonfoil" as const };
    const plain = { ...base(), id: "saved-2" };
    const back = importSavedJson(exportSavedJson([picked, plain]));
    expect(back.find((deck) => deck.id === "saved-1")?.foilChoice).toBe("nonfoil");
    expect(back.find((deck) => deck.id === "saved-2")?.foilChoice).toBeUndefined();
  });
  it("ignores a bad stored value", () => {
    const bad = { ...base(), foilChoice: "shiny" };
    expect(importSavedJson(exportSavedJson([bad as never]))[0]!.foilChoice).toBeUndefined();
  });
});
