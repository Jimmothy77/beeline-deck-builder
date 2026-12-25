import type { CatalogueNote } from "@/lib/types";

/**
 * Catalogue grouping notes stay on the edition for scripts and audits.
 * Shoppers only see notes that change how the deck opens.
 */
export function shopperFacingNotes(editionNotes: readonly CatalogueNote[], listNotes: readonly CatalogueNote[]): CatalogueNote[] {
  const fromEdition = editionNotes.filter((note) => /couldn't be read/i.test(note.reason));
  const fromList = listNotes.filter(
    (note) =>
      note.name === "Not in this list" ||
      note.name === "Basic lands" ||
      note.name === "Sideboard" ||
      (note.level === "ambiguous" && /line\(s\) in the list have no card/.test(note.reason)),
  );
  return [...fromEdition, ...fromList];
}
