import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ContentError, loadContent } from "../conversation/knowledge.js";
import { PERSONA, TOPICS } from "./fixtures/content.js";

/** A fresh copy of sound content, for a test to break in one place. */
function soundContent() {
  return structuredClone({ persona: PERSONA, topics: TOPICS });
}

/**
 * The problems the server would report for some content.
 *
 * @param {object} content - What `loadContent` would read.
 * @returns {string[]} The problems. Empty when the content is sound.
 */
function problemsWith(content) {
  try {
    loadContent(content);
    return [];
  } catch (error) {
    if (error instanceof ContentError) return error.issues;
    throw error;
  }
}

describe("the content checker", () => {
  const broken = [
    ["a topic without an id", (c) => delete c.topics[0].id, "A topic has no id"],
    [
      "a topic id used twice",
      (c) => c.topics.push(structuredClone(c.topics[0])),
      "this id is used twice",
    ],
    [
      "a topic named after a reply of the server's own",
      (c) => (c.topics[0].id = "fallback"),
      "kept for the server's own use",
    ],
    [
      "a keyword with a capital letter",
      (c) => (c.topics[0].keywords.Stijl = 3),
      "must be lower-case words",
    ],
    [
      "a keyword with a negative weight",
      (c) => (c.topics[0].keywords.stijl = -1),
      "not zero or a positive number",
    ],
    [
      "a topic without keywords",
      (c) => delete c.topics[0].keywords,
      'topic "greeting" has no keywords',
    ],
    [
      "an entry with a single reply",
      (c) => (c.topics[0].entries[0].variants = [["Only one."]]),
      "at least 2 variants",
    ],
    [
      "a reply split into too many lines",
      (c) => (c.topics[0].entries[0].variants[0] = Array(7).fill("line")),
      "each variant is a list of 1 to 6 lines",
    ],
    [
      "a reply with an empty line",
      (c) =>
        (c.topics[0].entries[0].variants = [
          ["", "line"],
          ["a", "b"],
        ]),
      "each variant is a list of 1 to 6 lines",
    ],
    [
      "a suggestion that leads to a topic that does not exist",
      (c) => (c.topics[0].entries[0].chips[0].topic = "nope"),
      'leads to topic "nope", which does not exist',
    ],
    [
      "a suggestion that leads to an entry that does not exist",
      (c) => (c.topics[0].entries[0].chips[0] = { label: "x", topic: "colour", entry: "nope" }),
      'leads to entry "nope"',
    ],
    [
      "a suggestion that both continues and names a topic",
      (c) => (c.topics[0].entries[0].chips[0] = { label: "x", continue: true, topic: "colour" }),
      "cannot also name a topic",
    ],
    [
      "a suggestion without a label",
      (c) => (c.topics[0].entries[0].chips[0] = { topic: "colour" }),
      "has no label",
    ],
    [
      "a topic that offers too few suggestions",
      (c) => (c.topics[0].entries[0].chips = [{ label: "Only one", topic: "colour" }]),
      "at least 2 suggested questions",
    ],
    [
      "an entry that waits for a topic that does not exist",
      (c) => (c.topics[0].entries[0].requires = ["nope"]),
      'requires topic "nope"',
    ],
    [
      "an entry that waits for its own topic",
      (c) => (c.topics[0].entries[0].requires = ["greeting"]),
      "cannot require its own topic",
    ],
    [
      "a source without an address",
      (c) => (c.topics[0].sources = [{ title: "Somewhere" }]),
      "needs a title and a web address",
    ],
    [
      "a clarification that does not name both candidates",
      (c) => (c.persona.clarification.replies = ["Which?"]),
      '"{first}" and "{second}"',
    ],
    [
      "too few questions to suggest",
      (c) => (c.persona.suggestions = c.persona.suggestions.slice(0, 2)),
      "at least 3 suggestions",
    ],
    [
      "a suggested question that only says to continue",
      (c) => (c.persona.suggestions[0] = { label: "More", continue: true }),
      "must lead to a topic",
    ],
    [
      "a suggested question that leads nowhere",
      (c) => (c.persona.suggestions[0] = { label: "A question" }),
      "must lead to a topic",
    ],
    [
      "an opening suggestion that leads nowhere",
      (c) => (c.persona.opening[0] = { label: "A question" }),
      "must lead to a topic",
    ],
    [
      "continuation words with a capital letter",
      (c) => (c.persona.continuation.words = ["More"]),
      '"words" must be a non-empty list of lower-case',
    ],
  ];

  for (const [description, breakIt, expected] of broken) {
    test(`reports ${description}`, () => {
      const content = soundContent();
      breakIt(content);

      const problems = problemsWith(content);

      assert.equal(problems.length > 0, true, "no problem was reported");
      assert.ok(
        problems.some((problem) => problem.includes(expected)),
        `expected a problem containing "${expected}", got:\n${problems.join("\n")}`,
      );
    });
  }

  test("reports sound content as sound", () => {
    assert.deepEqual(problemsWith(soundContent()), []);
  });

  test("reports every problem at once, not one at a time", () => {
    const content = soundContent();
    content.topics[0].keywords.Stijl = 3;
    content.topics[1].entries[0].chips = [];

    assert.equal(problemsWith(content).length, 2);
  });

  test("refuses to start with no topics at all", () => {
    assert.deepEqual(problemsWith({ persona: PERSONA, topics: [] }), ["There are no topics."]);
  });

  test("names the entry and the line in its message", () => {
    const content = soundContent();
    content.topics[2].entries[1].chips[0].topic = "missing";

    const [problem] = problemsWith(content);

    assert.match(problem, /topic "deStijl", entry "diagonal", suggestion 1/);
    assert.match(problem, /"missing"/);
  });
});
