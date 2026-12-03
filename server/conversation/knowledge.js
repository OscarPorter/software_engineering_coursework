import knowledge from "../knowledge.json" with { type: "json" };
import persona from "../persona.json" with { type: "json" };
import { validateContent } from "./validate.js";

/**
 * The Knowledge system: it holds everything Mondrian can speak of.
 *
 * Content comes from two places, which are checked and indexed as one:
 *
 * - `knowledge.json`: every topic, where a topic holds several entries, each
 *   with its own replies and follow-up questions.
 * - `persona.json`: Mondrian himself, and what he says when he cannot answer.
 *
 * The content is read once, when the server starts. A mistake in a file stops
 * the server at once and names the place, instead of surfacing later as a
 * reply that never arrives.
 */

/** The ID of the entry that holds the fallback replies. */
export const FALLBACK_TOPIC_ID = "fallback";

/** The ID of the entry that holds the replies that ask for clarification. */
export const CLARIFY_TOPIC_ID = "clarify";

/**
 * Thrown when the conversation content has a mistake.
 */
export class ContentError extends Error {
  /**
   * @param {string[]} issues - Every problem found, each naming its place.
   */
  constructor(issues) {
    super(`The conversation content has ${issues.length} problem(s):\n- ${issues.join("\n- ")}`);
    this.name = "ContentError";
    /** @type {string[]} */
    this.issues = issues;
  }
}

/**
 * Gives a topic without a title one from its ID: "deStijl" becomes "De Stijl".
 *
 * @param {string} id - The topic ID.
 * @returns {string} Words, each starting with a capital letter.
 */
export function titleFromId(id) {
  const words = id.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Builds what the understanding and response systems need to work quickly.
 *
 * @param {{ persona: object, topics: object[] }} checked - Content that has passed validation.
 * @returns {object} The content, indexed.
 */
function indexContent({ persona: personaContent, topics }) {
  /** @type {Map<string, object>} */
  const byId = new Map();
  /** @type {{ topicId: string, phrase: string, weight: number }[]} Every keyword of every topic and entry. */
  const keywords = [];
  /** @type {Map<string, { topicId: string, weight: number }[]>} The single-word keywords, by word. */
  const keywordWords = new Map();

  /** @param {string} topicId @param {Record<string, number> | undefined} words */
  const indexKeywords = (topicId, words) => {
    for (const [phrase, weight] of Object.entries(words ?? {})) {
      keywords.push({ topicId, phrase, weight });
      if (phrase.includes(" ")) continue;

      const owners = keywordWords.get(phrase) ?? [];
      owners.push({ topicId, weight });
      keywordWords.set(phrase, owners);
    }
  };

  for (const topic of topics) {
    byId.set(topic.id, topic);
    indexKeywords(topic.id, topic.keywords);
    for (const entry of topic.entries) indexKeywords(topic.id, entry.keywords);
  }

  /**
   * The server's own replies have the shape of a topic with a single entry, so
   * that they take turns through their variants like any other.
   *
   * @param {{ replies: string[], layout: string }} part - What `persona.json` says.
   * @param {string} id - The topic and entry ID to give it.
   */
  const asTopic = (part, id) => ({
    id,
    layout: part.layout,
    sources: [],
    entries: [{ id, variants: part.replies.map((reply) => [reply]), chips: [] }],
  });

  return Object.freeze({
    persona: personaContent,
    topics: byId,
    keywords,
    keywordWords,
    fallback: asTopic(personaContent.fallback, FALLBACK_TOPIC_ID),
    clarify: asTopic(personaContent.clarification, CLARIFY_TOPIC_ID),
  });
}

/**
 * Loads and checks all the conversation content.
 *
 * @param {object} [options] - Leave out to read the files. Tests pass their own content.
 * @param {object} [options.persona] - The content of `persona.json`.
 * @param {object[]} [options.topics] - The topics of `knowledge.json`.
 * @returns {ReturnType<typeof indexContent>} The checked, indexed content.
 * @throws {ContentError} If there is any mistake in the content.
 */
export function loadContent({ persona: personaContent = persona, topics = knowledge } = {}) {
  const issues = validateContent({ persona: personaContent, topics });
  if (issues.length > 0) throw new ContentError(issues);

  return indexContent({ persona: personaContent, topics });
}