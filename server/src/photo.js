// Pregătirea pozelor de dovadă înainte de salvare: pozele aprobate sunt publice.
import sharp from "sharp";
import { httpError } from "./lib.js";

const MAX_SIDE = 2048;

/**
 * Recodează poza ca JPEG fără metadate (EXIF poate conține coordonatele GPS și modelul telefonului).
 * Orientarea din EXIF e aplicată întâi pe pixeli, ca poza să nu iasă rotită.
 */
export async function cleanPhoto(buffer) {
  try {
    return await sharp(buffer)
      .rotate()
      .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    throw httpError(400, "That file isn't a photo we can read. Try a JPG or PNG.");
  }
}
