import { canonicalDeckId, canonicalDeckName } from "@/data/deck-aliases";
import { treatmentsFor } from "@/data/treatments";
import { deckNameIsLost } from "@/lib/deck-scope";
import { artIdsOf } from "@/lib/group";
import { cleanDeckName, normalizeKey, slug, stripExt } from "@/lib/names";
import { artsOf, defaultBackId, hasToneChoice, resolveBackOverride, type ArtQty, type SavedCard } from "@/lib/selection";
import { isDeluxeEdition, type SavedDeck } from "@/lib/storage";
import type { ArtTone, DeckCard, DeckCatalogue, Edition, PrintType } from "@/lib/types";
import { validId, type FoilMode } from "@/lib/xml";

/**
 * Read a BeeLine print-order XML back into a deck the builder can open.
 *
 * `buildXml` writes one `<order>`: fronts and backs keyed by slot, the deck back, and a `<printabee>`
 * block with the deck, print type, treatment, and (since v0.1.45) `<foilmode>`. Older files put the mode
 * in `<foil>` as foil / nonfoil / partial, or only the true/false flag (true means foil; false means
 * nonfoil, or partial when the print type is partial foil).
 */

const MAX_XML_CHARS = 2_000_000;
const MAX_CARDS = 5_000;
const SUMMARY_NAMES = 12;
const MISS_NAMES = 8;

export type ParsedOrderCard = { id: string; name: string };

export type ParsedOrder = {
  quantity: number;
  deck: string;
  printType: PrintType;
  treatment: string | null;
  /** Null when the file doesn't say, and the deck still needs a Foil / Non-foil pick. */
  foilMode: FoilMode | null;
  cardback: string;
  slots: { front: ParsedOrderCard; back: ParsedOrderCard | null }[];
};

export type XmlImport = { deck: SavedDeck; notice: string | null };

type Miss = { role: "front" | "back"; id: string; name: string };
type FaceHit = { card: DeckCard; face: 0 | 1 };
type RawPair = { art: string; qty: number; backId: string | null; backName: string | null };
type Ranked = { catalogue: DeckCatalogue; edition: Edition; score: number; back: boolean };

/** The order inside a BeeLine XML file. Throws a message the home page can show as-is. */
export function parsePrintOrder(xml: string): ParsedOrder {
  if (xml.length > MAX_XML_CHARS) throw new Error("That XML file is too large to import.");
  const text = prepare(xml);
  const printabee = block(text, "printabee");
  if (printabee === null) {
    throw new Error("This XML has no BeeLine deck block, so it can't be matched to a deck. Export it from BeeLine and try that file.");
  }
  const deck = (child(printabee, "deck") ?? "").trim();
  if (!deck) throw new Error("This XML doesn't name a deck.");
  if (deck.length > 200) throw new Error("This XML's deck name is too long to import.");
  const rawType = (child(printabee, "printType") ?? "").trim().toLowerCase();
  if (rawType !== "standard" && rawType !== "partial_foil") {
    throw new Error(
      rawType
        ? `This XML's print type is “${rawType.slice(0, 40)}”. BeeLine knows standard and partial foil.`
        : "This XML doesn't say whether the order is standard or partial foil.",
    );
  }
  const printType: PrintType = rawType;
  const frontsBlock = block(text, "fronts");
  if (frontsBlock === null) throw new Error("This XML has no card fronts to import.");
  const fronts = readCards(frontsBlock, "front");
  if (!fronts.length) throw new Error("This XML has no card fronts to import.");
  const backs = readCards(block(text, "backs") ?? "", "back");
  const cardback = readId(child(text, "cardback"), "card back");
  const treatment = cleanTreatment(child(printabee, "treatment"));
  const details = block(text, "details") ?? "";
  const slots = assembleSlots(fronts, backs, details);
  return { quantity: slots.length, deck, printType, treatment, foilMode: readFoilMode(child(details, "foil"), child(printabee, "foilmode"), printType), cardback, slots };
}

/**
 * A saved-deck draft of this order, opened against the loaded edition whose files it uses.
 * A paid edition that isn't unlocked, a file that isn't BeeLine XML, and an order whose cards match
 * two editions equally are errors. Cards whose file ids aren't in the chosen edition are left out
 * and named in `notice`.
 */
export function importPrintOrder(xml: string, catalogues: readonly DeckCatalogue[], options?: { id?: string; now?: Date }): XmlImport {
  const order = parsePrintOrder(xml);
  const located = locateOrder(order, catalogues);
  const built = buildDraft(order, located.catalogue, located.edition, options);
  const renamed = catalogueMatches(located.catalogue, order.deck) ? null : `This file says “${order.deck}”. The cards match ${located.catalogue.name}, so it was opened as that deck.`;
  return { deck: built.deck, notice: joinNotes([renamed, built.notice]) };
}

function prepare(xml: string): string {
  if (xml.includes("\0")) throw new Error("That file isn't a BeeLine print-order XML file.");
  const text = xml.replace(/^\uFEFF/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<\?[\s\S]*?\?>/g, "").trim();
  if (!/<order\b/.test(text) || !/<\/order>/.test(text)) throw new Error("That file isn't a BeeLine print-order XML file.");
  if ((text.match(/<order\b/g) ?? []).length !== 1 || (text.match(/<\/order>/g) ?? []).length !== 1) {
    throw new Error("This file has more than one print order. Import each order as its own XML file.");
  }
  return text;
}

function block(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match ? (match[1] ?? "") : null;
}

function child(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml);
  if (!match) return null;
  return unescapeXml(match[1] ?? "").trim();
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (whole, digits: string) => fromCode(whole, Number(digits)))
    .replace(/&#x([0-9a-f]+);/gi, (whole, hex: string) => fromCode(whole, Number.parseInt(hex, 16)))
    .replace(/&amp;/g, "&");
}

function fromCode(whole: string, code: number): string {
  return Number.isInteger(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
}

function readId(value: string | null, what: string): string {
  const id = (value ?? "").trim();
  if (!validId(id)) throw new Error(id ? `This XML has a ${what} BeeLine can't use (“${id.slice(0, 80)}”).` : `This XML has no ${what}.`);
  return id;
}

function readName(value: string | null, id: string): string {
  const name = (value ?? "").trim();
  if (name.includes("<") || name.includes(">")) throw new Error("This XML has a card name BeeLine can't read.");
  return name || id;
}

function cleanTreatment(value: string | null): string | null {
  const treatment = (value ?? "").trim();
  if (!treatment) return null;
  if (treatment.length > 200) throw new Error("This XML's treatment name is too long to import.");
  return treatment;
}

type TaggedCard = { id: string; name: string; slots: number[] };

function readCards(xml: string, side: "front" | "back"): TaggedCard[] {
  const cards: TaggedCard[] = [];
  for (const match of xml.matchAll(/<card\b[^>]*>([\s\S]*?)<\/card>/g)) {
    const body = match[1] ?? "";
    const id = readId(child(body, "id"), side === "front" ? "image id" : "back id");
    const slots = parseSlotList(child(body, "slots") ?? "");
    cards.push({ id, name: readName(child(body, "name"), id), slots });
  }
  return cards;
}

function parseSlotList(text: string): number[] {
  const parts = text.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
  if (!parts.length) throw new Error("A card in this XML has no slot numbers.");
  return parts.map((part) => {
    if (!/^\d{1,6}$/.test(part)) throw new Error(`A card in this XML has a slot number BeeLine doesn't understand (“${part.slice(0, 20)}”).`);
    const index = Number(part);
    if (index >= MAX_CARDS) throw new Error("This XML lists too many cards to import.");
    return index;
  });
}

function assembleSlots(fronts: TaggedCard[], backs: TaggedCard[], details: string): ParsedOrder["slots"] {
  const declared = child(details, "quantity");
  if (declared !== null && !/^\d+$/.test(declared)) throw new Error("This XML's quantity isn't a number.");
  const claimed = new Map<number, ParsedOrder["slots"][number]>();
  for (const card of fronts) {
    for (const index of card.slots) {
      if (claimed.has(index)) throw new Error(`Two fronts claim card ${index + 1}.`);
      claimed.set(index, { front: { id: card.id, name: card.name }, back: null });
    }
  }
  const quantity = claimed.size;
  if (!quantity) throw new Error("This XML has no card fronts to import.");
  if (quantity > MAX_CARDS) throw new Error("This XML lists too many cards to import.");
  if (declared !== null && Number(declared) !== quantity) {
    throw new Error(`This XML says it has ${declared} cards, but the fronts list ${quantity}.`);
  }
  for (let index = 0; index < quantity; index += 1) {
    if (!claimed.has(index)) throw new Error(`This XML skips a card (card ${index + 1} has no front).`);
  }
  for (const card of backs) {
    for (const index of card.slots) {
      const slot = claimed.get(index);
      if (!slot) throw new Error(`A back lists card ${index + 1}, which has no front.`);
      if (slot.back) throw new Error(`Two backs claim card ${index + 1}.`);
      slot.back = { id: card.id, name: card.name };
    }
  }
  return Array.from({ length: quantity }, (_, index) => claimed.get(index)!);
}

/**
 * `<foilmode>` wins when it is present. Otherwise `<foil>` may be the mode word (the first v0.1.45
 * builds) or the older true/false flag. That flag is false for both nonfoil and partial, so a partial
 * foil order with no mode word is partial.
 */
function readFoilMode(detailsFoil: string | null, foilmode: string | null, printType: PrintType): FoilMode | null {
  const mode = foilmode?.trim().toLowerCase() ?? "";
  if (mode === "foil" || mode === "nonfoil" || mode === "partial") return mode;
  const flag = detailsFoil?.trim().toLowerCase() ?? "";
  if (flag === "foil" || flag === "nonfoil" || flag === "partial") return flag;
  if (flag === "true") return "foil";
  if (flag === "false") return printType === "partial_foil" ? "partial" : "nonfoil";
  return null;
}

function catalogueMatches(catalogue: DeckCatalogue, deckName: string): boolean {
  const cleaned = cleanDeckName(deckName) || deckName.trim();
  const catalogueCleaned = cleanDeckName(catalogue.name) || catalogue.name.trim();
  const keys = new Set([normalizeKey(deckName), normalizeKey(cleaned), normalizeKey(canonicalDeckName(deckName)), normalizeKey(canonicalDeckName(cleaned))]);
  const catalogueKeys = new Set([
    normalizeKey(catalogue.name),
    normalizeKey(catalogueCleaned),
    normalizeKey(canonicalDeckName(catalogue.name)),
    normalizeKey(canonicalDeckName(catalogueCleaned)),
  ]);
  if ([...keys].some((key) => key && catalogueKeys.has(key))) return true;
  const ids = new Set([canonicalDeckId(slug(deckName)), canonicalDeckId(slug(cleaned)), slug(deckName), slug(cleaned)]);
  return ids.has(catalogue.id) || ids.has(canonicalDeckId(catalogue.id)) || ids.has(canonicalDeckId(slug(catalogue.name)));
}

function locateOrder(order: ParsedOrder, catalogues: readonly DeckCatalogue[]): { catalogue: DeckCatalogue; edition: Edition } {
  const named = catalogues.filter((catalogue) => catalogueMatches(catalogue, order.deck));
  const pool = named.length ? named : catalogues;
  const ranked = rankEditions(pool, order);
  const winner = ranked[0];
  const runner = ranked[1];
  const tied = Boolean(winner && runner && runner.score === winner.score);
  // A named deck is explicit: any of its files is enough, and a renamed Drive id is left out later.
  // A file that doesn't name a loaded deck has to be mostly one edition, or it would open the wrong deck.
  const namedHit = named.length > 0 && winner && !tied;
  const clearMajority = Boolean(winner && !tied && winner.score * 2 >= order.slots.length && (!runner || winner.score >= runner.score * 2));
  if (winner && (namedHit || (!named.length && clearMajority))) return winner;
  if (winner && runner && (tied || (!named.length && winner.score * 2 >= order.slots.length))) {
    throw new Error(`${contested(winner, runner)} ${orderSummary(order)}`);
  }
  throw new Error(`${unlockLead(order, catalogues)} ${orderSummary(order)}`);
}

function rankEditions(catalogues: readonly DeckCatalogue[], order: ParsedOrder): Ranked[] {
  const ranked: Ranked[] = [];
  for (const catalogue of catalogues) {
    for (const edition of catalogue.editions) {
      if (edition.printType !== order.printType) continue;
      const ids = artIdsOf(edition);
      let score = 0;
      for (const slot of order.slots) if (ids.has(slot.front.id)) score += 1;
      if (score > 0) ranked.push({ catalogue, edition, score, back: ids.has(order.cardback) });
    }
  }
  ranked.sort((a, b) => b.score - a.score || Number(b.back) - Number(a.back));
  return ranked;
}

function contested(winner: Ranked, runner: Ranked): string {
  const how = winner.score === runner.score ? "equally" : "too closely";
  return `These card files match ${winner.catalogue.name} ${winner.edition.name} and ${runner.catalogue.name} ${runner.edition.name} ${how}, so nothing was opened.`;
}

function unlockLead(order: ParsedOrder, catalogues: readonly DeckCatalogue[]): string {
  const printLabel = order.printType === "partial_foil" ? "Partial Foil" : "Deluxe";
  if (deckNameIsLost(order.deck)) {
    return `This order is named “${order.deck}”, which doesn't say which deck it is, and its card files don't match a loaded ${printLabel} edition. Unlock that deck's ${printLabel} folder, then import this file again.`;
  }
  const named = catalogues.filter((catalogue) => catalogueMatches(catalogue, order.deck));
  if (!named.length) {
    return `No deck named “${order.deck}” is loaded. Unlock that deck's ${printLabel} folder on this device, then import this file again.`;
  }
  const name = named.length === 1 ? named[0]!.name : order.deck;
  const loaded = named.flatMap((catalogue) => catalogue.editions.filter((edition) => edition.printType === order.printType));
  if (order.printType === "partial_foil") {
    if (!loaded.length) return `Unlock the ${name} Partial Foil folder on this device to open this order. That edition isn't loaded.`;
    return `The ${name} Partial Foil edition is unlocked, but none of these card files match it. The Drive files may have been updated. Unlock the folder again to refresh them, then import this file again.`;
  }
  const free = loaded.filter((edition) => !isDeluxeEdition(edition) && edition.origin !== "unlocked" && !edition.packHash);
  const paid = loaded.filter((edition) => isDeluxeEdition(edition) || edition.origin === "unlocked" || Boolean(edition.packHash));
  if (free.length && !paid.length) {
    return `Unlock the ${name} Deluxe folder on this device to open this order. The Standard edition is already loaded, and none of these card files are in it.`;
  }
  if (!loaded.length) return `Unlock the ${name} folder (Foil / Non-Foil) on this device to open this order. That edition isn't loaded.`;
  return `None of these card files match the ${name} edition loaded on this device. The Drive files may have been updated. Unlock the folder again to refresh them, then import this file again.`;
}

function orderSummary(order: ParsedOrder): string {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const slot of order.slots) {
    const name = stripExt(slot.front.name).trim() || slot.front.id;
    if (seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  const shown = names.slice(0, SUMMARY_NAMES);
  const rest = names.length - shown.length;
  const list = rest > 0 ? `${shown.join(", ")}, and ${rest} more` : shown.join(", ");
  const print = order.printType === "partial_foil" ? "Partial Foil" : "Foil / Non-Foil";
  const foil = order.foilMode === "foil" ? "Foil" : order.foilMode === "nonfoil" ? "Non-foil" : order.foilMode === "partial" ? "Partial foil" : "";
  const bits = [`${order.quantity} ${order.quantity === 1 ? "card" : "cards"}`, order.deck, print];
  if (foil) bits.push(foil);
  if (order.treatment) bits.push(order.treatment);
  return `This file has ${bits.join(" · ")}. Cards: ${list}.`;
}

type Built = { deck: SavedDeck; notice: string | null };

function buildDraft(order: ParsedOrder, catalogue: DeckCatalogue, edition: Edition, options?: { id?: string; now?: Date }): Built {
  const index = indexFaces(edition);
  const ambiguous: string[] = [];
  const seenAmbiguous = new Set<string>();
  const misses: Miss[] = [];
  const events = new Map<string, Array<{ kind: "front"; art: string; backId: string | null; backName: string | null } | { kind: "promoted"; art: string; name: string }>>();
  for (const slot of order.slots) {
    const hits = index.get(slot.front.id) ?? [];
    const fronts = hits.filter((hit) => hit.face === 0);
    const backs = hits.filter((hit) => hit.face === 1);
    if (fronts.length) {
      const card = fronts[0]!.card;
      if (fronts.length > 1 && !seenAmbiguous.has(slot.front.id)) {
        seenAmbiguous.add(slot.front.id);
        ambiguous.push(`“${slot.front.name}” is the art of more than one card (${fronts.map((hit) => hit.card.name).join(", ")}). It was added to ${card.name}.`);
      }
      pushEvent(events, card.id, { kind: "front", art: slot.front.id, backId: slot.back?.id ?? null, backName: slot.back?.name ?? null });
      continue;
    }
    if (backs.length) {
      pushEvent(events, backs[0]!.card.id, { kind: "promoted", art: slot.front.id, name: slot.front.name });
      continue;
    }
    misses.push({ role: "front", id: slot.front.id, name: slot.front.name });
  }

  const cardBacks: Record<string, string> = {};
  const cards: SavedCard[] = [];
  const notes: string[] = [];
  let printFlip = false;
  for (const card of edition.cards) {
    const cardEvents = events.get(card.id);
    if (!cardEvents?.length) continue;
    const { pairs, promoted, stray, mismatch } = pairsFromEvents(cardEvents);
    if (promoted) printFlip = true;
    if (mismatch) notes.push(`A back of ${card.name} in this file doesn't line up with its fronts, so that count may be short.`);
    for (const strayEvent of stray) misses.push({ role: "front", id: strayEvent.art, name: strayEvent.name });
    if (!pairs.length) continue;
    const made = materialize(edition, card, pairs, order.cardback, misses, notes);
    if (!made.pairs.length) continue;
    cards.push({ cardId: card.id, locked: false, pairs: made.pairs });
    if (made.override) cardBacks[card.id] = made.override;
  }
  if (!cards.length) {
    throw new Error(`None of these card files could be placed on ${catalogue.name} ${edition.name}, so nothing was opened. ${joinNotes([describeMisses(misses, "front"), orderSummary(order)])}`);
  }

  const cardbackKnown = edition.backs.some((back) => back.id === order.cardback);
  const cardbackId = cardbackKnown ? order.cardback : (edition.backs[0]?.id ?? null);
  if (!cardbackKnown) {
    const fallback = edition.backs[0];
    notes.push(fallback ? `The card back in the file (${order.cardback}) isn't in this edition, so “${fallback.name}” is used instead.` : `The card back in the file (${order.cardback}) isn't in this edition, and this edition has no card back yet.`);
  }
  const treatment = knownTreatment(order, edition, notes);
  const foilChoice = foilChoiceFor(order, edition, notes);
  const tone = inferTone(edition, cards);
  const deck: SavedDeck = {
    id: options?.id ?? crypto.randomUUID(),
    name: `${catalogue.name} · ${edition.name}`,
    deckId: catalogue.id,
    deckName: catalogue.name,
    editionId: edition.sourceId ?? edition.id,
    editionName: edition.name,
    ...(edition.packHash ? { packHash: edition.packHash } : {}),
    printType: edition.printType,
    treatment,
    ...(foilChoice ? { foilChoice } : {}),
    cardbackId,
    printFlipBacksAsFronts: printFlip,
    ...(tone ? { tone } : {}),
    ...(Object.keys(cardBacks).length ? { cardBacks } : {}),
    cards,
    updatedAt: (options?.now ?? new Date()).toISOString(),
  };
  return { deck, notice: joinNotes([...ambiguous, ...notes, describeMisses(misses, "front"), describeMisses(misses, "back")]) };
}

function pushEvent<T>(events: Map<string, T[]>, cardId: string, event: T) {
  const list = events.get(cardId);
  if (list) list.push(event);
  else events.set(cardId, [event]);
}

function indexFaces(edition: Edition): Map<string, FaceHit[]> {
  const index = new Map<string, FaceHit[]>();
  for (const card of edition.cards) {
    card.faces.forEach((face, faceIndex) => {
      if (faceIndex > 1) return;
      for (const art of artsOf(face)) {
        const hit: FaceHit = { card, face: faceIndex === 1 ? 1 : 0 };
        const list = index.get(art.id);
        if (list) list.push(hit);
        else index.set(art.id, [hit]);
      }
    });
  }
  return index;
}

function pairsFromEvents(events: Array<{ kind: "front"; art: string; backId: string | null; backName: string | null } | { kind: "promoted"; art: string; name: string }>): {
  pairs: RawPair[];
  promoted: boolean;
  stray: { art: string; name: string }[];
  mismatch: boolean;
} {
  const pairs: RawPair[] = [];
  const stray: { art: string; name: string }[] = [];
  let open: RawPair | null = null;
  let promotedArt: string | null = null;
  let promotedCount = 0;
  let promoted = false;
  let mismatch = false;
  const flush = () => {
    if (!open) return;
    if (promotedArt) {
      if (!open.backId) open.backId = promotedArt;
      promoted = true;
      if (promotedCount !== open.qty) mismatch = true;
    }
    pairs.push(open);
    open = null;
    promotedArt = null;
    promotedCount = 0;
  };
  for (const event of events) {
    if (event.kind === "promoted") {
      if (!open || (promotedArt && promotedArt !== event.art)) {
        stray.push({ art: event.art, name: event.name });
        continue;
      }
      promotedArt = event.art;
      promotedCount += 1;
      continue;
    }
    if (open && promotedCount === 0 && open.art === event.art && open.backId === event.backId) {
      open.qty += 1;
      continue;
    }
    flush();
    open = { art: event.art, qty: 1, backId: event.backId, backName: event.backName };
  }
  flush();
  return { pairs, promoted, stray, mismatch };
}

function backKind(edition: Edition, card: DeckCard, backId: string | null, cardbackId: string): "none" | "face" | "override" | "deck" | "unknown" {
  if (!backId) return "none";
  const face = card.faces[1];
  if (face && artsOf(face).some((art) => art.id === backId)) return "face";
  const option = resolveBackOverride(edition, card.id, backId);
  if (option) {
    if (!face && backId === cardbackId && option.kind === "cardback") return "deck";
    return "override";
  }
  if (!face && backId === cardbackId) return "deck";
  return "unknown";
}

function materialize(edition: Edition, card: DeckCard, raw: RawPair[], cardbackId: string, misses: Miss[], notes: string[]): { pairs: ArtQty[]; override: string | null } {
  const classified = raw.map((pair) => ({ ...pair, kind: backKind(edition, card, pair.backId, cardbackId) }));
  const overrideIds = [...new Set(classified.flatMap((pair) => (pair.kind === "override" && pair.backId ? [pair.backId] : [])))];
  const override = overrideIds.length === 1 && classified.every((pair) => pair.kind === "override") ? overrideIds[0]! : null;
  const faceBack = defaultBackId(card);
  let notedMissing = false;
  const pairs = classified.map((pair) => {
    if (pair.kind === "face" && pair.backId) return { art: pair.art, qty: pair.qty, back: pair.backId };
    if (override && pair.kind === "override") return { art: pair.art, qty: pair.qty, ...(faceBack ? { back: faceBack } : {}) };
    if ((pair.kind === "override" || pair.kind === "unknown") && pair.backId) {
      misses.push({ role: "back", id: pair.backId, name: pair.backName || pair.backId });
      return { art: pair.art, qty: pair.qty, ...(faceBack ? { back: faceBack } : {}) };
    }
    if (pair.kind === "none" && card.faces[1] && faceBack && !notedMissing) {
      notedMissing = true;
      notes.push(`${card.name} had no back in the file, so its own back face is used.`);
    }
    if (card.faces[1] && faceBack) return { art: pair.art, qty: pair.qty, back: faceBack };
    return { art: pair.art, qty: pair.qty };
  });
  return { pairs, override };
}

function knownTreatment(order: ParsedOrder, edition: Edition, notes: string[]): string | null {
  if (!order.treatment) return null;
  if (treatmentsFor(edition.printType).some((item) => item.name === order.treatment)) return order.treatment;
  notes.push(`The treatment “${order.treatment}” isn't one BeeLine offers for this edition, so it wasn't kept.`);
  return null;
}

function foilChoiceFor(order: ParsedOrder, edition: Edition, notes: string[]): "foil" | "nonfoil" | undefined {
  if (edition.printType === "partial_foil") return undefined;
  if (order.foilMode === "foil" || order.foilMode === "nonfoil") return order.foilMode;
  if (order.foilMode === "partial") notes.push("This order's foil mode is partial, which BeeLine uses for Partial Foil. Pick Foil or Non-foil in Export XML before downloading.");
  else notes.push("This order doesn't say Foil or Non-foil. Pick one in Export XML before downloading.");
  return undefined;
}

function inferTone(edition: Edition, cards: SavedCard[]): ArtTone | undefined {
  if (!hasToneChoice(edition)) return undefined;
  const byId = new Map(edition.cards.map((card) => [card.id, card]));
  let color = false;
  let bw = false;
  for (const row of cards) {
    const card = byId.get(row.cardId);
    if (!card) continue;
    for (const pair of row.pairs) {
      const front = artsOf(card.faces[0]!).find((art) => art.id === pair.art);
      const back = card.faces[1] && pair.back ? artsOf(card.faces[1]).find((art) => art.id === pair.back) : undefined;
      if (front?.tone === "color" || back?.tone === "color") color = true;
      if (front?.tone === "bw" || back?.tone === "bw") bw = true;
    }
  }
  if (bw && !color) return "bw";
  if (color && !bw) return "color";
  return undefined;
}

function describeMisses(misses: Miss[], role: "front" | "back"): string | null {
  const grouped = new Map<string, { id: string; name: string; count: number }>();
  for (const miss of misses) {
    if (miss.role !== role) continue;
    const current = grouped.get(miss.id);
    if (current) current.count += 1;
    else grouped.set(miss.id, { id: miss.id, name: stripExt(miss.name).trim() || miss.id, count: 1 });
  }
  const items = [...grouped.values()];
  if (!items.length) return null;
  const shown = items.slice(0, MISS_NAMES).map((item) => `${item.name} (${item.id})${item.count > 1 ? ` ×${item.count}` : ""}`);
  const more = items.length > MISS_NAMES ? `, and ${items.length - MISS_NAMES} more` : "";
  const list = `${shown.join(", ")}${more}`;
  if (role === "front") {
    return `${items.length} ${items.length === 1 ? "card file isn't" : "card files aren't"} in this edition, so ${items.length === 1 ? "it was" : "they were"} left out: ${list}.`;
  }
  return `${items.length} ${items.length === 1 ? "back isn't" : "backs aren't"} in this edition, so the card's own back was used: ${list}.`;
}

function joinNotes(parts: Array<string | null | undefined>): string | null {
  const text = parts.filter((part): part is string => Boolean(part && part.trim())).join(" ");
  return text || null;
}
