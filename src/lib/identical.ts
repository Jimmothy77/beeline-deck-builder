import type { ArtFile, CardFace, DeckCatalogue } from "@/lib/types";

/**
 * Standard files that are byte-for-byte the same picture as another file of the same card (same md5): KPDH's
 * Alternate Arts/Music copies of the Full Deck prints, and SxF's Black and White copies of two Color prints.
 * `keep` is the Full Deck file; every id in `drop` is removed from the cards that also have `keep`.
 */
export type IdenticalGroup = { keep: string; drop: string[] };

function dropFromFace(face: CardFace, groups: ReadonlyMap<string, string>): CardFace {
  const arts = [face.defaultArt, ...face.alternates].filter((art): art is ArtFile => !!art);
  const ids = new Set(arts.map((art) => art.id));
  const dropped = arts.filter((art) => groups.has(art.id) && ids.has(groups.get(art.id)!));
  if (!dropped.length) return face;
  const droppedIds = new Set(dropped.map((art) => art.id));
  const kept = new Map<string, ArtFile>();
  for (const art of arts) if (!droppedIds.has(art.id)) kept.set(art.id, { ...art });
  for (const art of dropped) {
    const survivor = kept.get(groups.get(art.id)!);
    // The same picture stands in for both tones, so a tone tag that disagrees with the dropped copy would be wrong.
    if (survivor && survivor.tone !== art.tone) delete survivor.tone;
  }
  const defaultId = face.defaultArt && !droppedIds.has(face.defaultArt.id) ? face.defaultArt.id : groups.get(face.defaultArt?.id ?? "") ?? null;
  const defaultArt = (defaultId && kept.get(defaultId)) || null;
  const alternates = [...kept.values()].filter((art) => art.id !== defaultArt?.id);
  return { ...face, defaultArt, alternates };
}

/** Remove byte-identical duplicate files from every card, keeping the listed file. Everything else is untouched. */
export function dropIdenticalArts(catalogue: DeckCatalogue, groups: readonly IdenticalGroup[]): DeckCatalogue {
  const dropToKeep = new Map<string, string>();
  for (const group of groups) for (const id of group.drop) dropToKeep.set(id, group.keep);
  if (!dropToKeep.size) return catalogue;
  return {
    ...catalogue,
    editions: catalogue.editions.map((edition) => ({
      ...edition,
      cards: edition.cards.map((card) => ({ ...card, faces: card.faces.map((face) => dropFromFace(face, dropToKeep)) })),
    })),
  };
}
