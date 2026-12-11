import type { PrintType } from "@/lib/types";
import type { FoilMode } from "@/lib/xml";

/**
 * The foil mode an export writes as <foilmode>.
 *
 * "Standard" and "Ultimate/Deluxe" are BeeLine's Foil / Non-Foil editions: the free Standard edition and
 * the unlocked Deluxe edition (both printType "standard", Deluxe being a normal print). For those the
 * person must pick Foil or Non-foil, and the export is blocked until they do. Every other edition is a
 * Partial Foil edition (printType "partial_foil") and is always "partial".
 */
export type FoilChoice = "foil" | "nonfoil";

export const FOIL_CHOICE_PROMPT = "Choose Foil or Non-foil for this Standard / Deluxe deck before exporting.";

export function needsFoilChoice(printType: PrintType): boolean {
  return printType !== "partial_foil";
}

/** The mode to write, or null when a Standard / Deluxe deck has no choice yet (the export must be blocked). */
export function foilModeFor(printType: PrintType, choice: FoilChoice | null | undefined): FoilMode | null {
  if (!needsFoilChoice(printType)) return "partial";
  return choice === "foil" || choice === "nonfoil" ? choice : null;
}

export function isFoilChoice(value: unknown): value is FoilChoice {
  return value === "foil" || value === "nonfoil";
}
