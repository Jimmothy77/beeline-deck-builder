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
  return {
    face,
    base: number ? plain.slice(0, number.index).trim() : plain,
    variant: variants.length ? variants.join(" | ") : null,
    art: number ? String(Number(number[1])) : null,
  };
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

/**
 * The loose key the last-resort match uses (v0.1.42): the card's words with the face prefix, a leading
 * "Token" (and the dash after it), the word "Copy", the case and every space and punctuation mark
 * dropped, the art number kept. "Token - Copy 3" and "Token 3" both give "3"; "Token - Smaug" and
 * "Smaug" both give "smaug"; "DeflectingSwat" and "Deflecting Swat" agree. Parenthesised variants stay,
 * so two variants of one card never share a key. Empty for a name that is only "Token".
 */
function looseKey(key: string): string {
  const rest = key.replace(/^\d+_[12] /, "");
  const words = rest
    .replace(/^token\b[\s\-\u2013:'_]*/, "")
    .replace(/\bcopy\b/g, " ")
    .replace(/[^\p{L}\p{N}()|]+/gu, "");
  return words;
}

/** Whether two strings differ by one inserted, deleted or changed letter (a typo in a file name). */
function oneEditApart(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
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
   * equal nothing is guessed. `ownOnly` never reaches into another group (a token's back never takes a card's mask).
   */
  const pickLoose = (list: FoilMask[], group: FoilMask["group"], ownOnly: boolean): FoilMask | undefined => {
    const own = list.filter((mask) => mask.group === group);
    const pool = own.length || ownOnly ? own : list;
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
    // "Flip 2" and its back have no card title: pair number 2 is the 2_1_ and 2_2_ masks.
    const number = card.faces.length > 1 ? (numberedMaskOf(faceName) ?? numberedMaskOf(art.name)) : null;
    if (number !== null) {
      const prefix = `${number}_${index + 1} `;
      const found = pickLoose(free.filter((mask) => keyOfMask(mask).startsWith(prefix)), group, true);
      if (found) return found;
    }
    // "Token 3" and the mask "Token - Copy 3", "Smaug" and "Token - Smaug", "DeflectingSwat" and "Deflecting Swat".
    const loose = looseKey(key);
    if (loose) {
      const found = pickLoose(
        free.filter((mask) => {
          const other = keyOfMask(mask);
          return partsOf(other).face === parts.face && looseKey(other) === loose;
        }),
        group,
        false,
      );
      if (found) return found;
      // One typo apart ("Assassn_s Trophy" and "Assassin_s Trophy"): long names only, the same art number, one mask.
      const [name, art] = wordsAndNumber(loose);
      if (name.length >= 8) {
        const near = pickLoose(
          free.filter((mask) => {
            const other = keyOfMask(mask);
            if (partsOf(other).face !== parts.face) return false;
            const [otherName, otherArt] = wordsAndNumber(looseKey(other));
            return otherArt === art && oneEditApart(name, otherName);
          }),
          group,
          false,
        );
        if (near) return near;
      }
    }
    // A face of a numbered pair whose title is spelled differently ("Token - The Ring Tempts You" and the mask
    // "1_2_Token - The Ring"): the one free mask of its own group with the same pair number and face.
    if (parts.face) return pickLoose(free.filter((mask) => partsOf(keyOfMask(mask)).face === parts.face), group, true);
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
      return (
        pick(exact.get(key), group, false) ??
        byCardPick(artParts, manyArts, group, others) ??
        (artParts.face ? undefined : byCardPick(asName(face.name), manyArts, group, others)) ??
        (card.faces.length === 1 && index === 0 ? byCardPick(asName(card.name), manyArts, group, others) : undefined)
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
    const picked = new Map<ArtFile, FoilMask | undefined>();
    eachArt((card, face, index, art) => {
      if (!byName.get(art)) picked.set(art, looseMask(card, face.name, index, art, groupOf(card), free));
    });
    // Leftovers: when a card name has exactly one print file and exactly one mask still unused (the art folder
    // says "Forest 3", the map folder "Forest 2"), they are the same art.
    const usedNow = new Set([...claimed, ...[...picked.values()].filter((mask): mask is FoilMask => Boolean(mask)).map((mask) => mask.id)]);
    const leftoverArts = new Map<string, ArtFile[]>();
    eachArt((_card, _face, _index, art) => {
      if (byName.get(art) || picked.get(art)) return;
      const parts = partsOf(maskKey(art.name));
      if (!parts.base || !parts.art) return;
      const key = `${parts.face}${parts.base}|${parts.variant ?? ""}`;
      leftoverArts.set(key, [...(leftoverArts.get(key) ?? []), art]);
    });
    const leftoverMasks = new Map<string, FoilMask[]>();
    for (const mask of masks) {
      if (usedNow.has(mask.id)) continue;
      const parts = partsOf(keyOfMask(mask));
      if (!parts.base || !parts.art) continue;
      const key = `${parts.face}${parts.base}|${parts.variant ?? ""}`;
      leftoverMasks.set(key, [...(leftoverMasks.get(key) ?? []), mask]);
    }
    for (const [key, list] of leftoverArts) {
      const maskList = leftoverMasks.get(key);
      if (list.length === 1 && maskList?.length === 1) picked.set(list[0]!, maskList[0]);
    }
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
