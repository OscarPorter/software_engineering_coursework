import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import persona from "../persona.json" with { type: "json" };
import { validateContent } from "./validate.js";

/**
 * The Knowledge system: it holds everything Mondrian can speak of.
 *
 * Content comes from two places, which are checked and indexed as one:
 *
 * - `data/topics/*.json`: one file per topic, where a topic holds several
 *   entries, each with its own replies and follow-up questions.
 * - `persona.json`: Mondrian himself, and what he says when he cannot answer.
 *
 * The content is read once, when the server starts. A mistake in a file stops
 * the server at once and names the place, instead of surfacing later as a
 * reply that never arrives.
 */

/** The folder that holds the topic files. */
const TOPICS_DIRECTORY = new URL("../data/topics/", import.meta.url);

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
 * Reads every topic file.
 *
 * @param {URL | string} [directory] - The folder to read. Leave out for the
 * server's own folder; tests point this at a folder of their own.
 * @returns {object[]} The topics, in alphabetical order of file name.
 * @throws {ContentError} If a file cannot be read, or is not valid JSON.
 */
function readTopicFiles(directory = TOPICS_DIRECTORY) {
  // Until the folder exists, there are no topics, and the checker says so.
  if (!existsSync(directory)) return [];

  const fileNames = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort();

  return fileNames.map((name) => {
    // Joined by path, not by URL: a file name containing "#", "%" or "?"
    // would resolve to the wrong place under `new URL`.
    const file = join(directory instanceof URL ? fileURLToPath(directory) : directory, name);
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      throw new ContentError([`data/topics/${name} could not be read: ${error.message}`]);
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new ContentError([`data/topics/${name} is not valid JSON: ${error.message}`]);
    }
  });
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
 * @param {object[]} [options.topics] - The topics, when they are not read from the folder.
 * @param {URL | string} [options.topicsDirectory] - The folder the topics are read
 * from, when `topics` is not given. Tests point this at a folder of their own.
 * @returns {ReturnType<typeof indexContent>} The checked, indexed content.
 * @throws {ContentError} If there is any mistake in the content.
 */
export function loadContent({
  persona: personaContent = persona,
  topics,
  topicsDirectory = TOPICS_DIRECTORY,
} = {}) {
  const allTopics = topics ?? readTopicFiles(topicsDirectory);

  const issues = validateContent({ persona: personaContent, topics: allTopics });
  if (issues.length > 0) throw new ContentError(issues);

  return indexContent({ persona: personaContent, topics: allTopics });
}

/**
 * The conversation as the page sees it: every topic, the entries it holds, and
 * the topics its questions lead on to.
 *
 * A question that continues the topic, one that is plain text, or one that
 * leads back into the topic itself names no child: only a question that steps
 * out to another topic does. The server's own replies — the fallback and the
 * clarification — are not part of the conversation the visitor walks, so they
 * are not in the graph.
 *
 * @param {ReturnType<typeof indexContent>} content - The loaded content.
 * @returns {{ topics: { id: string, entryIds: string[], childTopicIds: string[] }[] }}
 * The graph, one node per topic.
 */
export function buildTopicGraph(content) {
  /** @type {{ id: string, entryIds: string[], childTopicIds: string[] }[]} */
  const topics = [];

  for (const [id, topic] of content.topics) {
    /** The other topics this one's questions lead to, each named once. */
    const childTopicIds = new Set();

    for (const entry of topic.entries) {
      for (const chip of entry.chips ?? []) {
        // The checker guarantees every chip's topic exists, so every child named here is real.
        if (chip.topic !== undefined && chip.topic !== id) childTopicIds.add(chip.topic);
      }
    }

    topics.push({
      id,
      entryIds: topic.entries.map((entry) => entry.id),
      childTopicIds: [...childTopicIds],
    });
  }

  return { topics };
}