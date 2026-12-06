/**
 * Content for the engine's tests.
 *
 * It is small on purpose, and each part exists to exercise one rule. The real
 * content has its own tests, which check that it is sound as a whole.
 */

/** What Mondrian says when he cannot answer, and how "tell me more" is recognised. */
export const PERSONA = {
  fallback: {
    layout: "home",
    replies: ["I cannot speak of that.", "That lies outside my composition."],
  },
  clarification: {
    layout: "home",
    replies: ["{first}, or {second}?", "Is it {first} you mean, or {second}?"],
  },
  suggestions: [
    { label: "Why only primary colours?", topic: "colour" },
    { label: "What is De Stijl?", topic: "deStijl" },
    { label: "Where did you begin?", topic: "early" },
    { label: "Say hello", topic: "greeting" },
    { label: "About ties", topic: "ties" },
  ],
  // Offered with the greeting, after the greeting's own suggested questions.
  opening: [{ label: "Say hello", topic: "greeting" }],
  continuation: {
    phrases: ["tell me more", "go on"],
    words: ["more", "why", "next", "explain"],
    fillers: ["please", "me", "tell", "it", "to", "a", "little"],
  },
};

/** Topics, as the files in `data/topics` hold them. */
export const TOPICS = [
  {
    // It carries no title, so that the title made from an ID is the one used.
    id: "greeting",
    layout: "home",
    keywords: { hello: 2, hi: 2 },
    sources: [{ title: "Piet Mondrian", url: "https://en.wikipedia.org/wiki/Piet_Mondrian" }],
    entries: [
      {
        id: "replies",
        label: "A greeting",
        variants: [["Welcome."], ["Good day."]],
        chips: [
          { label: "Why only primary colours?", topic: "colour" },
          { label: "What is De Stijl?", topic: "deStijl" },
        ],
      },
    ],
  },
  {
    id: "colour",
    layout: "colour",
    keywords: { colour: 3, color: 3, primary: 3, why: 0.5 },
    sources: [{ title: "Piet Mondrian", url: "https://en.wikipedia.org/wiki/Piet_Mondrian" }],
    entries: [
      {
        id: "replies",
        label: "His colours",
        variants: [["Red, blue and yellow."], ["I reduced my palette."]],
        chips: [
          { label: "What is De Stijl?", topic: "deStijl" },
          { label: "Say hello", topic: "greeting" },
        ],
      },
    ],
  },
  {
    id: "deStijl",
    title: "De Stijl",
    layout: "deStijl",
    keywords: { stijl: 3, doesburg: 3 },
    sources: [{ title: "De Stijl", url: "https://en.wikipedia.org/wiki/De_Stijl" }],
    entries: [
      {
        id: "journal",
        label: "What was De Stijl?",
        variants: [["It was a journal."], ["A journal, and the people around it."]],
        chips: [
          { label: "Why only primary colours?", topic: "colour" },
          { label: "More about that", continue: true },
        ],
      },
      {
        id: "diagonal",
        label: "Why did you leave De Stijl?",
        keywords: { leave: 3, diagonal: 3 },
        requires: ["colour"],
        variants: [
          ["Van Doesburg introduced the diagonal.", "A diagonal leans."],
          ["I left when the diagonal came."],
        ],
        chips: [
          { label: "About colour", topic: "colour", entry: "replies" },
          { label: "Tell me more", continue: true },
        ],
      },
      {
        id: "afterwards",
        label: "And afterwards?",
        variants: [["Afterwards, Paris."], ["Paris came next."]],
        chips: [{ label: "Say hello", topic: "greeting" }, { label: "A free suggestion" }],
      },
    ],
  },
  {
    id: "early",
    title: "Early life",
    layout: "early",
    keywords: { born: 3, childhood: 3, begin: 2 },
    entries: [
      {
        id: "amersfoort",
        label: "Where were you born?",
        variants: [["I was born in Amersfoort."], ["Amersfoort, in 1872."]],
        chips: [
          { label: "What is De Stijl?", topic: "deStijl" },
          { label: "Tell me more", continue: true },
        ],
      },
      {
        id: "father",
        label: "Who taught you to draw?",
        keywords: { father: 3, taught: 3 },
        variants: [["My father taught me."], ["My father, and my uncle."]],
        chips: [
          { label: "Why only primary colours?", topic: "colour" },
          { label: "What is De Stijl?", topic: "deStijl" },
        ],
      },
    ],
  },
  {
    // It shares a keyword with "greeting", so that a message can weigh the same for both.
    id: "ties",
    title: "Ties",
    layout: "home",
    keywords: { hello: 2 },
    entries: [
      {
        id: "replies",
        variants: [["A tie."], ["Another tie."]],
        chips: [
          { label: "Say hello", topic: "greeting" },
          { label: "Where did you begin?", topic: "early" },
        ],
      },
    ],
  },
];

/** A conversation in which nothing has been said. */
export function newSession() {
  return { lastReply: {}, visits: {}, lastTopic: null, lastEntry: null };
}
