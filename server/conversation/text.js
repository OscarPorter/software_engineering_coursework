/**
 * Ways of reading the visitor's words.
 *
 * Everything here is a pure function of its input: nothing is read from or
 * written to the outside.
 */

/** The shortest word that may match despite a slip of the finger. */
const MINIMUM_FUZZY_LENGTH = 5;

/** From this length, two slips of the finger are forgiven. */
const LONG_WORD_LENGTH = 9;

/**
 * Turns what the visitor wrote into the words the matcher compares.
 *
 * Text is lower-cased, apostrophes are dropped so that "don't" and "dont" agree,
 * and everything else that is not a letter or digit becomes a space. The result
 * is padded with a space at each end, so every word, including the first and the
 * last, can be matched with a space on both sides.
 *
 * @param {unknown} text - What the visitor typed or clicked.
 * @returns {string} For example `" why only primary colours "`.
 */
export function normalise(text) {
  const source = typeof text === "string" ? text : String(text ?? "");
  const words = source
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  return ` ${words} `;
}

/**
 * The words of a message prepared by {@link normalise}.
 *
 * @param {string} message - A padded, lower-case message.
 * @returns {string[]} Its words, in order. Empty for an empty message.
 */
export function wordsOf(message) {
  const trimmed = message.trim();
  return trimmed === "" ? [] : trimmed.split(" ");
}

/**
 * The singular forms that a plural word might stand for: "colours" gives
 * "colour", and "cities" gives "city".
 *
 * Only words long enough for the ending to mean something are considered.
 *
 * @param {string} word - A single lower-case word.
 * @returns {string[]} The possible singular forms, possibly none.
 */
export function singularForms(word) {
  if (word.length < MINIMUM_FUZZY_LENGTH) return [];
  if (word.endsWith("ies")) return [`${word.slice(0, -3)}y`];
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) {
    return [word.slice(0, -1)];
  }
  return [];
}

/**
 * The smallest number of single-letter changes that turn one word into another.
 * A change is an insertion, a deletion, a replacement, or two adjacent letters
 * swapping places (a slip of the finger on a keyboard).
 *
 * @param {string} left - The first word.
 * @param {string} right - The second word.
 * @param {number} limit - Stop counting above this distance.
 * @returns {number} The distance, or `limit + 1` if it is above the limit.
 */
export function editDistance(left, right, limit = Number.MAX_SAFE_INTEGER) {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;

  /** @type {number[][]} Distances between the beginnings of the words. */
  const rows = Array.from({ length: left.length + 1 }, (_, i) => {
    const row = new Array(right.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= right.length; j += 1) rows[0][j] = j;

  for (let i = 1; i <= left.length; i += 1) {
    let rowMinimum = rows[i][0];

    for (let j = 1; j <= right.length; j += 1) {
      const substitution = left[i - 1] === right[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + substitution,
      );

      const swappedNeighbours =
        i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1];
      if (swappedNeighbours) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }

      rowMinimum = Math.min(rowMinimum, rows[i][j]);
    }

    // Nothing in this row can get smaller, so the distance is already too big.
    if (rowMinimum > limit) return limit + 1;
  }

  return rows[left.length][right.length];
}

/**
 * How many slips of the finger are forgiven for a word of this length. Short
 * words are not forgiven any: too many words are one letter apart.
 *
 * @param {string} word - The word the visitor wrote.
 * @returns {number} 0, 1 or 2.
 */
export function typoTolerance(word) {
  if (word.length >= LONG_WORD_LENGTH) return 2;
  return word.length >= MINIMUM_FUZZY_LENGTH ? 1 : 0;
}

/**
 * Whether a word could be a keyword with a slip of the finger in it.
 *
 * @param {string} word - The word the visitor wrote.
 * @param {string} keyword - The keyword it is compared with.
 * @returns {boolean} True if the two are close enough.
 */
export function isTypoOf(word, keyword) {
  const tolerance = typoTolerance(word);
  if (tolerance === 0 || Math.abs(word.length - keyword.length) > tolerance) return false;

  return editDistance(word, keyword, tolerance) <= tolerance;
}
