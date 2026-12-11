import { cleanDeckName, isGenericDeckName, isNumberedMaskName, normalizeKey, parsePrintName } from "@/lib/names";
import type { ArtFile, DeckCard, DeckCatalogue, Edition } from "@/lib/types";

/**
 * Which deck a pasted edition really is, decided from its files and not from its folder's name.
 *
 * A Partial Foil edition folder is often just called "Partial Foil", which leaves the unlock with no deck
 * name at all. Every such pack then shares the name "Partial Foil", so matching "the same deck" by name
 * lines up different decks. These helpers match by content instead: the print names the edition has in
 * common with each shipped deck. The shipped deck is only used when exactly one of them clearly owns the
 * files; otherwise nothing is guessed.
 */

const MIN_SHARED = 3;
const MIN_SHARE = 0.5;

function artsOfCard(card: DeckCard): ArtFile[] {
  const out: ArtFile[] = [];
  for (const face of card.faces) {
    if (face.defaultArt) out.push(face.defaultArt);
    out.push(...face.alternates);
  }
  return out;
}

/** The deck-specific part of a print's name: "Buried Ruin (Forest Zone)", never "Flip 1". */
function printKey(art: Pick<ArtFile, "name">): string {
  if (isNumberedMaskName(art.name)) return "";
  return parsePrintName(art.name).key;
}

function keysOf(editions: readonly Edition[]): Set<string> {
  const keys = new Set<string>();
  for (const edition of editions) {
    for (const card of edition.cards) {
      for (const art of artsOfCard(card)) {
        const key = printKey(art);
        if (key) keys.add(key);
      }
    }
  }
  return keys;
}

function standardEditions(deck: DeckCatalogue): Edition[] {
  return deck.editions.filter((edition) => edition.printType === "standard");
}

/** A deck name that says nothing about the deck: "Partial Foil", "Edition", or nothing. */
export function deckNameIsLost(name: string): boolean {
  const clean = cleanDeckName(name);
  return !clean || isGenericDeckName(clean);
}

/**
 * The one candidate deck that owns most of these editions' print names: at least three in common, at
 * least half of the editions' own names, and at least twice the next deck's count. Else null.
 */
export function identifyDeck(editions: readonly Edition[], candidates: readonly DeckCatalogue[]): DeckCatalogue | null {
  const own = keysOf(editions);
  if (own.size < MIN_SHARED) return null;
  const scored = candidates
    .map((deck) => {
      const theirs = keysOf(standardEditions(deck));
      let shared = 0;
      for (const key of own) if (theirs.has(key)) shared += 1;
      return { deck, shared };
    })
    .filter((item) => item.shared > 0)
    .sort((a, b) => b.shared - a.shared);
  const best = scored[0];
  if (!best || best.shared < MIN_SHARED || best.shared < own.size * MIN_SHARE) return null;
  const next = scored[1];
  if (next && best.shared < next.shared * 2) return null;
  return best.deck;
}

/**
 * Print files in a Partial Foil edition whose full, themed name ("Arid Archway (Abandoned Factory)") is
 * in another shipped deck and not in the deck this edition is. Empty when the deck can't be identified.
 */
export function foreignDeckFiles(edition: Edition, candidates: readonly DeckCatalogue[]): string[] {
  const deck = identifyDeck([edition], candidates);
  // A heavy mix (more than about a third of the files from another deck) leaves the deck unidentified. Then the
  // themed files are checked against every shipped deck: files that belong to two or more different decks mean a
  // mixed pack, and each such file is reported. Files of one deck only, or of no deck, are not.
  if (!deck) return mixedDeckFiles(edition, candidates);
  const mine = keysOf(standardEditions(deck));
  const others = candidates.filter((item) => item !== deck).map((item) => keysOf(standardEditions(item)));
  const found = new Set<string>();
  for (const card of edition.cards) {
    for (const art of artsOfCard(card)) {
      const key = printKey(art);
      if (!key || !/\(/.test(art.name) || mine.has(key)) continue;
      if (others.some((keys) => keys.has(key))) found.add(art.name);
    }
  }
  return [...found];
}

function mixedDeckFiles(edition: Edition, candidates: readonly DeckCatalogue[]): string[] {
  const decks = candidates.map((deck) => keysOf(standardEditions(deck)));
  const found = new Map<string, number>();
  for (const card of edition.cards) {
    for (const art of artsOfCard(card)) {
      const key = printKey(art);
      if (!key || !/\(/.test(art.name)) continue;
      const owner = decks.findIndex((keys) => keys.has(key));
      if (owner >= 0) found.set(art.name, owner);
    }
  }
  return new Set(found.values()).size >= 2 ? [...found.keys()] : [];
}

function maskNumber(name: string): number | null {
  const match = /(\d+)\s*$/.exec(name.replace(/\.[a-z0-9]{2,4}$/i, "").trim());
  return match ? Number(match[1]) : null;
}

/**
 * Card names for the numbered masks of a Partial Foil edition ("Flip 1"), from the deck it is identified
 * as: "Flip N" is the deck's main-deck double-faced card whose files start N_1_ and N_2_. Keyed by card id,
 * front name first and back name second. A number the deck has no single such card for is left out.
 */
export function maskCardNames(edition: Edition, candidates: readonly DeckCatalogue[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const numbered = edition.cards.filter((card) => isNumberedMaskName(card.faces[0]?.defaultArt?.name ?? card.name));
  if (!numbered.length) return out;
  const deck = identifyDeck([edition], candidates);
  if (!deck) return out;
  const byPair = new Map<number, DeckCard[]>();
  for (const standard of standardEditions(deck)) {
    for (const card of standard.cards) {
      if (card.role !== "main" || card.faces.length !== 2) continue;
      const art = card.faces[0]?.defaultArt;
      const parsed = art ? parsePrintName(art.name) : null;
      if (!parsed || parsed.face !== 1 || !parsed.facePair) continue;
      const list = byPair.get(Number(parsed.facePair)) ?? [];
      if (!list.some((item) => normalizeKey(item.name) === normalizeKey(card.name))) list.push(card);
      byPair.set(Number(parsed.facePair), list);
    }
  }
  for (const card of numbered) {
    const n = maskNumber(card.faces[0]?.defaultArt?.name ?? card.name);
    const hits = n === null ? [] : (byPair.get(n) ?? []);
    if (hits.length !== 1) continue;
    out.set(card.id, hits[0]!.faces.map((face) => face.name));
  }
  return out;
}
