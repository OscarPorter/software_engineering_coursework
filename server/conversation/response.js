import { CLARIFY_TOPIC_ID, FALLBACK_TOPIC_ID, titleFromId } from "./knowledge.js";
import { topicsHeard, visitKey } from "./understanding.js";

/**
 * The Response system: it turns a decision into what Mondrian says.
 *
 * It chooses which variant of an entry to use, so that the same reply is never
 * given twice in a row (requirement F5). It also writes the fallback that
 * suggests topics the visitor has not heard about yet, and the reply that asks
 * the visitor to choose between two topics (requirement F4).
 */

/** The most suggested questions offered at once. */
const MAXIMUM_SUGGESTIONS = 4;

/** The topics whose turns must not count as "what we are talking about". */
const SERVER_OWNED_TOPICS = new Set([FALLBACK_TOPIC_ID, CLARIFY_TOPIC_ID]);

/**
 * The name of a topic as a visitor would read it.
 *
 * @param {object} topic
 * @returns {string}
 */
export function titleOf(topic) {
  return topic.title ?? titleFromId(topic.id);
}

/**
 * Chooses which variant of an entry is used this time.
 *
 * Variants take turns, so the same reply is not given twice in a row while
 * another exists.
 *
 * @param {unknown} lastIndex - The variant this entry used last time, if any.
 * @param {number} count - How many variants the entry has.
 * @returns {number} The index of the variant to use.
 */
function nextVariant(lastIndex, count) {
  return Number.isInteger(lastIndex) ? (lastIndex + 1) % count : 0;
}

/**
 * Plays one entry of a topic.
 *
 * @param {{ topic: object, entry: object, via: string, score: number }} choice - What was decided.
 * @param {object} session - The conversation so far.
 * @returns {object} The turn, in the shape sent to the client.
 */
export function composeTurn({ topic, entry, via, score }, session) {
  const variantIndex = nextVariant(
    session.lastReply[visitKey(topic.id, entry.id)],
    entry.variants.length,
  );

  return {
    topic: topic.id,
    entry: entry.id,
    messages: [...entry.variants[variantIndex]],
    chips: entry.chips.map((chip) => ({ ...chip })),
    layout: topic.layout,
    sources: topic.sources ?? [],
    variantIndex,
    match: { via, score },
  };
}

/**
 * Suggests questions about topics the visitor has not heard about yet. Once
 * everything has been heard, the first suggestions are offered again.
 *
 * @param {object} session - The conversation so far.
 * @param {object} content - The loaded content.
 * @returns {object[]} At most {@link MAXIMUM_SUGGESTIONS} suggestions.
 */
export function suggestQuestions(session, content) {
  const heard = topicsHeard(session);
  const suggestions = content.persona.suggestions;

  const fresh = suggestions.filter((chip) => !heard.has(chip.topic));
  const again = suggestions.filter((chip) => heard.has(chip.topic));

  return [...fresh, ...again].slice(0, MAXIMUM_SUGGESTIONS);
}

/**
 * The turn for a question no topic can answer (requirement F4).
 *
 * @param {object} session - The conversation so far.
 * @param {object} content - The loaded content.
 * @param {number} score - The closest any topic came.
 * @returns {object} The turn.
 */
export function fallbackTurn(session, content, score = 0) {
  const topic = content.fallback;
  const turn = composeTurn({ topic, entry: topic.entries[0], via: "fallback", score }, session);
  return { ...turn, chips: suggestQuestions(session, content) };
}

/**
 * The turn for a question that two topics answer equally well. It names both
 * and offers each as a suggestion.
 *
 * @param {[object, object]} candidates - The two topics, in the order they were ranked.
 * @param {object} session - The conversation so far.
 * @param {object} content - The loaded content.
 * @returns {object} The turn.
 */
export function clarificationTurn([first, second], session, content) {
  const topic = content.clarify;
  const turn = composeTurn({ topic, entry: topic.entries[0], via: "clarify", score: 0 }, session);

  const say = (line) =>
    line.replaceAll("{first}", titleOf(first)).replaceAll("{second}", titleOf(second));

  return {
    ...turn,
    messages: turn.messages.map(say),
    chips: [first, second].map((candidate) => ({
      label: `About ${titleOf(candidate)}`,
      topic: candidate.id,
    })),
  };
}

/**
 * Records what was said, so that the next turn can build on it.
 *
 * @param {object} session - The conversation.
 * @param {object} turn - The turn that was just played.
 * @returns {void}
 */
export function applyTurn(session, turn) {
  const key = visitKey(turn.topic, turn.entry);

  session.lastReply[key] = turn.variantIndex;
  session.visits[key] = (session.visits[key] ?? 0) + 1;

  if (!SERVER_OWNED_TOPICS.has(turn.topic)) {
    session.lastTopic = turn.topic;
    session.lastEntry = turn.entry;
  }
}
