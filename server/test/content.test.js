import assert from "node:assert/strict";
import { test } from "node:test";

import layouts from "../../client/src/data/layouts.json" with { type: "json" };
import { loadContent } from "../conversation/knowledge.js";
import { applyTurn, respond } from "../matcher.js";
import persona from "../persona.json" with { type: "json" };

/**
 * Checks on the real content: the files the server actually reads.
 *
 * Loading the content runs every rule of the checker, so the first test alone
 * proves most of what follows. The others say plainly what that means for
 * requirement T1, and are easier to read when one of them fails.
 */

/** A conversation in which nothing has been said. */
function newSession() {
  return { lastReply: {}, visits: {}, lastTopic: null, lastEntry: null };
}

const content = loadContent();

test("the content is sound, in every particular the checker looks at", () => {
  assert.ok(content.topics.size > 0);
});

test("every suggested question leads to a topic and an entry that exist (requirement T1)", () => {
  for (const topic of content.topics.values()) {
    for (const entry of topic.entries) {
      for (const chip of entry.chips) {
        if (chip.topic === undefined) continue;

        const target = content.topics.get(chip.topic);
        assert.ok(target, `"${chip.label}" leads to topic "${chip.topic}", which does not exist`);
        if (chip.entry !== undefined) {
          assert.ok(
            target.entries.some((candidate) => candidate.id === chip.entry),
            `"${chip.label}" leads to entry "${chip.entry}", which does not exist`,
          );
        }
      }
    }
  }
});

test("every topic is framed by a layout the client can draw", () => {
  for (const [id, topic] of content.topics) {
    assert.ok(
      Object.hasOwn(layouts, topic.layout),
      `${id} uses layout '${topic.layout}', which is not in client/src/data/layouts.json`,
    );
  }
  assert.ok(Object.hasOwn(layouts, persona.fallback.layout));
  assert.ok(Object.hasOwn(layouts, persona.clarification.layout));
});

test("every topic has something to say, and every entry two ways of saying it", () => {
  for (const [id, topic] of content.topics) {
    assert.ok(topic.entries.length >= 1, `${id} has no entries`);
    for (const entry of topic.entries) {
      assert.ok(entry.variants.length >= 2, `${id}/${entry.id} has a single variant`);
    }
  }
});

test("every suggestion Mondrian makes when he cannot answer leads to a topic", () => {
  for (const chip of persona.suggestions) {
    assert.ok(content.topics.has(chip.topic), `"${chip.label}" leads nowhere`);
  }
});

test("each of the seven topics the whiteboard requires exists (requirement F6)", () => {
  const required = ["colour", "deStijl", "early", "neoPlasticism", "newYork", "jazz", "victory"];
  for (const id of required) {
    assert.ok(content.topics.has(id), `topic "${id}" does not exist`);
  }
});

test("every topic lists its sources (requirement C1)", () => {
  for (const [id, topic] of content.topics) {
    assert.ok(topic.sources.length > 0, `topic "${id}" lists no sources`);
  }
});

test("British and American spellings reach the same topic (requirement F3)", () => {
  assert.equal(respond("Tell me about color", newSession()).topic, "colour");
  assert.equal(respond("Tell me about colour", newSession()).topic, "colour");
});

test("recognises a greeting, and does not mistake other words for one", () => {
  assert.equal(respond("Hello there", newSession()).topic, "greeting");
  assert.equal(respond("What is this?", newSession()).topic, "fallback");
  assert.equal(respond("Why?", newSession()).topic, "fallback");
});

test('"good evening" reaches the greeting cleanly', () => {
  // The New York evenings entry must not list "evening" among its own words:
  // the greeting owns that word, and a tie would ask which was meant.
  assert.equal(respond("good evening", newSession()).topic, "greeting");
});

test("the jazz music entry's New York question leads to the New York evenings entry", () => {
  // The question is the label of the New York evenings entry, so it must lead
  // there, and not to another entry that happens to be where it was offered.
  const music = content.topics.get("jazz").entries.find((entry) => entry.id === "music");
  const chip = music.chips.find(
    (candidate) => candidate.label === "Where did you go in New York?",
  );
  const turn = respond({ intent: { topic: chip.topic, entry: chip.entry } }, newSession());

  assert.equal(turn.topic, "newYork");
  assert.equal(turn.entry, "evenings");
});

test("a question outside every topic gets the in-character fallback (requirement F4)", () => {
  const turn = respond("What is the capital of France?", newSession());

  assert.equal(turn.topic, "fallback");
  assert.ok(persona.fallback.replies.includes(turn.messages[0]));
  assert.ok(turn.chips.length >= 3);
});

test("a question about his death is deflected in character, and his sources say what happened", () => {
  const turn = respond("how did you die", newSession());

  // He deflects, with the entry written for that question.
  assert.equal(turn.topic, "deflect");
  assert.equal(turn.entry, "death");

  // The sources state what happened. He never does, in any way of saying it.
  assert.ok(turn.sources.length > 0);
  const everyLine = content.topics.get("deflect").entries.flatMap((entry) => entry.variants.flat());
  for (const line of everyLine) {
    assert.ok(!/1944|pneumonia/i.test(line), `"${line}" speaks of his death`);
  }
});

test("a question about whether he is a program is deflected in character", () => {
  const turn = respond("are you a computer", newSession());

  assert.equal(turn.topic, "deflect");
  assert.equal(turn.entry, "machines");
});

test("a deflection does not capture ordinary questions", () => {
  assert.equal(respond("what is the secret doctrine", newSession()).topic, "neoPlasticism");
});

test("the tour runs in order through his life", () => {
  const session = newSession();
  const first = respond({ intent: { topic: "life" } }, session);
  applyTurn(session, first);
  const chapters = [first.entry];

  for (let n = 0; n < 5; n += 1) {
    const turn = respond("Tell me more", session);
    applyTurn(session, turn);
    assert.equal(turn.topic, "life");
    chapters.push(turn.entry);
  }

  assert.deepEqual(chapters, ["beginnings", "paris", "deStijl", "parisYears", "london", "newYork"]);
});

test("asking about his life reaches the tour, and a question that is also about his early life asks which was meant", () => {
  const questions = [
    "Where did you begin?",
    "take me through your life",
    "tell me your life story",
    "what is your biography",
    "timeline of your life",
  ];
  for (const question of questions) {
    const turn = respond(question, newSession());
    assert.equal(turn.topic, "life", `"${question}" does not reach the tour`);
    assert.equal(turn.entry, "beginnings");
  }

  // "Paris" weighs as much for his early life as "life" does for the tour.
  assert.equal(respond("what was your life like in paris", newSession()).topic, "clarify");
});

test("the opening suggestion leads to the greeting", () => {
  const turn = respond({ intent: { topic: "greeting" } }, newSession());

  assert.equal(turn.topic, "greeting");
  assert.equal(turn.layout, "home");
});

test('"tell me more" carries on from the last topic (requirement F7)', () => {
  const session = newSession();
  const first = respond("tell me about colour", session);
  applyTurn(session, first);

  const turn = respond("tell me more", session);

  assert.equal(turn.topic, "colour");
  assert.equal(turn.match.via, "context");
  assert.notEqual(turn.messages[0], first.messages[0]);
});

test("questions about his private life reach the companions topic", () => {
  const questions = [
    ["did you ever marry", "marry"],
    ["did you have children", "marry"],
    ["were you lonely", "alone"],
    ["who were your friends", "friends"],
    ["what were you like as a person", "character"],
  ];

  for (const [question, entry] of questions) {
    const turn = respond(question, newSession());
    assert.equal(turn.topic, "companions", `"${question}" does not reach the companions topic`);
    assert.equal(turn.entry, entry, `"${question}" does not reach the ${entry} entry`);
  }
});

test("questions about friendship are not taken from the topics that own them", () => {
  // The companions topic answers "who were your friends", but the New York
  // friends entry owns "helped", and the quarrel entry owns "part".
  assert.equal(respond("Who helped you in New York?", newSession()).topic, "newYork");
  assert.equal(respond("Why did you and Van Doesburg part?", newSession()).topic, "neoPlasticism");
  assert.equal(respond("Were you friends with Van Doesburg?", newSession()).topic, "companions");
});

test('"married life" is about his marriage, not the tour of his life', () => {
  // "life" weighs for the tour, and "married" for the companions topic, so the
  // heavier word must decide. A tie would ask which was meant (requirement F4).
  assert.equal(respond("tell me about your married life", newSession()).topic, "companions");
});

test("the private questions other topics offer lead to the companions entries", () => {
  const offered = [
    ["jazz", "dancing", "Did you ever marry?", "marry"],
    ["newYork", "friends", "Who were your friends?", "friends"],
    ["neoPlasticism", "diagonal", "Were you lonely?", "alone"],
  ];

  for (const [topicId, entryId, label, targetEntry] of offered) {
    const entry = content.topics.get(topicId).entries.find((candidate) => candidate.id === entryId);
    const chip = entry.chips.find((candidate) => candidate.label === label);
    assert.ok(chip, `"${label}" is not offered by ${topicId}/${entryId}`);

    const turn = respond({ intent: { topic: chip.topic, entry: chip.entry } }, newSession());
    assert.equal(turn.topic, "companions");
    assert.equal(turn.entry, targetEntry);
  }
});

test('"Why is it just squares?" reaches the lines topic (requirement F3)', () => {
  // The project summary's own example of a blunt question.
  assert.equal(respond("Why is it just squares?", newSession()).topic, "lines");
});
