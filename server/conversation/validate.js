/**
 * Checks the conversation content for mistakes before any of it is used.
 *
 * A mistake in a data file should stop the server at once, naming the file and
 * the entry, rather than appear later as a reply that never arrives. This module
 * is pure: it takes the content as it was read and returns a list of problems.
 */

/** Topic IDs the server keeps for its own replies. */
const RESERVED_TOPIC_IDS = ["fallback", "clarify"];

/** The fewest variants an entry must have, so that a reply is not repeated back to back. */
const MINIMUM_VARIANTS = 2;

/** The most parts a single variant may be split into. */
const MAXIMUM_PARTS = 6;

/** The fewest suggestions a topic written in the richer format must offer after an entry. */
const MINIMUM_SUGGESTED_QUESTIONS = 2;

/** The fewest topics the fallback must be able to suggest. */
const MINIMUM_FALLBACK_SUGGESTIONS = 3;

/**
 * @param {unknown} value
 * @returns {boolean} Whether the value is a plain object, rather than an array or null.
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean} Whether the value is an array with at least one member.
 */
function isList(value) {
  return Array.isArray(value) && value.length > 0;
}

/**
 * @param {unknown} value
 * @returns {boolean} Whether the value is a non-empty string.
 */
function isText(value) {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * @param {unknown} value
 * @returns {boolean} Whether the value is zero or a positive number.
 */
function isWeight(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * Checks a list of keywords with their weights.
 *
 * @param {unknown} keywords - The keywords to check.
 * @param {string} where - Names the place, for the problem message.
 * @param {string[]} issues - Problems are added here.
 * @param {boolean} required - Whether the list must have at least one keyword.
 * @returns {boolean} True if no problem was found.
 */
function checkKeywords(keywords, where, issues, required) {
  if (keywords === undefined) {
    if (!required) return true;
    issues.push(`${where} has no keywords.`);
    return false;
  }
  if (!isRecord(keywords) || Object.keys(keywords).length === 0) {
    issues.push(`${where}: keywords must be a list with at least one word and its weight.`);
    return false;
  }

  let sound = true;
  for (const [keyword, weight] of Object.entries(keywords)) {
    // Keywords are compared with lower-case words, so a capital letter or a
    // punctuation mark would mean the keyword can never match.
    const wellFormed = /^[a-z0-9]+( [a-z0-9]+)*$/.test(keyword) && !keyword.includes("  ");
    if (!wellFormed) {
      issues.push(
        `${where}: the keyword "${keyword}" must be lower-case words, separated by single spaces.`,
      );
      sound = false;
    }
    if (!isWeight(weight)) {
      issues.push(
        `${where}: the keyword "${keyword}" has weight ${String(weight)}, which is not zero or a positive number.`,
      );
      sound = false;
    }
  }
  return sound;
}

/**
 * Checks one suggested question.
 *
 * A suggestion either leads to a topic (and optionally to one entry of it), or
 * continues the topic being spoken about, or is free text that is matched like a
 * typed question.
 *
 * @param {unknown} chip - The suggestion to check.
 * @param {string} where - Names the place, for the problem message.
 * @param {Map<string, { entries: { id: unknown }[] }>} topicsById - The topics, by ID.
 * @param {string[]} issues - Problems are added here.
 * @returns {boolean} True if the suggestion leads to a topic.
 */
function checkChip(chip, where, topicsById, issues) {
  if (!isRecord(chip) || !isText(chip.label)) {
    issues.push(`${where}: a suggested question has no label.`);
    return false;
  }
  const name = `the suggested question "${String(chip?.label)}"`;

  if (chip.continue !== undefined) {
    if (chip.continue !== true || chip.topic !== undefined || chip.entry !== undefined) {
      issues.push(
        `${where}: ${name} continues the current topic, so it cannot also name a topic or an entry.`,
      );
    }
    return false;
  }

  if (chip.topic === undefined) {
    if (chip.entry !== undefined) {
      issues.push(`${where}: ${name} names an entry but no topic.`);
    }
    return false;
  }

  const topic = topicsById.get(chip.topic);
  if (topic === undefined) {
    issues.push(`${where}: ${name} leads to topic "${String(chip.topic)}", which does not exist.`);
    return false;
  }

  if (chip.entry !== undefined && !topic.entries.some((entry) => entry.id === chip.entry)) {
    issues.push(
      `${where}: ${name} leads to entry "${String(chip.entry)}", which topic "${String(chip.topic)}" does not have.`,
    );
  }
  return true;
}

/**
 * Checks a list of suggestions that must each lead to a topic, because they
 * are offered when no topic is being spoken about that could be continued.
 *
 * @param {unknown[]} chips - The suggestions.
 * @param {string} list - The name of the list in `persona.json`, for the problem message.
 * @param {Map<string, { entries: { id: unknown }[] }>} topicsById - The topics, by ID.
 * @param {string[]} issues - Problems are added here.
 */
function checkTopicSuggestions(chips, list, topicsById, issues) {
  chips.forEach((chip, index) => {
    const at = `persona.json, "${list}", suggestion ${index + 1}`;
    checkChip(chip, at, topicsById, issues);
    if (!isRecord(chip) || chip.topic === undefined || chip.continue !== undefined) {
      issues.push(`${at}: a suggestion here must lead to a topic.`);
    }
  });
}

/**
 * Checks the file that describes Mondrian himself and what he says when he
 * cannot answer.
 *
 * @param {unknown} persona - The content of `persona.json`.
 * @param {Map<string, { entries: { id: unknown }[] }>} topicsById - The topics, by ID.
 * @returns {string[]} The problems found.
 */
function checkPersona(persona, topicsById) {
  /** @type {string[]} */
  const issues = [];
  if (!isRecord(persona)) return ["persona.json is not an object."];

  for (const part of ["fallback", "clarification"]) {
    const where = `persona.json, "${part}"`;
    const replies = persona[part]?.replies;

    if (!isText(persona[part]?.layout)) issues.push(`${where}: a layout is needed.`);
    if (!isList(replies) || !replies.every(isText)) {
      issues.push(`${where}: at least one reply is needed, as a list of lines.`);
    }
  }

  const clarifications = persona.clarification?.replies ?? [];
  if (
    clarifications.length > 0 &&
    !clarifications.every(
      (reply) =>
        typeof reply === "string" && reply.includes("{first}") && reply.includes("{second}"),
    )
  ) {
    issues.push(
      'persona.json, "clarification": each reply must name both candidates, using "{first}" and "{second}".',
    );
  }

  if (!isList(persona.suggestions)) {
    issues.push(
      'persona.json: "suggestions" is needed, with at least three questions that lead to topics.',
    );
  } else {
    checkTopicSuggestions(persona.suggestions, "suggestions", topicsById, issues);
    if (persona.suggestions.length < MINIMUM_FALLBACK_SUGGESTIONS) {
      issues.push(`persona.json: at least ${MINIMUM_FALLBACK_SUGGESTIONS} suggestions are needed.`);
    }
  }

  if (!isList(persona.opening)) {
    issues.push(
      'persona.json: "opening" is needed, with at least one question that leads to a topic.',
    );
  } else {
    checkTopicSuggestions(persona.opening, "opening", topicsById, issues);
  }

  const continuation = persona.continuation;
  for (const list of ["phrases", "words", "fillers"]) {
    const words = continuation?.[list];
    if (!isList(words) || !words.every((word) => isText(word) && word === word.toLowerCase())) {
      issues.push(
        `persona.json, "continuation": "${list}" must be a non-empty list of lower-case words or phrases.`,
      );
    }
  }

  return issues;
}

/**
 * Checks one topic.
 *
 * @param {any} topic - The topic to check.
 * @param {Map<string, { entries: { id: unknown }[] }>} topicsById - Every topic, by ID.
 * @param {string[]} issues - Problems are added here.
 */
function checkTopic(topic, topicsById, issues) {
  if (!isRecord(topic)) {
    issues.push("A topic is not an object.");
    return;
  }
  // Without an id, a topic could not be named by a suggestion, nor found once loaded.
  if (!isText(topic.id)) issues.push('A topic has no id. Every topic needs one, such as "colour".');
  const where = `topic "${String(topic.id)}"`;

  if (RESERVED_TOPIC_IDS.includes(topic.id)) {
    issues.push(`${where}: this name is kept for the server's own use.`);
  }
  if (!isText(topic.layout)) issues.push(`${where}: a layout is needed.`);
  checkKeywords(topic.keywords, where, issues, true);

  if (!isList(topic.entries)) {
    issues.push(`${where}: at least one entry is needed.`);
    return;
  }

  /** @type {Set<string>} */
  const entryIds = new Set();
  topic.entries.forEach((entry, index) => {
    const entryName = isText(entry?.id) ? `entry "${entry.id}"` : `entry ${index + 1}`;
    const entryWhere = `${where}, ${entryName}`;

    if (!isText(entry?.id)) {
      issues.push(`${entryWhere}: an entry needs an id.`);
    } else if (entryIds.has(entry.id)) {
      issues.push(`${entryWhere}: this id is used twice in the topic.`);
    } else {
      entryIds.add(entry.id);
    }

    if (!isList(entry?.variants) || entry.variants.length < MINIMUM_VARIANTS) {
      issues.push(
        `${entryWhere}: at least ${MINIMUM_VARIANTS} variants are needed, so that a reply is not repeated.`,
      );
    } else if (
      !entry.variants.every(
        (variant) =>
          Array.isArray(variant) &&
          variant.length > 0 &&
          variant.length <= MAXIMUM_PARTS &&
          variant.every(isText),
      )
    ) {
      issues.push(
        `${entryWhere}: each variant is a list of 1 to ${MAXIMUM_PARTS} lines. A long reply is split into several lines.`,
      );
    }

    checkKeywords(entry?.keywords, entryWhere, issues, false);

    if (entry?.requires !== undefined) {
      if (!Array.isArray(entry.requires)) {
        issues.push(`${entryWhere}: "requires" must be a list of topic ids.`);
      } else {
        entry.requires.forEach((required) => {
          if (required === topic.id)
            issues.push(`${entryWhere}: an entry cannot require its own topic.`);
          else if (!topicsById.has(required)) {
            issues.push(
              `${entryWhere}: it requires topic "${String(required)}", which does not exist.`,
            );
          }
        });
      }
    }

    if (!Array.isArray(entry?.chips)) {
      issues.push(`${entryWhere}: "chips" must be a list, even if it is empty.`);
    } else {
      entry.chips.forEach((chip, chipIndex) => {
        checkChip(chip, `${entryWhere}, suggestion ${chipIndex + 1}`, topicsById, issues);
      });
      if (entry.chips.length < MINIMUM_SUGGESTED_QUESTIONS) {
        issues.push(
          `${entryWhere}: at least ${MINIMUM_SUGGESTED_QUESTIONS} suggested questions are needed.`,
        );
      }
    }
  });

  if (topic.sources !== undefined) {
    if (!Array.isArray(topic.sources)) {
      issues.push(`${where}: "sources" must be a list.`);
    } else {
      topic.sources.forEach((source, index) => {
        const isLink =
          isRecord(source) && isText(source.title) && /^https?:\/\//.test(String(source.url));
        if (!isLink) issues.push(`${where}: source ${index + 1} needs a title and a web address.`);
      });
    }
  }
}

/**
 * Checks all the conversation content.
 *
 * @param {{ persona: any, topics: any[] }} content - The content as it was read.
 * @returns {string[]} Every problem found. Empty when the content is sound.
 */
export function validateContent({ persona, topics }) {
  if (!Array.isArray(topics) || topics.length === 0) {
    return ["There are no topics."];
  }

  /** @type {string[]} */
  const issues = [];
  /** @type {Map<string, any>} */
  const topicsById = new Map();

  for (const topic of topics) {
    if (!isRecord(topic) || !isText(topic.id)) continue;
    if (topicsById.has(topic.id)) issues.push(`topic "${topic.id}": this id is used twice.`);
    else topicsById.set(topic.id, topic);
  }

  for (const topic of topics) checkTopic(topic, topicsById, issues);
  issues.push(...checkPersona(persona, topicsById));

  return issues;
}
