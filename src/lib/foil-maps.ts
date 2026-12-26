import type { ArtFile, DeckCard, Edition, RawNode } from "@/lib/types";

/**
 * Partial Foil masks ("Partial Foil Map": black-and-white PNGs named like the cards, white = foil).
 * A Partial Foil unlock lists that folder for masks only. Masks never become cards: the mask folder
 * is taken out of the tree before the catalogue is built, so cards, totals and XML are the same as
 * without it, and each print file then gets the id of its mask (`ArtFile.maskId`) by name.
 * Mask ids, like art ids, live only on the device (the unlocked catalogue in localStorage).
 */

const MASK_IMAGE = /\.(png|jpe?g|webp)$/i;
const FACE_PREFIX = /^(\d+)_([12])[_ ]\s*(\S.*)$/;

/**
 * The key a mask and a print file are matched on: Unicode NFC, case, extension, outer and doubled
 * spaces, and the underscore Drive names use for an apostrophe ("Akroma_s Will" = "Akroma's Will").
 * A face prefix ("1_2_") is kept as the face, so a back's mask never matches its front.
 */
export function maskKey(name: string): string {
  let stem = name.normalize("NFC").trim().replace(/\.[a-z0-9]{2,4}$/i, "").trim();
  let face = "";
  const prefix = FACE_PREFIX.exec(stem);
  if (prefix) {
    face = `${prefix[1]}_${prefix[2]} `;
    stem = prefix[3]!;
  }
  const words = stem.toLowerCase().replace(/[’‘'_]/g, "'").replace(/\s+/g, " ").trim();
  return face + words;
}

/**
 * A key split for the by-card match: face prefix, card name, "(Variant)" text and trailing art number.
 * "Forest (Greenpath) 2" -> base "forest", variant "greenpath", art "2".
 */
type KeyParts = { face: string; base: string; variant: string | null; art: string | null };

function partsOf(key: string): KeyParts {
  const face = /^\d+_[12] /.exec(key)?.[0] ?? "";
  const rest = key.slice(face.length);
  const variants = [...rest.matchAll(/\(([^)]*)\)/g)].map((match) => match[1]!.replace(/\s+/g, " ").trim()).filter(Boolean);
  const plain = rest.replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const number = /\s+(\d+)$/.exec(plain);
  // "Token 1" and "Token 9" are different prints. The trailing number is the token's identity, not an
  // art of one card named "Token", so a lone Token 1 never takes a Token 9 mask.
  if (/^token \d+$/.test(plain)) {
    return { face, base: plain, variant: variants.length ? variants.join(" | ") : null, art: null };
  }
  return {
    face,
    base: number ? plain.slice(0, number.index).trim() : plain,
    variant: variants.length ? variants.join(" | ") : null,
    art: number ? String(Number(number[1])) : null,
  };
}

/** Drop a leading "Extra - " so "Extra - Vesuva" can meet the extra print "Vesuva (City Ruins)". */
function withoutExtraPrefix(key: string): string {
  const face = /^\d+_[12] /.exec(key)?.[0] ?? "";
  return face + key.slice(face.length).replace(/^extra\s*-\s*/, "");
}

/**
 * "Ultima, Origin of Oblivion" and the mask "Zero, the Betrayer (Ultima, Origin of Oblivion)" are the
 * same card with the two names swapped. Also "A (B)" and "B (A)". The print's own art number is kept
 * out of this: a swap is only the two titles.
 */
function swappedTitles(print: KeyParts, mask: KeyParts): boolean {
  if (!print.base || !mask.base || print.face !== mask.face) return false;
  if (mask.variant && mask.variant === print.base && (!print.variant || print.variant === mask.base)) return true;
  if (print.variant && print.variant === mask.base && (!mask.variant || mask.variant === print.base)) return true;
  return false;
}

/**
 * Whether a mask may stand for a print file it does not name exactly. When both name a variant, the
 * variants must be the same ("Forest (Greenpath)" never takes "Forest (Fog Canyon)"). When the card has
 * more than one art, the art number must be the same, an unnumbered file counting as art 1 ("Sol Ring 2"
 * never takes "Sol Ring"). A variant on one side only ("Sol Ring 3 (Foil)" and the mask "Sol Ring 3") still
 * matches, unless another art on the same face (same card and art number) claims that mask as well: one
 * that has the mask's variant, or no variant when the mask has none (a plain "Forest" never takes "Forest
 * (Greenpath)" while the face has a Forest (Greenpath) art), or one that would match it one-sidedly too
 * (two variant arts never share one plain mask).
 */
function sameCard(target: KeyParts, mask: KeyParts, manyArts: boolean, others: readonly KeyParts[] = []): boolean {
  if (target.variant && mask.variant && target.variant !== mask.variant) return false;
  if (manyArts && (target.art ?? "1") !== (mask.art ?? "1")) return false;
  if (manyArts && target.variant !== mask.variant) {
    const claimed = others.some(
      (other) =>
        other.face + other.base === mask.face + mask.base &&
        (other.art ?? "1") === (mask.art ?? "1") &&
        (other.variant === mask.variant || !other.variant || !mask.variant),
    );
    if (claimed) return false;
  }
  return true;
}

export type FoilMask = { id: string; name: string; group: "tokens" | "extras" | "main"; /** Folders between the mask folder and the file (0 = directly inside it). */ depth?: number };

/** A folder that holds the masks: a Partial Foil Map that is not the PDF print map. */
export function isFoilMaskFolderName(name: string): boolean {
  const plain = name.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return plain.includes("partialfoil") && plain.includes("map") && !plain.includes("pdf");
}

/** Whether a name (a maskKey) starts with the word "Token". */
function hasTokenPrefix(key: string): boolean {
  return /^token\b/.test(key.replace(/^\d+_[12] /, ""));
}

/**
 * The loose key the last-resort match uses (v0.1.42): the card's words with the face prefix, a leading
 * "Token" (and the dash after it), a "Copy" marker, the case and every space and punctuation mark
 * dropped, the art number kept. "Token - Copy 3" and "Token 3" both give "3"; "Token - Smaug" and
 * "Smaug" both give "smaug"; "DeflectingSwat" and "Deflecting Swat" agree. Parenthesised variants stay,
 * so two variants of one card never share a key. Empty for a name that is only "Token".
 * "Copy" is a marker only as "Token - Copy N" (right after the Token word) or as a trailing " - Copy"
 * (with an optional number or "(n)"): "Copy Artifact" keeps its "copy".
 */
function looseKey(key: string): string {
  let rest = key.replace(/^\d+_[12] /, "");
  const token = /^token\b[\s\-\u2013:'_]*/.exec(rest);
  if (token) {
    rest = rest.slice(token[0].length);
    rest = rest.replace(/^copy\b(?:[\s\-\u2013:'_]+(?=\d)|\s*(?=\(|$))/, "");
  }
  rest = rest.replace(/[\s\-\u2013:_']+copy\b\s*(?:\d+|\(\s*\d+\s*\))?\s*$/, "");
  return rest.replace(/[^\p{L}\p{N}()|]+/gu, "");
}

/**
 * looseKey with the word breaks kept (single spaces), for the word-boundary prefix test. A comma is kept as
 * ", " so a comma subtitle can be told from more words: "Sol, Ring" stays "sol, ring", "Sol Ring" is "sol ring".
 */
function looseWords(key: string): string {
  let rest = key.replace(/^\d+_[12] /, "");
  const token = /^token\b[\s\-\u2013:'_]*/.exec(rest);
  if (token) {
    rest = rest.slice(token[0].length);
    rest = rest.replace(/^copy\b(?:[\s\-\u2013:'_]+(?=\d)|\s*(?=\(|$))/, "");
  }
  rest = rest.replace(/[\s\-\u2013:_']+copy\b\s*(?:\d+|\(\s*\d+\s*\))?\s*$/, "");
  return rest.replace(/,/g, " , ").replace(/[^\p{L}\p{N}()|,]+/gu, " ").replace(/\s+,/g, ",").replace(/,/g, ", ").replace(/\s+/g, " ").trim();
}

/** Split a spaced loose name into its words and its trailing art number: "forest 3" -> ["forest", "3"]. */
function spacedWordsAndNumber(spaced: string): [string, string] {
  const number = /\s(\d+)$/.exec(spaced);
  return number ? [spaced.slice(0, number.index), String(Number(number[1]))] : [spaced, ""];
}

/**
 * Whether two spaced loose names agree for the numbered-pair fallback: the same words, or one is a
 * word-boundary prefix of the other ("the ring" of "the ring tempts you"), and the art numbers do not
 * conflict (both numbered and different: "cecil ... 3" and "cecil ... 2").
 */
function pairNamesAgree(a: string, b: string): boolean {
  const [aWords, aArt] = spacedWordsAndNumber(a);
  const [bWords, bArt] = spacedWordsAndNumber(b);
  if (aArt && bArt && aArt !== bArt) return false;
  if (!aWords || !bWords) return false;
  if (aWords === bWords) return true;
  // A prefix only counts when what follows it is a comma subtitle: "Sol" is not "Sol Ring", "Angel" is not "Angel of Mercy".
  return bWords.startsWith(`${aWords},`) || aWords.startsWith(`${bWords},`);
}

/**
 * Whether two words differ by one typo: one letter changed, or one letter added or removed, but never a
 * letter added or removed at the very end ("Angel Wings" and "Angel Wing", "Treasure Hunters" and
 * "Treasure Hunter" are different cards, not a typo).
 */
function typoApart(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  const [longer, shorter] = a.length > b.length ? [a, b] : [b, a];
  if (longer.slice(i + 1) !== shorter.slice(i)) return false;
  if (i < shorter.length) return true;
  // At the very end: a trailing "s" (plural) is never a typo; a doubled last letter ("Crystal" / "Crystall") is.
  return longer[i] !== "s" && i > 0 && shorter[i - 1] === longer[i];
}

/** A loose key split into its words and its trailing art number: "kraken1" -> ["kraken", "1"]. */
function wordsAndNumber(loose: string): [string, string] {
  const number = /\d+$/.exec(loose)?.[0] ?? "";
  return [loose.slice(0, loose.length - number.length), number];
}

/** The number in a numbered-mask name ("Flip 2", "Front 1", "Back 3", "Mask 1"), else null. */
function numberedMaskOf(name: string): number | null {
  const match = /^(?:flip|front|back|mask)\s*(\d+)$/i.exec(name.normalize("NFC").trim().replace(/\.[a-z0-9]{2,4}$/i, "").trim());
  return match ? Number(match[1]) : null;
}

/**
 * Takes the mask folders (marked by the crawl) out of a tree. The tree that is left is the one the
 * catalogue is built from; the masks are every image under those folders.
 */
export function splitFoilMasks(root: RawNode): { tree: RawNode; masks: FoilMask[] } {
  const masks: FoilMask[] = [];
  const collect = (node: RawNode, group: FoilMask["group"], depth = 0) => {
    for (const child of node.children ?? []) {
      if (child.folder) {
        const plain = child.name.toLowerCase();
        collect(child, plain.includes("token") ? "tokens" : plain.includes("extra") ? "extras" : group, depth + 1);
      } else if (MASK_IMAGE.test(child.name)) {
        masks.push({ id: child.id, name: child.name, group, depth });
      }
    }
  };
  const strip = (node: RawNode): RawNode => {
    if (!node.children?.some((child) => child.folder)) return node;
    const children: RawNode[] = [];
    for (const child of node.children) {
      if (child.folder && child.masks) collect(child, "main");
      else children.push(child.folder ? strip(child) : child);
    }
    const { maskScan: _scan, ...rest } = node;
    void _scan;
    return { ...rest, children };
  };
  const { maskScan: _scan, ...bare } = root;
  void _scan;
  return { tree: strip(bare), masks };
}

function groupOf(card: DeckCard): FoilMask["group"] {
  return card.role === "token" ? "tokens" : card.role === "extra" ? "extras" : "main";
}

/**
 * Gives every print file of each Partial Foil edition the id of its mask, by name: the file's own
 * name first, then the face's (or a one-faced card's) name when exactly one mask has it. Masks in the
 * card's own group (Tokens, Extras, the main folder) win over the others. Cards with no mask keep
 * their art and are left without a maskId ("no foil map"). Returns new editions; ids are unchanged.
 */
export function attachFoilMaps(editions: Edition[], masks: FoilMask[]): Edition[] {
  const exact = new Map<string, FoilMask[]>();
  const byCard = new Map<string, { mask: FoilMask; parts: KeyParts }[]>();
  for (const mask of masks) {
    const key = maskKey(mask.name);
    const list = exact.get(key) ?? [];
    if (!list.some((item) => item.id === mask.id)) list.push(mask);
    exact.set(key, list);
    const parts = partsOf(key);
    if (!parts.base) continue;
    const cardKey = parts.face + parts.base;
    const same = byCard.get(cardKey) ?? [];
    if (!same.some((item) => item.mask.id === mask.id)) same.push({ mask, parts });
    byCard.set(cardKey, same);
  }
  const pick = (list: FoilMask[] | undefined, group: FoilMask["group"], unique: boolean): FoilMask | undefined => {
    if (!list?.length) return undefined;
    const own = list.filter((mask) => mask.group === group);
    const pool = own.length ? own : list;
    if (unique && pool.length !== 1) return undefined;
    return pool[0];
  };
  const byCardPick = (target: KeyParts, manyArts: boolean, group: FoilMask["group"], others: readonly KeyParts[] = []): FoilMask | undefined => {
    if (!target.base) return undefined;
    const list = byCard.get(target.face + target.base)?.filter((item) => sameCard(target, item.parts, manyArts, others));
    return pick(list?.map((item) => item.mask), group, true);
  };
  /**
   * Last-resort picks (v0.1.42), only among masks no print file claimed by name. Inside the pool the card's own
   * group wins; the shallowest folder wins a tie ("Copies" over "Copies/Full Art"); and when two masks are still
   * equal nothing is guessed.
   *
   * Groups: a card only reaches into another group when that group is Tokens (its masks sit in the map folder's
   * Tokens folder): "Smaug" takes the token mask "Token - Smaug". A token never takes a main or extras mask
   * ("Token - Treasure" never takes "Treasure"), and nothing crosses between main and extras.
   */
  const pickLoose = (list: FoilMask[], group: FoilMask["group"], artHasToken: boolean, ownOnly: boolean): FoilMask | undefined => {
    const own = list.filter((mask) => mask.group === group);
    let pool = own;
    if (!own.length && !ownOnly && group !== "tokens" && !artHasToken) pool = list.filter((mask) => mask.group === "tokens");
    if (!pool.length) return undefined;
    const shallow = Math.min(...pool.map((mask) => mask.depth ?? 0));
    const best = pool.filter((mask) => (mask.depth ?? 0) === shallow);
    return best.length === 1 ? best[0] : undefined;
  };
  const maskKeys = new Map<string, string>();
  const keyOfMask = (mask: FoilMask) => {
    const known = maskKeys.get(mask.id);
    if (known !== undefined) return known;
    const made = maskKey(mask.name);
    maskKeys.set(mask.id, made);
    return made;
  };
  const looseMask = (card: DeckCard, faceName: string, index: number, art: ArtFile, group: FoilMask["group"], free: FoilMask[]): FoilMask | undefined => {
    const key = maskKey(art.name);
    const parts = partsOf(key);
    const artHasToken = hasTokenPrefix(key);
    // "Flip 2" and its back have no card title: pair number 2 is the 2_1_ and 2_2_ masks.
    const number = card.faces.length > 1 ? (numberedMaskOf(faceName) ?? numberedMaskOf(art.name)) : null;
    if (number !== null) {
      const prefix = `${number}_${index + 1} `;
      const found = pickLoose(free.filter((mask) => keyOfMask(mask).startsWith(prefix)), group, artHasToken, true);
      if (found) return found;
    }
    // "Token 3" and the mask "Token - Copy 3", "Smaug" and "Token - Smaug", "DeflectingSwat" and "Deflecting Swat".
    const loose = looseKey(key);
    if (loose) {
      const looseMatches = free.filter((mask) => {
        const other = keyOfMask(mask);
        return partsOf(other).face === parts.face && looseKey(other) === loose;
      });
      const found = pickLoose(looseMatches, group, artHasToken, false);
      if (found) return found;
      // One typo apart ("Assassn_s Trophy" and "Assassin_s Trophy"): long names only, the same art number, one mask,
      // and only when the art has no loose match at all (an ambiguous loose match is not settled by a typo).
      const [name, artNumber] = wordsAndNumber(loose);
      if (!looseMatches.length && name.length >= 8) {
        const near = pickLoose(
          free.filter((mask) => {
            const other = keyOfMask(mask);
            if (partsOf(other).face !== parts.face) return false;
            const [otherName, otherArt] = wordsAndNumber(looseKey(other));
            return otherArt === artNumber && typoApart(name, otherName);
          }),
          group,
          artHasToken,
          false,
        );
        if (near) return near;
      }
    }
    // A face of a numbered pair whose title is spelled differently ("Token - The Ring Tempts You" and the mask
    // "1_2_Token - The Ring"): the one free mask of its own group with the same pair number and face.
    // A titled print must also agree on the name (the loose names equal, or one a word-boundary prefix of the other)
    // and must not have a conflicting art number: "1_1_Kraken" never takes "1_1_Terra", "Cecil ... 3" never "Cecil ... 2".
    if (parts.face) {
      const words = looseWords(key);
      return pickLoose(
        free.filter((mask) => partsOf(keyOfMask(mask)).face === parts.face && pairNamesAgree(words, looseWords(keyOfMask(mask)))),
        group,
        artHasToken,
        true,
      );
    }
    return undefined;
  };
  return editions.map((edition) => {
    if (edition.printType !== "partial_foil") return edition;
    let found = 0;
    let total = 0;
    const strictMask = (card: DeckCard, face: DeckCard["faces"][number], index: number, art: ArtFile, group: FoilMask["group"]): FoilMask | undefined => {
      const key = maskKey(art.name);
      const artParts = partsOf(key);
      const arts = [face.defaultArt, ...face.alternates].filter((item): item is ArtFile => Boolean(item));
      const manyArts = arts.length > 1;
      // The face's other arts, which may claim a mask that names a variant on one side only.
      const others = arts.filter((item) => item !== art).map((item) => partsOf(maskKey(item.name)));
      // A face or card name stands in for the file's name, keeping the file's own variant and art number.
      const asName = (name: string): KeyParts => {
        const parts = partsOf(maskKey(name));
        return { face: "", base: parts.base, variant: artParts.variant ?? parts.variant, art: artParts.art };
      };
      const swapped = (): FoilMask | undefined => {
        const hits = masks.filter((mask) => swappedTitles(artParts, partsOf(maskKey(mask.name))));
        return pick(hits, group, true);
      };
      const extraPrefixed = (): FoilMask | undefined => {
        if (group !== "extras") return undefined;
        const target = partsOf(withoutExtraPrefix(key));
        if (!target.base) return undefined;
        const hits = masks.filter((mask) => {
          const bare = withoutExtraPrefix(maskKey(mask.name));
          if (bare === maskKey(mask.name) && withoutExtraPrefix(key) === key) return false;
          const parts = partsOf(bare);
          return parts.face === target.face && parts.base === target.base && sameCard(target, { ...parts, variant: target.variant ?? parts.variant }, manyArts, others);
        });
        return pick(hits, group, true);
      };
      return (
        pick(exact.get(key), group, false) ??
        byCardPick(artParts, manyArts, group, others) ??
        (artParts.face ? undefined : byCardPick(asName(face.name), manyArts, group, others)) ??
        (card.faces.length === 1 && index === 0 ? byCardPick(asName(card.name), manyArts, group, others) : undefined) ??
        extraPrefixed() ??
        swapped()
      );
    };
    const eachArt = (visit: (card: DeckCard, face: DeckCard["faces"][number], index: number, art: ArtFile) => void) => {
      for (const card of edition.cards) {
        card.faces.forEach((face, index) => {
          if (face.defaultArt) visit(card, face, index, face.defaultArt);
          for (const art of face.alternates) visit(card, face, index, art);
        });
      }
    };
    // First by name alone; the masks those names claim stay out of the last-resort picks.
    const byName = new Map<ArtFile, FoilMask | undefined>();
    const claimed = new Set<string>();
    eachArt((card, face, index, art) => {
      const mask = strictMask(card, face, index, art, groupOf(card));
      byName.set(art, mask);
      if (mask) claimed.add(mask.id);
    });
    const free = masks.filter((mask) => !claimed.has(mask.id));
    // Every unmatched art proposes the mask its rules would give it, from the same pool; then a mask that more than one
    // art proposes goes to none of them (no guessing), so a free mask is never given to two arts.
    const proposed = new Map<ArtFile, FoilMask>();
    eachArt((card, face, index, art) => {
      if (byName.get(art)) return;
      const mask = looseMask(card, face.name, index, art, groupOf(card), free);
      if (mask) proposed.set(art, mask);
    });
    // A mask wanted by two different cards goes to neither. Both faces of one Token N card may share it.
    const artCard = new Map<ArtFile, string>();
    edition.cards.forEach((card, cardIndex) => {
      const key = `${cardIndex}:${card.id}`;
      for (const face of card.faces) {
        if (face.defaultArt) artCard.set(face.defaultArt, key);
        for (const art of face.alternates) artCard.set(art, key);
      }
    });
    const wants = new Map<string, Set<string>>();
    for (const [art, mask] of proposed) {
      const cards = wants.get(mask.id) ?? new Set<string>();
      cards.add(artCard.get(art) ?? art.id);
      wants.set(mask.id, cards);
    }
    const picked = new Map<ArtFile, FoilMask>();
    for (const [art, mask] of proposed) if (wants.get(mask.id)?.size === 1) picked.set(art, mask);
    // v0.1.43: a token print "Token N" and the Extras print "Token - Copy N" are the same Copy token. When the Extras
    // print took the "Token - Copy N" mask by its exact name, that mask left the free pool and "Token N" stayed unmapped.
    // A token card "Token N" may share a mask that exact-name prints already use, when the loose names are equal (the
    // Copy marker stripped, the same number). Only masks claimed by name qualify, only for a token card, and only when
    // exactly one such mask is left standing (group and folder depth as in the other fallbacks).
    const shared = new Map<ArtFile, FoilMask>();
    eachArt((card, _face, _index, art) => {
      if (card.role !== "token" || byName.get(art) || picked.get(art)) return;
      const key = maskKey(art.name);
      if (partsOf(key).face || !/^token \d+$/.test(key.replace(/\.[a-z0-9]+$/i, "").trim())) return;
      const loose = looseKey(key);
      const candidates = masks.filter((mask) => claimed.has(mask.id) && !free.includes(mask) && partsOf(keyOfMask(mask)).face === partsOf(key).face && looseKey(keyOfMask(mask)) === loose);
      const mask = pickLoose(candidates, groupOf(card), hasTokenPrefix(key), false);
      if (mask) shared.set(art, mask);
    });
    // v0.1.44: like every other fallback, a mask that two token cards both want goes to neither (two cards both
    // named "Token 3" no longer both take the one shared mask).
    const sharedWants = new Map<string, Set<string>>();
    for (const [art, mask] of shared) {
      const cards = sharedWants.get(mask.id) ?? new Set<string>();
      cards.add(artCard.get(art) ?? art.id);
      sharedWants.set(mask.id, cards);
    }
    for (const [art, mask] of shared) if (sharedWants.get(mask.id)?.size === 1) picked.set(art, mask);
    // v0.1.43 anchored pair rule. A titled numbered print ("1_2_Token - The Ring Tempts You") whose other face on the
    // same card ("1_1_Token - The Ring") has a mask takes the opposite face of that mask's pair, when the mask's pair
    // has exactly one unclaimed opposite-face mask in the same group ("1_2_Token - The Ring"). "Has a mask" means the
    // other face's result after every earlier pass, so the anchor may itself be a last-resort pick ("Token - The Ring"
    // and the mask "1_1_The Ring" agree only loosely). Unclaimed means no print took the mask by name and no
    // last-resort pick proposed it. Nothing is guessed when there are two candidates.
    const proposedIds = new Set([...proposed.values()].map((mask) => mask.id));
    const facePrefix = (key: string) => /^(\d+)_([12]) /.exec(key);
    const anchored = new Map<ArtFile, FoilMask>();
    for (const card of edition.cards) {
      if (card.faces.length < 2) continue;
      card.faces.forEach((face, index) => {
        for (const art of [face.defaultArt, ...face.alternates]) {
          if (!art || byName.get(art) || picked.get(art)) continue;
          const mine = facePrefix(maskKey(art.name));
          if (!mine || numberedMaskOf(face.name) !== null || numberedMaskOf(art.name) !== null) continue;
          const candidates = new Set<FoilMask>();
          card.faces.forEach((other, otherIndex) => {
            if (otherIndex === index) return;
            for (const otherArt of [other.defaultArt, ...other.alternates]) {
              if (!otherArt) continue;
              const anchor = byName.get(otherArt) ?? picked.get(otherArt);
              const anchorFace = anchor ? facePrefix(keyOfMask(anchor)) : null;
              // The anchor mask must be the other face of the same pair: same pair number, the other side.
              if (!anchor || !anchorFace || anchorFace[1] !== mine[1] || anchorFace[2] === mine[2]) continue;
              const opposite = masks.filter((mask) => {
                const parts = facePrefix(keyOfMask(mask));
                if (!(mask.group === anchor.group && parts?.[1] === mine[1] && parts?.[2] === mine[2] && !claimed.has(mask.id) && !proposedIds.has(mask.id))) return false;
                // The art numbers must agree as well: "Cecil ... 3" never takes the "Cecil ... 1" mask of its pair.
                const [, artNumber] = spacedWordsAndNumber(looseWords(maskKey(art.name)));
                const [, maskNumber] = spacedWordsAndNumber(looseWords(keyOfMask(mask)));
                // v0.1.45: an unnumbered mask is accepted for a numbered art ("1_2_Token - The Ring Tempts You 3" and the
                // mask "1_2_Token - The Ring") when it is the only candidate; a mask numbered differently still is not.
                return artNumber === maskNumber || maskNumber === "";
              });
              if (opposite.length === 1) candidates.add(opposite[0]!);
            }
          });
          if (candidates.size === 1) anchored.set(art, [...candidates][0]!);
        }
      });
    }
    const anchorWants = new Map<string, number>();
    for (const mask of anchored.values()) anchorWants.set(mask.id, (anchorWants.get(mask.id) ?? 0) + 1);
    for (const [art, mask] of anchored) if (anchorWants.get(mask.id) === 1) picked.set(art, mask);
    const cards = edition.cards.map((card) => {
      const faces = card.faces.map((face) => {
        const withMask = (art: ArtFile): ArtFile => {
          total += 1;
          const mask = byName.get(art) ?? picked.get(art);
          const { maskId: _old, ...plain } = art;
          void _old;
          if (!mask) return plain;
          found += 1;
          return { ...plain, maskId: mask.id };
        };
        return { ...face, defaultArt: face.defaultArt ? withMask(face.defaultArt) : null, alternates: face.alternates.map(withMask) };
      });
      return { ...card, faces };
    });
    return { ...edition, cards, foilMaps: { found, total } };
  });
}

/** Words of a token name, without the Token/Copy markers or a trailing art number. */
function tokenPhrase(name: string): string {
  let key = maskKey(name).replace(/^\d+_[12] /, "");
  key = key.replace(/^token\b[\s\-\u2013:'_]*/, "");
  key = key.replace(/^copy\b[\s\-\u2013:'_]*/, "");
  key = key.replace(/\s+\d+$/, "");
  return key.replace(/[^a-z0-9]+/g, " ").trim();
}

function phraseHas(hay: string, needle: string): boolean {
  if (!needle || needle.length < 2) return false;
  return ` ${hay} `.includes(` ${needle} `);
}

/**
 * After the name match, a numbered token print "Token N" can take the mask that uses the token's real
 * name. `faceNames` is the resolved Standard name of each face (NieR Token 4 front is "21O"). A face
 * takes a mask only when the pairing is unique: one remaining mask for that name, or the same number
 * of faces and masks, paired by token number and art number. A named extra that already took its mask
 * (NieR "Token - Spirit 11") keeps it, so the leftover Spirit masks stay with Token 15 and Token 16.
 */
export function attachResolvedTokenMaps(editions: Edition[], masks: FoilMask[], faceNames: Map<string, string[]>, previewNames: Map<string, string[]> = new Map()): Edition[] {
  return editions.map((edition) => {
    if (edition.printType !== "partial_foil") return edition;
    const claimed = new Set<string>();
    for (const card of edition.cards) {
      for (const face of card.faces) {
        for (const art of [face.defaultArt, ...face.alternates]) if (art?.maskId) claimed.add(art.maskId);
      }
    }
    type FaceRef = { card: DeckCard; index: number; art: ArtFile; phrases: string[]; group: string; token: number };
    const pending: FaceRef[] = [];
    for (const card of edition.cards) {
      const token = numberedTokenIndexSafe(card);
      const names = faceNames.get(card.id);
      if (token === null || !names) continue;
      card.faces.forEach((face, index) => {
        const art = face.defaultArt;
        if (!art || art.maskId) return;
        const resolved = names[index];
        if (!resolved) return;
        const extras = previewNames.get(`${card.id}:${index}`) ?? [];
        const phrases = [...new Set([resolved, ...extras].map(tokenPhrase).filter((item) => item.length >= 2))];
        if (!phrases.length) return;
        pending.push({ card, index, art, phrases, group: tokenPhrase(resolved), token });
      });
    }
    const free = masks.filter((mask) => !claimed.has(mask.id));
    const maskPhrase = (mask: FoilMask) => tokenPhrase(mask.name);
    const matches = (face: FaceRef, mask: FoilMask) => face.phrases.some((phrase) => phraseHas(maskPhrase(mask), phrase) || phraseHas(phrase, maskPhrase(mask)));
    const assigned = new Map<ArtFile, FoilMask>();
    const byGroup = new Map<string, FaceRef[]>();
    for (const face of pending) {
      const list = byGroup.get(face.group) ?? [];
      list.push(face);
      byGroup.set(face.group, list);
    }
    for (const faces of byGroup.values()) {
      const candidates = free.filter((mask) => faces.some((face) => matches(face, mask)));
      if (!candidates.length) continue;
      if (faces.length === 1 && candidates.length === 1) {
        assigned.set(faces[0]!.art, candidates[0]!);
        continue;
      }
      // Same count: Token 7 and Token 8 take Spawn 2 and Spawn 5 in that order. A different count is a guess.
      if (faces.length !== candidates.length) continue;
      const orderedFaces = [...faces].sort((a, b) => a.token - b.token || a.index - b.index);
      const orderedMasks = [...candidates].sort((a, b) => {
        const art = (name: string) => Number(/\s(\d+)$/.exec(maskKey(name))?.[1] ?? 0);
        return art(a.name) - art(b.name) || a.name.localeCompare(b.name);
      });
      orderedFaces.forEach((face, i) => assigned.set(face.art, orderedMasks[i]!));
    }
    // A mask two phrases both claimed is left unused.
    const used = new Map<string, number>();
    for (const mask of assigned.values()) used.set(mask.id, (used.get(mask.id) ?? 0) + 1);
    let found = edition.foilMaps?.found ?? 0;
    const cards = edition.cards.map((card) => ({
      ...card,
      faces: card.faces.map((face) => {
        const withMask = (art: ArtFile | null): ArtFile | null => {
          if (!art) return art;
          const mask = assigned.get(art);
          if (!mask || (used.get(mask.id) ?? 0) !== 1 || art.maskId) return art;
          found += 1;
          return { ...art, maskId: mask.id };
        };
        return { ...face, defaultArt: withMask(face.defaultArt), alternates: face.alternates.map((art) => withMask(art)!) };
      }),
    }));
    const total = edition.foilMaps?.total ?? found;
    return { ...edition, cards, foilMaps: { found, total } };
  });
}

function numberedTokenIndexSafe(card: DeckCard): number | null {
  const name = card.faces[0]?.defaultArt?.name ?? card.name;
  const match = /^token\s*(\d+)$/i.exec(name.replace(/\.[a-z0-9]{2,4}$/i, "").trim());
  return match ? Number(match[1]) : null;
}

/** The edition can show foiled areas: an unlocked Partial Foil edition. */
export function canShowFoil(edition: Pick<Edition, "printType" | "origin">): boolean {
  return edition.printType === "partial_foil" && edition.origin === "unlocked";
}

/** The edition was unlocked before masks were read (v0.1.35 and older), so it has no mask data at all. */
export function foilMapsMissing(edition: Pick<Edition, "foilMaps">): boolean {
  return !edition.foilMaps;
}

/**
 * The edition as shown with "Show foiled area" on: each print file's thumbnail is its mask, and a file
 * with no mask keeps its own art, marked `noFoilMap`. Only `thumbId` changes, which is display only;
 * export ids, card ids and counts read `id`, so the XML is the same either way.
 */
export function foilView(edition: Edition): Edition {
  if (!canShowFoil(edition) || foilMapsMissing(edition)) return edition;
  const show = (art: ArtFile): ArtFile => (art.maskId ? { ...art, thumbId: art.maskId } : { ...art, noFoilMap: true });
  return {
    ...edition,
    cards: edition.cards.map((card) => ({
      ...card,
      faces: card.faces.map((face) => ({ ...face, defaultArt: face.defaultArt ? show(face.defaultArt) : null, alternates: face.alternates.map(show) })),
    })),
  };
}

export const FOIL_SESSION_KEY = "printabee.showFoil.v1";
export const FOIL_CAPTION = "White marks the foiled area.";
export const NO_FOIL_MAP = "no foil map";
export const FOIL_MAPS_MISSING_NOTE = "This deck was unlocked before BeeLine read foil maps. Paste its Drive link again to see the foiled areas.";

/** The switch's remembered state for this tab. A storage that can't be read means off. */
export function readShowFoil(store: Pick<Storage, "getItem"> | null): boolean {
  try {
    return store?.getItem(FOIL_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeShowFoil(store: Pick<Storage, "setItem" | "removeItem"> | null, on: boolean): void {
  try {
    if (on) store?.setItem(FOIL_SESSION_KEY, "1");
    else store?.removeItem(FOIL_SESSION_KEY);
  } catch {
    // Not remembered; the switch still works for this view.
  }
}
