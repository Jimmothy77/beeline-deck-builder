import type { ArtFile } from "@/lib/types";

/**
 * The short label under an art tile in the picker, saying where the file comes from so two tiles with the same
 * card name can be told apart: Color or Black and White for a print set, Alternate Art for an Alt folder, Extras for
 * any other Extras folder. The deck's own file has none (it is marked In deck instead).
 */
export function artSourceLabel(art: Pick<ArtFile, "tone" | "source">): string | null {
  if (art.tone === "color") return "Color";
  if (art.tone === "bw") return "Black and White";
  if (art.source === "alternate") return "Alternate Art";
  if (art.source === "extras") return "Extras";
  return null;
}
