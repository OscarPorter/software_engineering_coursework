import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { loadContent } from "../conversation/knowledge.js";
import { applyTurn, respond } from "../matcher.js";
import { PERSONA, TOPICS, newSession } from "./fixtures/content.js";

const content = loadContent({ persona: PERSONA, topics: TOPICS });

/** The first line of a turn. */
const firstLine = (turn) => turn.messages[0];

/** The labels of a turn's suggested questions. */
const labels = (turn) => turn.chips.map((chip) => chip.label);

/**
 * Plays one turn and records it, as the chat route does.
 *
 * @param {object} session - The conversation.
 * @param {string | object} input - What the visitor sends.
 * @returns {object} The turn.
 */
function ask(session, input) {
  const turn = respond(input, session, content);
  applyTurn(session, turn);
  return turn;
}

describe("choosing a topic from the visitor's words", () => {
  test("answers with the topic whose keywords weigh the most", () => {
    const turn = respond("What is De Stijl?", newSession(), content);

    assert.equal(turn.topic, "deStijl");
    assert.equal(turn.match.via, "keywords");
    assert.equal(turn.match.score, 3);
    assert.equal(turn.layout, "deStijl");
  });

  test("answers with the heaviest topic, even when a lighter one comes first", () => {
    // Colour comes before De Stijl in the content, but here weighs 3 against 6.
    const turn = respond("Doesburg, De Stijl, and colour", newSession(), content);

    assert.equal(turn.topic, "deStijl");
    assert.equal(turn.match.score, 6);
  });

  test("asks about the two heaviest topics, even when a lighter one comes first", () => {
    // Greeting weighs 2. Colour and De Stijl weigh 3 each.
    const turn = respond("hello colour stijl", newSession(), content);

    assert.equal(turn.topic, "clarify");
    assert.deepEqual(labels(turn), ["About Colour", "About De Stijl"]);
  });

  test("matches a keyword only as a whole word", () => {
    // "this" contains "hi", but it is not the greeting "hi".
    assert.equal(respond("What is this?", newSession(), content).topic, "fallback");
  });

  test("does not choose a topic on a weak keyword alone", () => {
    assert.equal(respond("Why?", newSession(), content).topic, "fallback");
  });

  test("counts a plural of a keyword for half its weight", () => {
    // Only "colour" itself is a keyword in the fixture.
    assert.equal(respond("colours", newSession(), content).match.score, 1.5);
  });

  test("counts a small misspelling for half the keyword's weight", () => {
    const turn = respond("coluor", newSession(), content);

    assert.equal(turn.topic, "colour");
    assert.equal(turn.match.score, 1.5);
  });

  test("does not match a word that is too different", () => {
    assert.equal(respond("rainbowz", newSession(), content).topic, "fallback");
  });

  test("asks which of two equally weighted topics was meant", () => {
    const session = newSession();
    const turn = ask(session, "hello");

    assert.equal(turn.topic, "clarify");
    assert.equal(turn.match.via, "clarify");
    assert.equal(firstLine(turn), "Greeting, or Ties?");
    assert.deepEqual(turn.chips, [
      { label: "About Greeting", topic: "greeting" },
      { label: "About Ties", topic: "ties" },
    ]);
    // Asking for clarification is not something to continue from.
    assert.equal(session.lastTopic, null);
  });

  test("follows the visitor's answer to a clarification", () => {
    const session = newSession();
    ask(session, "hello");

    const turn = ask(session, { text: "About Ties", intent: { topic: "ties" } });

    assert.equal(turn.topic, "ties");
    assert.equal(firstLine(turn), "A tie.");
  });
});

describe("a chosen suggestion", () => {
  test("is followed without any guessing", () => {
    const turn = respond(
      { text: "x", intent: { topic: "deStijl", entry: "afterwards" } },
      newSession(),
      content,
    );

    assert.equal(turn.topic, "deStijl");
    assert.equal(turn.entry, "afterwards");
    assert.equal(turn.match.via, "intent");
  });

  test("picks an entry when it names only a topic", () => {
    const turn = respond({ text: "x", intent: { topic: "deStijl" } }, newSession(), content);

    assert.equal(turn.entry, "journal");
  });

  test("is ignored when it names a topic that no longer exists, and the words decide", () => {
    const turn = respond(
      { text: "Why only primary colours?", intent: { topic: "gone" } },
      newSession(),
      content,
    );

    assert.equal(turn.topic, "colour");
    assert.equal(turn.match.via, "keywords");
  });

  test("is ignored when it names an entry that no longer exists", () => {
    const turn = respond(
      { text: "x", intent: { topic: "deStijl", entry: "gone" } },
      newSession(),
      content,
    );

    assert.equal(turn.entry, "journal");
  });

  test("does not jump to an entry that waits for another topic", () => {
    const turn = respond(
      { text: "x", intent: { topic: "deStijl", entry: "diagonal" } },
      newSession(),
      content,
    );

    assert.equal(turn.entry, "journal");
  });
});

describe('"tell me more" (requirement F7)', () => {
  test("continues the topic being spoken about, with something not yet said", () => {
    const session = newSession();
    assert.equal(ask(session, { intent: { topic: "deStijl" } }).entry, "journal");

    const turn = ask(session, "tell me more");

    assert.equal(turn.topic, "deStijl");
    assert.equal(turn.entry, "afterwards");
    assert.equal(turn.match.via, "context");
  });

  test("recognises a request in the visitor's own words", () => {
    for (const message of ["go on", "why?", "please explain a little", "next"]) {
      const session = newSession();
      ask(session, { intent: { topic: "early" } });

      assert.equal(ask(session, message).topic, "early", message);
    }
  });

  test("is not a request to continue when it asks about something else", () => {
    const session = newSession();
    ask(session, { intent: { topic: "early" } });

    assert.equal(ask(session, "tell me more about the trees").topic, "fallback");
  });

  test("falls back when there is nothing yet to continue", () => {
    assert.equal(respond("tell me more", newSession(), content).topic, "fallback");
  });

  test("continues the last real topic after Mondrian could not answer", () => {
    const session = newSession();
    ask(session, { intent: { topic: "early" } });
    assert.equal(ask(session, "the capital of France").topic, "fallback");

    assert.equal(ask(session, "tell me more").topic, "early");
  });

  test("follows a suggestion that says to continue", () => {
    const session = newSession();
    ask(session, { intent: { topic: "early" } });

    const turn = ask(session, { text: "More about that", intent: { continue: true } });

    assert.equal(turn.topic, "early");
    assert.equal(turn.entry, "father");
  });

  test("goes round to the beginning once everything has been said", () => {
    const session = newSession();
    const entries = [
      ask(session, { intent: { topic: "early" } }).entry,
      ask(session, "more").entry,
      ask(session, "more").entry,
      ask(session, "more").entry,
    ];

    assert.deepEqual(entries, ["amersfoort", "father", "amersfoort", "father"]);
  });
});

describe("choosing what to say within a topic", () => {
  test("chooses the entry the message asks about", () => {
    const turn = respond("who taught you to draw?", newSession(), content);

    assert.equal(turn.topic, "early");
    assert.equal(turn.entry, "father");
  });

  test("skips an entry that waits for a topic not yet heard", () => {
    const turn = respond("why did you leave de stijl?", newSession(), content);

    assert.equal(turn.topic, "deStijl");
    assert.equal(turn.entry, "journal");
  });

  test("says the waiting entry once its topic has been heard", () => {
    const session = newSession();
    ask(session, { intent: { topic: "colour" } });

    const turn = ask(session, "why did you leave de stijl?");

    assert.equal(turn.entry, "diagonal");
  });

  test("still has something to say when every entry is waiting", () => {
    const waiting = loadContent({
      persona: PERSONA,
      topics: [
        {
          id: "waiting",
          title: "Waiting",
          layout: "home",
          keywords: { waiting: 3 },
          entries: [
            {
              id: "first",
              requires: ["colour"],
              variants: [["First."], ["First again."]],
              chips: [
                { label: "Colour", topic: "colour" },
                { label: "Ties", topic: "ties" },
              ],
            },
          ],
        },
        ...TOPICS,
      ],
    });

    assert.equal(respond("waiting", newSession(), waiting).entry, "first");
  });
});

describe("replies", () => {
  test("takes turns through an entry's variants, so none is given twice in a row (requirement F5)", () => {
    const session = newSession();
    const turns = [ask(session, "hi there"), ask(session, "hi there"), ask(session, "hi there")];

    assert.deepEqual(
      turns.map((turn) => firstLine(turn)),
      ["Welcome.", "Good day.", "Welcome."],
    );
  });

  test("keeps the turns of different entries apart", () => {
    const session = newSession();
    const first = ask(session, { intent: { topic: "early", entry: "amersfoort" } });
    const other = ask(session, { intent: { topic: "early", entry: "father" } });
    const again = ask(session, { intent: { topic: "early", entry: "amersfoort" } });

    assert.equal(firstLine(first), "I was born in Amersfoort.");
    assert.equal(firstLine(other), "My father taught me.");
    assert.equal(firstLine(again), "Amersfoort, in 1872.");
  });

  test("gives a reply in several lines, to be shown one after another (requirement F11)", () => {
    const session = newSession();
    ask(session, { intent: { topic: "colour" } });

    const turn = ask(session, "why did you leave de stijl?");

    assert.deepEqual(turn.messages, ["Van Doesburg introduced the diagonal.", "A diagonal leans."]);
  });

  test("returns the sources of its topic", () => {
    assert.deepEqual(respond("de stijl", newSession(), content).sources, [
      { title: "De Stijl", url: "https://en.wikipedia.org/wiki/De_Stijl" },
    ]);
  });

  test("carries each suggestion's target", () => {
    const session = newSession();
    ask(session, { intent: { topic: "colour" } });

    const turn = ask(session, "why did you leave de stijl?");

    assert.deepEqual(turn.chips, [
      { label: "About colour", topic: "colour", entry: "replies" },
      { label: "Tell me more", continue: true },
    ]);
  });
});

describe("when Mondrian cannot answer (requirement F4)", () => {
  test("answers in character", () => {
    const turn = respond("the capital of France", newSession(), content);

    assert.equal(turn.topic, "fallback");
    assert.equal(firstLine(turn), "I cannot speak of that.");
    assert.equal(turn.layout, "home");
  });

  test("varies its reply", () => {
    const session = newSession();

    assert.notEqual(
      firstLine(ask(session, "the capital of France")),
      firstLine(ask(session, "the weather on Mars")),
    );
  });

  test("suggests only topics the visitor has not heard yet, while there are enough of them", () => {
    const session = newSession();
    ask(session, { intent: { topic: "colour" } });

    const turn = ask(session, "the capital of France");

    assert.equal(labels(turn)[0], "What is De Stijl?");
    assert.equal(labels(turn).includes("Why only primary colours?"), false);
    assert.equal(labels(turn).length, 4);
  });

  test("suggests the first questions again once everything has been heard", () => {
    const session = newSession();
    for (const id of ["colour", "deStijl", "early", "greeting", "ties"]) {
      ask(session, { intent: { topic: id } });
    }

    const turn = ask(session, "the capital of France");

    assert.deepEqual(labels(turn), [
      "Why only primary colours?",
      "What is De Stijl?",
      "Where did you begin?",
      "Say hello",
    ]);
  });
});

describe("memory", () => {
  test("does not change the conversation it is given", () => {
    const session = newSession();

    respond("hello there", session, content);

    assert.deepEqual(session, newSession());
  });

  test("records what was said, so the next turn can build on it", () => {
    const session = newSession();

    applyTurn(session, respond({ intent: { topic: "early", entry: "father" } }, session, content));

    assert.equal(session.lastTopic, "early");
    assert.equal(session.lastEntry, "father");
    assert.equal(session.visits["early/father"], 1);
    assert.equal(session.lastReply["early/father"], 0);
  });

  test("keeps conversations independent of each other", () => {
    const first = ask(newSession(), "born");
    const second = ask(newSession(), "born");

    assert.equal(first.variantIndex, second.variantIndex);
  });
});

describe("unexpected input", () => {
  // Pieces of text chosen to upset a parser or a matcher.
  const ODD_PIECES = [
    "<script>alert(1)</script>",
    "' OR 1=1 --",
    "\u{1F600}",
    "\u0000",
    "\n",
    "\t",
    "\\",
    '"',
    "colour",
    "NEW YORK",
    "\u00e9",
    "\u4e2d\u6587",
    " ",
    "%",
    "${x}",
    "../../etc/passwd",
    "\u202e",
  ];

  /**
   * A small seeded generator, so that this test explores different input on every
   * run yet can be repeated by changing the seed.
   *
   * @param {number} seed - Where to start.
   * @returns {() => number} A function giving numbers from 0 up to, but not including, 1.
   */
  function createRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = Math.imul(state ^ (state >>> 15), 1 | state);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  test("answers anything the visitor can send without throwing", () => {
    const random = createRandom(20261127);
    /** @type {<T>(list: T[]) => T} */
    const pick = (list) => list[Math.floor(random() * list.length)];
    const oddInputs = [
      undefined,
      null,
      { text: undefined, intent: undefined },
      { text: { nested: true }, intent: { topic: {} } },
      { text: null, intent: [] },
      { intent: { topic: "deStijl", entry: null, continue: 1 } },
      { intent: "greeting" },
    ];

    for (let i = 0; i < 400; i += 1) {
      let text = "";
      const pieces = Math.floor(random() * 40);
      for (let j = 0; j < pieces; j += 1) text += pick(ODD_PIECES);
      const input = pick([
        text,
        { text, intent: pick([undefined, {}, { topic: "colour" }]) },
        pick(oddInputs),
      ]);

      const turn = respond(input, newSession(), content);

      assert.equal(typeof turn.topic, "string");
      assert.ok(Array.isArray(turn.messages) && turn.messages.length > 0);
      assert.ok(Array.isArray(turn.chips));
    }
  });
});
