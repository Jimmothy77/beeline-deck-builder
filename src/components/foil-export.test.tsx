/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BuilderView } from "@/components/BuilderView";
import { freshDraft } from "@/lib/draft";
import { kpdhLikeTree } from "@/lib/fixtures/foil-maps-tree";
import { catalogueFromTree } from "@/lib/group";
import type { DeckCatalogue, Edition } from "@/lib/types";

import nierJson from "../../public/decks/nier.json";
const nier = nierJson as unknown as DeckCatalogue;
const catalogue = catalogueFromTree(kpdhLikeTree());
const partial: Edition = { ...catalogue.editions.find((edition) => edition.printType === "partial_foil")!, origin: "unlocked" };
const standard: Edition = nier.editions[0]!;
const deluxe: Edition = { ...standard, id: "deluxe", name: "Deluxe", origin: "unlocked" };

let host: HTMLDivElement;
let root: Root;

function Harness({ ed, treatment }: { ed: Edition; treatment?: string }) {
  const deck: DeckCatalogue = { ...nier, editions: [ed] };
  const [draft, setDraft] = useState(() => ({ ...freshDraft(deck, ed, "draft-1", new Date("2026-12-11T00:00:00Z")), ...(treatment ? { treatment } : {}) }));
  return <BuilderView draft={draft} edition={ed} onChange={setDraft} onBack={() => undefined} onSave={() => undefined} onSaveNew={() => undefined} onToast={() => undefined} />;
}
async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}
async function render(ed: Edition, treatment?: string) {
  act(() => root.render(<Harness ed={ed} treatment={treatment} />));
  await settle();
}
async function click(element: Element) {
  act(() => (element as HTMLElement).click());
  await settle();
}
async function pick(input: HTMLInputElement) {
  act(() => input.click());
  await settle();
}
const button = (text: string) => [...document.querySelectorAll("button")].find((item) => item.textContent?.includes(text))!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const xmlText = () => dialog().querySelector("textarea")?.value ?? "";
const download = () => [...dialog().querySelectorAll("button")].find((item) => item.textContent?.includes("Download"))!;
const radio = (value: string) => dialog().querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("foil mode in the export", () => {
  for (const [label, ed] of [["Standard", standard], ["Deluxe", deluxe]] as const) {
    it(`${label}: export is blocked until Foil or Non-foil is picked, then writes it into <foil>`, async () => {
      await render(ed);
      await click(button("Export XML"));
      expect(dialog().querySelector("[data-foil-choice]")).not.toBeNull();
      expect(dialog().textContent).toContain("Choose Foil or Non-foil");
      expect(dialog().querySelector("textarea")).toBeNull();
      expect(download().disabled).toBe(true);
      await pick(radio("foil"));
      expect(xmlText()).toContain("<foil>true</foil>");
      expect(xmlText()).toContain("<foilmode>foil</foilmode>");
      expect(download().disabled).toBe(false);
      await pick(radio("nonfoil"));
      expect(xmlText()).toContain("<foil>false</foil>");
      expect(xmlText()).toContain("<foilmode>nonfoil</foilmode>");
    });
  }

  it("Non-foil with a holo treatment shows a warning but does not block the export", async () => {
    await render(standard, "White Holo Rainbow");
    await click(button("Export XML"));
    expect(dialog().querySelector("[data-foil-treatment-warning]")).toBeNull();
    await pick(radio("nonfoil"));
    expect(dialog().querySelector("[data-foil-treatment-warning]")?.textContent).toContain("White Holo Rainbow");
    expect(xmlText()).toContain("<foil>false</foil>");
      expect(xmlText()).toContain("<foilmode>nonfoil</foilmode>");
    expect(download().disabled).toBe(false);
    await pick(radio("foil"));
    expect(dialog().querySelector("[data-foil-treatment-warning]")).toBeNull();
  });

  it("Non-foil without a treatment shows no warning", async () => {
    await render(standard);
    await click(button("Export XML"));
    await pick(radio("nonfoil"));
    expect(dialog().querySelector("[data-foil-treatment-warning]")).toBeNull();
  });

  it("Partial Foil: no choice is asked and the XML says partial", async () => {
    await render(partial);
    await click(button("Export XML"));
    expect(dialog().querySelector("[data-foil-choice]")).toBeNull();
    expect(xmlText()).toContain("<foil>false</foil>");
    expect(xmlText()).toContain("<foilmode>partial</foilmode>");
    expect(download().disabled).toBe(false);
  });
});
