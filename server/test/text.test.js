import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  editDistance,
  isTypoOf,
  normalise,
  singularForms,
  typoTolerance,
  wordsOf,
} from "../conversation/text.js";

describe("normalise", () => {
  test("lower-cases the text and replaces punctuation with spaces", () => {
    assert.equal(normalise("Hello, Mondrian!"), " hello mondrian ");
  });

  test('drops apostrophes, so that "don\'t" and "dont" agree', () => {
    assert.equal(normalise("don't"), " dont ");
    assert.equal(normalise("don\u2019t"), " dont ");
  });

  test("leaves nothing to match in a message of only whitespace and punctuation", () => {
    assert.equal(normalise("   !? ").trim(), "");
    assert.deepEqual(wordsOf(normalise("   !? ")), []);
  });

  test("gives the words of a message in order", () => {
    assert.deepEqual(wordsOf(normalise("Why, only primary colours?")), [
      "why",
      "only",
      "primary",
      "colours",
    ]);
  });

  test("accepts any input without throwing", () => {
    for (const value of [undefined, null, 42, {}, []]) {
      assert.equal(typeof normalise(value), "string");
    }
  });
});

describe("plurals", () => {
  test("finds the singular behind a plural", () => {
    assert.deepEqual(singularForms("colours"), ["colour"]);
    assert.deepEqual(singularForms("cities"), ["city"]);
    assert.deepEqual(singularForms("mondriaans"), ["mondriaan"]);
  });

  test("leaves short words, and words that merely end in s, alone", () => {
    for (const word of ["his", "yes", "news", "class", "status"]) {
      assert.deepEqual(singularForms(word), [], word);
    }
  });
});

describe("editDistance", () => {
  test("is zero for the same word", () => {
    assert.equal(editDistance("colour", "colour"), 0);
  });

  test("counts a replaced letter as one change", () => {
    assert.equal(editDistance("colour", "coloor"), 1);
  });

  test("counts two swapped neighbours as one change", () => {
    assert.equal(editDistance("coluor", "colour"), 1);
  });

  test("counts an added or a missing letter as one change", () => {
    assert.equal(editDistance("colour", "colours"), 1);
    assert.equal(editDistance("colours", "colour"), 1);
  });

  test("stops counting above the limit", () => {
    assert.equal(editDistance("red", "blue", 1), 2);
  });
});

describe("isTypoOf", () => {
  test("forgives one slip of the finger in a word of five letters or more", () => {
    assert.equal(isTypoOf("coluor", "colour"), true);
    assert.equal(isTypoOf("victoryy", "victory"), true);
  });

  test("forgives two slips in a long word", () => {
    assert.equal(isTypoOf("broadwayy", "boradway"), true);
  });

  test("never matches a short word, because too many words are one letter apart", () => {
    assert.equal(isTypoOf("helo", "hello"), false);
    assert.equal(isTypoOf("red", "bed"), false);
  });

  test("does not forgive too many slips", () => {
    assert.equal(isTypoOf("colours", "color"), false);
  });

  test("forgives more in longer words", () => {
    assert.equal(typoTolerance("hi"), 0);
    assert.equal(typoTolerance("lines"), 1);
    assert.equal(typoTolerance("doesburg"), 1);
    assert.equal(typoTolerance("mondriaan"), 2);
  });
});
