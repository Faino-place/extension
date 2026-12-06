// The comparison form of a keyword. Kept apart from concepts.js so the panel can compare keywords
// without loading the taggers and word lists.

/** Canonical comparison form; aliases are explicit, never guessed from initials. */
export function normalizeConceptName(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[‐-―−_-]+/gu, ' ')
    .replace(/[’']/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}
