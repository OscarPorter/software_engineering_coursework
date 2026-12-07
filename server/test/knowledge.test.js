import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ContentError, loadContent } from "../conversation/knowledge.js";

/**
 * How the loader reads a folder of topic files, which no other test reaches:
 * the others pass their topics as objects. This is the branch the server
 * itself takes whenever it starts.
 */

/** A folder of topic files, made by the test. */
let folder;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "mondrian-topics-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** A persona whose suggestions name only the topics this file holds. */
const PERSONA = {
  fallback: { layout: "home", replies: ["I cannot speak of that."] },
  clarification: { layout: "home", replies: ["{first}, or {second}?"] },
  suggestions: [
    { label: "The first?", topic: "first" },
    { label: "The second?", topic: "second" },
    { label: "Colour?", topic: "colour" },
  ],
  opening: [{ label: "The first?", topic: "first" }],
  continuation: { phrases: ["tell me more"], words: ["more"], fillers: ["tell", "me"] },
};

/** A topic, sound enough for the checker. */
const topic = (id) => ({
  id,
  title: id,
  layout: "home",
  keywords: { [id]: 3 },
  sources: [{ title: "Somewhere", url: "https://example.com/somewhere" }],
  entries: [
    {
      id: "one",
      variants: [["A line."], ["Another line."]],
      chips: [
        { label: "Colour", topic: "colour" },
        { label: "Tell me more", continue: true },
      ],
    },
  ],
});

/**
 * The problems the loader reports for the test's folder, or none.
 *
 * @returns {string[]} The problems.
 */
function problemsWithFolder() {
  try {
    loadContent({ persona: PERSONA, topicsDirectory: folder });
    return [];
  } catch (error) {
    if (error instanceof ContentError) return error.issues;
    throw error;
  }
}

describe("reading the topic files", () => {
  test("a file that is not valid JSON stops the load and names the file", () => {
    writeFileSync(join(folder, "a-broken.json"), "{ not json");

    const [problem] = problemsWithFolder();

    assert.ok(problem, "no problem was reported");
    assert.match(problem, /a-broken\.json is not valid JSON/);
  });

  test("a file that cannot be read stops the load, without being called JSON", () => {
    // A folder named like a .json file: the listing shows it, the reading refuses it.
    mkdirSync(join(folder, "a-folder.json"));

    const [problem] = problemsWithFolder();

    assert.ok(problem, "no problem was reported");
    assert.match(problem, /a-folder\.json could not be read/);
  });

  test("a folder that holds no topic stops the load", () => {
    const [problem] = problemsWithFolder();

    assert.ok(problem, "no problem was reported");
    assert.match(problem, /There are no topics\./);
  });

  test("loads the files in alphabetical order of file name", () => {
    // Written out of order, so that the loader's own sorting is what is tested.
    writeFileSync(join(folder, "b-second.json"), JSON.stringify(topic("second")));
    writeFileSync(join(folder, "a-first.json"), JSON.stringify(topic("first")));
    writeFileSync(join(folder, "c-colour.json"), JSON.stringify(topic("colour")));

    const content = loadContent({ persona: PERSONA, topicsDirectory: folder });

    assert.deepEqual([...content.topics.keys()], ["first", "second", "colour"]);
  });
});
