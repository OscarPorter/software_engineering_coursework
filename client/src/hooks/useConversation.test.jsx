import { act, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, api } from "../api/client.js";
import {
  Status,
  computeGrayedTopicIds,
  isSuggestionGrayed,
  recordChipClick,
  recordHeardTurn,
  typingDelayFor,
  useConversation,
} from "./useConversation.js";

vi.mock("../api/client.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    api: {
      startConversation: vi.fn(),
      sendMessage: vi.fn(),
      endConversation: vi.fn(),
      getGraph: vi.fn(),
    },
  };
});

/** The shape of a small conversation: the greeting, and colour, which leads nowhere further. */
const GRAPH = {
  topics: [
    { id: "greeting", entryIds: ["replies"], childTopicIds: ["colour"] },
    { id: "colour", entryIds: ["replies"], childTopicIds: [] },
  ],
};

/** Nothing heard yet. */
const NOTHING_HEARD = {
  topicIds: new Set(),
  entryKeys: new Set(),
  clickedChipLabels: new Set(),
};

const SOURCES = [{ title: "Piet Mondrian", url: "https://en.wikipedia.org/wiki/Piet_Mondrian" }];

const GREETING = {
  sessionId: "session-1",
  topic: "greeting",
  entry: "replies",
  messages: ["Welcome.", "What would you like to know?"],
  layout: "home",
  chips: [{ label: "Why only primary colours?", topic: "colour" }],
  sources: [],
  match: { via: "intent", score: 0 },
};

/** A reply in two lines, with a source. */
const REPLY = {
  sessionId: "session-1",
  topic: "colour",
  entry: "replies",
  messages: ["Red, blue and yellow.", "They carry no story."],
  layout: "colour",
  chips: [{ label: "What is De Stijl?", topic: "deStijl" }],
  sources: SOURCES,
  match: { via: "keywords", score: 3 },
};

/** A pause that would never end, to show what happens while a line is waited for. */
const endlessPause = () => 60_000;

/** Opens a conversation and waits for the greeting. */
async function openConversation(options) {
  api.startConversation.mockResolvedValue(GREETING);
  const rendered = renderHook(() => useConversation(options));
  await waitFor(() => expect(rendered.result.current.status).toBe(Status.READY));
  return rendered;
}

/** Lets everything that is waiting on a promise run, without waiting for timers. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Each message as "who: what". */
const transcript = (result) => result.current.messages.map((m) => `${m.role}: ${m.text}`);

describe("typingDelayFor", () => {
  it("is never shorter than a short pause", () => {
    expect(typingDelayFor("")).toBe(350);
  });

  it("never keeps the visitor waiting for more than about a second (requirement N1)", () => {
    expect(typingDelayFor("x".repeat(5000))).toBe(900);
  });

  it("is longer for a longer line", () => {
    expect(typingDelayFor("x".repeat(100))).toBeGreaterThan(typingDelayFor("x".repeat(10)));
  });
});

describe("recordHeardTurn", () => {
  it("notes the topic of a reply, and its entry by the server's own topicId/entryId key", () => {
    const heard = recordHeardTurn(NOTHING_HEARD, REPLY);

    expect([...heard.topicIds]).toEqual(["colour"]);
    expect([...heard.entryKeys]).toEqual(["colour/replies"]);
    expect([...heard.clickedChipLabels]).toEqual([]);
  });

  it("notes nothing for a reply in the server's own voice", () => {
    expect(recordHeardTurn(NOTHING_HEARD, { ...REPLY, topic: "fallback" })).toBe(NOTHING_HEARD);
    expect(recordHeardTurn(NOTHING_HEARD, { ...REPLY, topic: "clarify" })).toBe(NOTHING_HEARD);
  });

  it("notes nothing for a reply that names no topic", () => {
    expect(recordHeardTurn(NOTHING_HEARD, { ...REPLY, topic: undefined })).toBe(NOTHING_HEARD);
    expect(recordHeardTurn(NOTHING_HEARD, undefined)).toBe(NOTHING_HEARD);
  });

  it("notes the topic alone when the reply names no entry", () => {
    const heard = recordHeardTurn(NOTHING_HEARD, { ...REPLY, entry: undefined });

    expect([...heard.topicIds]).toEqual(["colour"]);
    expect([...heard.entryKeys]).toEqual([]);
  });

  it("returns the same record when the reply was already heard", () => {
    const heard = recordHeardTurn(NOTHING_HEARD, REPLY);

    expect(recordHeardTurn(heard, REPLY)).toBe(heard);
  });

  it("does not change the record it was given", () => {
    recordHeardTurn(NOTHING_HEARD, REPLY);

    expect(NOTHING_HEARD.topicIds.size).toBe(0);
    expect(NOTHING_HEARD.entryKeys.size).toBe(0);
  });
});

describe("recordChipClick", () => {
  it("notes a suggestion that is only words, by its label", () => {
    const heard = recordChipClick(NOTHING_HEARD, { label: "Were you ever lonely?" });

    expect([...heard.clickedChipLabels]).toEqual(["Were you ever lonely?"]);
    expect(heard.topicIds).toBe(NOTHING_HEARD.topicIds);
  });

  it("notes nothing for a suggestion that names a topic: that is heard with its reply", () => {
    expect(recordChipClick(NOTHING_HEARD, { label: "Why only primary colours?", topic: "colour" })).toBe(
      NOTHING_HEARD,
    );
  });

  it("notes nothing for a suggestion that continues the topic", () => {
    expect(recordChipClick(NOTHING_HEARD, { label: "Tell me more", continue: true })).toBe(NOTHING_HEARD);
  });

  it("notes nothing when no suggestion was chosen", () => {
    expect(recordChipClick(NOTHING_HEARD, undefined)).toBe(NOTHING_HEARD);
  });

  it("returns the same record when the label was already noted", () => {
    const heard = recordChipClick(NOTHING_HEARD, { label: "Were you ever lonely?" });

    expect(recordChipClick(heard, { label: "Were you ever lonely?" })).toBe(heard);
  });
});

/** A record of having heard the given topics, and the given topicId/entryId entries. */
function heardOf({ topicIds = [], entryKeys = [], clickedChipLabels = [] } = {}) {
  return {
    topicIds: new Set(topicIds),
    entryKeys: new Set(entryKeys),
    clickedChipLabels: new Set(clickedChipLabels),
  };
}

/**
 * A shape with a parent and a circle in it, like the real one:
 * victory leads to the leaf colour and to jazz; jazz leads back to victory.
 */
const CIRCLE_GRAPH = {
  topics: [
    { id: "colour", entryIds: ["replies"], childTopicIds: [] },
    { id: "deStijl", entryIds: ["replies"], childTopicIds: [] },
    { id: "lines", entryIds: ["straight", "lozenge"], childTopicIds: ["colour", "deStijl"] },
    { id: "victory", entryIds: ["unfinished", "tape"], childTopicIds: ["colour", "jazz"] },
    { id: "jazz", entryIds: ["music", "dancing"], childTopicIds: ["victory"] },
  ],
};

describe("computeGrayedTopicIds", () => {
  it("grays nothing when the shape is not known", () => {
    expect(computeGrayedTopicIds(null, heardOf({ topicIds: ["colour"] })).size).toBe(0);
    expect(computeGrayedTopicIds(undefined, heardOf({ topicIds: ["colour"] })).size).toBe(0);
  });

  it("grays nothing before anything is heard", () => {
    expect(computeGrayedTopicIds(CIRCLE_GRAPH, heardOf()).size).toBe(0);
  });

  it("grays a topic that leads nowhere further as soon as it is heard", () => {
    const grayed = computeGrayedTopicIds(CIRCLE_GRAPH, heardOf({ topicIds: ["colour"] }));

    expect([...grayed]).toEqual(["colour"]);
  });

  it("does not gray a parent only because it was heard", () => {
    const grayed = computeGrayedTopicIds(
      CIRCLE_GRAPH,
      heardOf({ topicIds: ["lines"], entryKeys: ["lines/straight"] }),
    );

    expect(grayed.has("lines")).toBe(false);
  });

  it("does not gray a parent while one of the topics it leads to is not grayed", () => {
    const grayed = computeGrayedTopicIds(CIRCLE_GRAPH, heardOf({ topicIds: ["colour"] }));

    expect(grayed.has("lines")).toBe(false);
  });

  it("grays a parent once every topic it leads to is grayed, even if it was never heard", () => {
    const grayed = computeGrayedTopicIds(CIRCLE_GRAPH, heardOf({ topicIds: ["colour", "deStijl"] }));

    expect(grayed.has("lines")).toBe(true);
  });

  it("grays a parent once every entry of it is heard, which is how a circle grays", () => {
    // jazz leads only to victory, and victory leads back to jazz: neither can wait for the other.
    const grayed = computeGrayedTopicIds(
      CIRCLE_GRAPH,
      heardOf({ topicIds: ["jazz"], entryKeys: ["jazz/music", "jazz/dancing"] }),
    );

    expect(grayed.has("jazz")).toBe(true);
    // victory also leads to colour, which has not been heard.
    expect(grayed.has("victory")).toBe(false);
  });

  it("carries graying up through a circle once it is broken", () => {
    const grayed = computeGrayedTopicIds(
      CIRCLE_GRAPH,
      heardOf({ topicIds: ["colour", "jazz"], entryKeys: ["jazz/music", "jazz/dancing"] }),
    );

    // jazz grayed by its entries; then victory, whose topics colour and jazz are both grayed.
    expect(grayed.has("victory")).toBe(true);
  });

  it("is not held back by a topic the shape does not hold", () => {
    const graph = {
      topics: [
        { id: "colour", entryIds: ["replies"], childTopicIds: [] },
        { id: "lines", entryIds: ["straight"], childTopicIds: ["colour", "missing"] },
      ],
    };

    const grayed = computeGrayedTopicIds(graph, heardOf({ topicIds: ["colour"] }));

    expect(grayed.has("lines")).toBe(true);
  });
});

describe("isSuggestionGrayed", () => {
  const grayedTopicIds = new Set(["colour"]);

  it("grays a suggestion whose topic is grayed", () => {
    expect(isSuggestionGrayed({ label: "Why only primary colours?", topic: "colour" }, grayedTopicIds, heardOf())).toBe(
      true,
    );
  });

  it("does not gray a suggestion whose topic is not grayed", () => {
    expect(isSuggestionGrayed({ label: "What is De Stijl?", topic: "deStijl" }, grayedTopicIds, heardOf())).toBe(
      false,
    );
  });

  it("grays a suggestion whose entry has been heard, though the rest of its topic has not", () => {
    const suggestion = { label: "Why straight lines?", topic: "lines", entry: "straight" };

    expect(isSuggestionGrayed(suggestion, new Set(), heardOf())).toBe(false);
    expect(isSuggestionGrayed(suggestion, new Set(), heardOf({ entryKeys: ["lines/straight"] }))).toBe(true);
  });

  it("does not gray a suggestion for another entry of a topic that was heard", () => {
    const suggestion = { label: "How did your lines change?", topic: "lines", entry: "evolution" };

    expect(isSuggestionGrayed(suggestion, new Set(), heardOf({ topicIds: ["lines"], entryKeys: ["lines/straight"] }))).toBe(
      false,
    );
  });

  it("never grays a suggestion that continues the topic", () => {
    const heard = heardOf({ clickedChipLabels: ["Tell me more"] });

    expect(isSuggestionGrayed({ label: "Tell me more", continue: true }, grayedTopicIds, heard)).toBe(false);
  });

  it("grays a suggestion that is only words once it has been chosen", () => {
    const suggestion = { label: "Were you ever lonely?" };

    expect(isSuggestionGrayed(suggestion, grayedTopicIds, heardOf())).toBe(false);
    expect(
      isSuggestionGrayed(suggestion, grayedTopicIds, heardOf({ clickedChipLabels: ["Were you ever lonely?"] })),
    ).toBe(true);
  });
});

describe("useConversation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.sendMessage.mockResolvedValue(REPLY);
    api.endConversation.mockResolvedValue(null);
    api.getGraph.mockResolvedValue(GRAPH);
  });

  it("opens the conversation with Mondrian's greeting", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
    ]);
    expect(result.current.chips).toEqual([{ label: "Why only primary colours?", topic: "colour" }]);
    expect(result.current.layout).toBe("home");
    expect(result.current.ready).toBe(true);
    expect(result.current.isTyping).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("shows that Mondrian is writing while the greeting is on its way", async () => {
    let answer;
    api.startConversation.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );

    const { result } = renderHook(() => useConversation({ typingDelay: () => 0 }));

    expect(result.current.isTyping).toBe(true);
    expect(result.current.ready).toBe(false);

    await act(async () => {
      answer(GREETING);
    });

    expect(result.current.ready).toBe(true);
    expect(result.current.isTyping).toBe(false);
  });

  it("sends a typed message, then shows the reply", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      await result.current.send("  Why only primary colours?  ");
    });

    expect(api.sendMessage).toHaveBeenCalledWith({
      sessionId: "session-1",
      message: "Why only primary colours?",
      intent: undefined,
      signal: expect.any(AbortSignal),
    });
    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
      "visitor: Why only primary colours?",
      "mondrian: Red, blue and yellow.",
      "mondrian: They carry no story.",
    ]);
    expect(result.current.chips).toEqual([{ label: "What is De Stijl?", topic: "deStijl" }]);
    expect(result.current.layout).toBe("colour");
    expect(result.current.status).toBe(Status.READY);
  });

  it("follows a conversation the server replaced, instead of writing to the old one", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    // A conversation left alone expires on the server, which answers from a new
    // one of its own making. The reply says so, by naming another conversation.
    const replacement = { ...REPLY, sessionId: "session-2" };
    api.sendMessage.mockResolvedValueOnce(replacement);

    await act(async () => {
      await result.current.send("colours");
    });
    await act(async () => {
      await result.current.send("tell me more");
    });

    expect(api.sendMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ sessionId: "session-2", message: "tell me more" }),
    );
  });

  it("shows a reply in several lines, one after another, without being asked (requirement F11)", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.messages.at(-2).text).toBe("Red, blue and yellow.");
    expect(result.current.messages.at(-1).text).toBe("They carry no story.");
    // The sources belong to the last line of the reply.
    expect(result.current.messages.at(-1).sources).toEqual(SOURCES);
    expect(result.current.messages.at(-2).sources).toBeUndefined();
  });

  it("records how a reply was chosen when asked", async () => {
    const { result } = await openConversation({ typingDelay: () => 0, showHow: true });

    // The greeting is a reply too: its last line says how it was chosen.
    expect(result.current.messages.at(-1).how).toEqual({ via: "intent", score: 0 });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.messages.at(-1).text).toBe("They carry no story.");
    expect(result.current.messages.at(-1).how).toEqual({ via: "keywords", score: 3 });
    // It belongs to the last line of the reply, and to no other.
    expect(result.current.messages.at(-2).how).toBeUndefined();
  });

  it("records nothing about how a reply was chosen unless asked", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.messages.every((message) => message.how === undefined)).toBe(true);
  });

  it("keeps the … up until each line is due, and holds back what is not (requirement F10)", async () => {
    const { result } = await openConversation({
      typingDelay: (line) => (line.startsWith("They") ? endlessPause() : 0),
    });

    await act(async () => {
      result.current.send("colours");
      await settle();
    });

    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
      "visitor: colours",
      "mondrian: Red, blue and yellow.",
    ]);
    expect(result.current.isTyping).toBe(true);
    expect(result.current.ready).toBe(false);
    expect(result.current.chips).toEqual([]);
    // The composition has already changed with the first line.
    expect(result.current.layout).toBe("colour");
  });

  it("skips the pauses when the visitor prefers less movement (requirement N5)", async () => {
    const { result } = await openConversation({ reducedMotion: true, typingDelay: endlessPause });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.messages.at(-1).text).toBe("They carry no story.");
  });

  it("sends where a chosen suggestion leads, so that it cannot be mistaken for another", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    const suggestion = { label: "What is De Stijl?", topic: "deStijl" };

    await act(async () => {
      await result.current.send(suggestion.label, suggestion);
    });

    expect(api.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ message: "What is De Stijl?", intent: { topic: "deStijl" } }),
    );
    expect(transcript(result)).toContain("visitor: What is De Stijl?");
  });

  it("sends a suggestion that says to continue as a request to continue", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      await result.current.send("Tell me more", { label: "Tell me more", continue: true });
    });

    expect(api.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Tell me more", intent: { continue: true } }),
    );
  });

  it("sends nothing extra for a suggestion that is only text", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      await result.current.send("Why straight lines?", { label: "Why straight lines?" });
    });

    expect(api.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ intent: undefined }));
  });

  it("ignores an empty message", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      await result.current.send("   ");
    });

    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it("accepts only one message at a time", async () => {
    let answer;
    api.sendMessage.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result } = await openConversation({ typingDelay: () => 0 });

    await act(async () => {
      result.current.send("first");
      await settle();
    });
    await act(async () => {
      await result.current.send("second");
    });

    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    expect(result.current.ready).toBe(false);

    await act(async () => {
      answer(REPLY);
    });

    expect(result.current.ready).toBe(true);
  });

  it("takes back a message that did not get through, offers to try again, and tries it the same way", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    api.sendMessage.mockRejectedValueOnce(
      new ApiError("The server could not be reached.", { code: "NETWORK" }),
    );
    const suggestion = { label: "Why only primary colours?", topic: "colour" };

    await act(async () => {
      await result.current.send(suggestion.label, suggestion);
    });

    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
    ]);
    expect(result.current.status).toBe(Status.FAILED);
    expect(result.current.error).toEqual({
      text: "The line has gone quiet. Mondrian did not hear you.",
      canRetry: true,
    });
    expect(result.current.isTyping).toBe(false);
    expect(result.current.ready).toBe(true);

    await act(async () => {
      await result.current.retry();
    });

    expect(api.sendMessage).toHaveBeenCalledTimes(2);
    expect(api.sendMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: "Why only primary colours?",
        intent: { topic: "colour" },
      }),
    );
    expect(result.current.messages.at(-1).text).toBe("They carry no story.");
    expect(result.current.error).toBeNull();
  });

  it("takes back a message even when the server's body calls the failure cancelled", async () => {
    // Nothing here cancelled the request. A body that names the code ABORTED
    // is not the truth of this conversation, so the message must come back
    // with the notice, not leave the conversation stuck as sending.
    const { result } = await openConversation({ typingDelay: () => 0 });
    api.sendMessage.mockRejectedValueOnce(
      new ApiError("The request was cancelled.", { code: "ABORTED" }),
    );

    await act(async () => {
      await result.current.send("colours");
    });

    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
    ]);
    expect(result.current.status).toBe(Status.FAILED);
    expect(result.current.isTyping).toBe(false);
    expect(result.current.error).toEqual({
      text: "The line has gone quiet. Mondrian did not hear you.",
      canRetry: true,
    });
  });

  it("explains when messages arrive too quickly", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    api.sendMessage.mockRejectedValueOnce(
      new ApiError("Too many requests", { code: "RATE_LIMITED", status: 429 }),
    );

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.error.text).toBe(
      "You are asking faster than Mondrian can answer. Wait a moment, then try again.",
    );
  });

  it("does not end a turn silently if the server sends no line", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    api.sendMessage.mockResolvedValueOnce({ ...REPLY, messages: [] });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.status).toBe(Status.READY);
    expect(result.current.isTyping).toBe(false);
    expect(result.current.messages.at(-1).role).toBe("mondrian");
  });

  it("does not end a turn silently if the server sends lines that are not a list", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    api.sendMessage.mockResolvedValueOnce({ ...REPLY, messages: "Red, blue and yellow." });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.status).toBe(Status.READY);
    expect(result.current.messages.at(-1).role).toBe("mondrian");
    expect(result.current.isTyping).toBe(false);
  });

  it("reports when the conversation cannot be opened, and can try again", async () => {
    api.startConversation.mockRejectedValueOnce(
      new ApiError("The server could not be reached.", { code: "NETWORK" }),
    );
    const { result } = renderHook(() => useConversation({ typingDelay: () => 0 }));

    await waitFor(() => expect(result.current.status).toBe(Status.FAILED));

    expect(result.current.messages).toEqual([]);
    expect(result.current.isTyping).toBe(false);
    expect(result.current.error.text).toBe("Mondrian could not be reached.");

    api.startConversation.mockResolvedValue(GREETING);
    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.status).toBe(Status.READY);
  });

  it("refuses an opening that names no conversation", async () => {
    // A conversation is what the server names with an id. An opening that
    // does not name one cannot be joined, whatever else it says.
    api.startConversation.mockResolvedValueOnce({
      ...GREETING,
      sessionId: undefined,
    });
    const { result } = renderHook(() => useConversation({ typingDelay: () => 0 }));

    await waitFor(() => expect(result.current.status).toBe(Status.FAILED));

    expect(result.current.messages).toEqual([]);
    expect(result.current.error.text).toBe("Mondrian could not be reached.");

    api.startConversation.mockResolvedValue(GREETING);
    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.status).toBe(Status.READY);
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it("says to wait when the opening itself is asked for too quickly", async () => {
    api.startConversation.mockRejectedValueOnce(
      new ApiError("Too many requests", { code: "RATE_LIMITED", status: 429 }),
    );
    const { result } = renderHook(() => useConversation({ typingDelay: () => 0 }));

    await waitFor(() => expect(result.current.status).toBe(Status.FAILED));

    expect(result.current.error.text).toBe(
      "You are asking faster than Mondrian can answer. Wait a moment, then try again.",
    );
  });

  it("opens one conversation when React mounts it twice to check its clean-up", async () => {
    // In development React mounts a component, takes it away at once, and
    // mounts it again, to shake out what is not cleaned up. The first opening
    // must be given up on, and the conversation must end up the second one's.
    api.startConversation.mockResolvedValue(GREETING);
    const { result } = renderHook(() => useConversation({ typingDelay: () => 0 }), {
      wrapper: StrictMode,
    });

    await waitFor(() => expect(result.current.status).toBe(Status.READY));

    expect(api.startConversation).toHaveBeenCalledTimes(2);
    // The first opening was cancelled. The second was not.
    expect(api.startConversation.mock.calls[0][0].signal.aborted).toBe(true);
    expect(api.startConversation.mock.calls[1][0].signal.aborted).toBe(false);
    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
    ]);
  });

  it("starts again while the opening is still on its way", async () => {
    api.startConversation.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useConversation({ typingDelay: () => 0 }));
    await settle();

    api.startConversation.mockResolvedValue(GREETING);
    await act(async () => {
      result.current.restart();
    });

    expect(api.startConversation).toHaveBeenCalledTimes(2);
    // There was no conversation to end yet, so the server is asked to end none.
    expect(api.endConversation).not.toHaveBeenCalled();
    expect(result.current.status).toBe(Status.READY);
  });

  it("starts again from the beginning", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    await act(async () => {
      await result.current.send("colours");
    });

    api.startConversation.mockResolvedValue(GREETING);
    await act(async () => {
      result.current.restart();
    });

    expect(api.endConversation).toHaveBeenCalledWith("session-1");
    expect(api.startConversation).toHaveBeenCalledTimes(2);
    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
    ]);
    expect(result.current.layout).toBe("home");
  });

  it("stops showing the rest of a reply when the conversation is started again", async () => {
    const { result } = await openConversation({
      typingDelay: (line) => (line.startsWith("They") ? endlessPause() : 0),
    });
    await act(async () => {
      result.current.send("colours");
      await settle();
    });
    expect(result.current.messages.at(-1).text).toBe("Red, blue and yellow.");

    api.startConversation.mockResolvedValue(GREETING);
    await act(async () => {
      result.current.restart();
    });

    expect(transcript(result)).toEqual([
      "mondrian: Welcome.",
      "mondrian: What would you like to know?",
    ]);
    expect(result.current.isTyping).toBe(false);
  });

  it("cancels its request when the component goes away", async () => {
    let answer;
    api.startConversation.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { unmount } = renderHook(() => useConversation({ typingDelay: () => 0 }));
    const signal = api.startConversation.mock.calls[0][0].signal;

    unmount();

    expect(signal.aborted).toBe(true);
    await act(async () => {
      answer(GREETING);
    });
  });

  it("cancels a reply that is on its way when the component goes away", async () => {
    const { result, unmount } = await openConversation({ typingDelay: () => 0 });
    // A reply that never arrives.
    api.sendMessage.mockReturnValue(new Promise(() => {}));
    await act(async () => {
      result.current.send("colours");
      await settle();
    });
    const signal = api.sendMessage.mock.calls[0][0].signal;

    unmount();

    expect(signal.aborted).toBe(true);
  });

  it("shows a reply that arrives without suggestions or sources", async () => {
    const { result } = await openConversation({ typingDelay: () => 0 });
    api.sendMessage.mockResolvedValueOnce({ ...REPLY, chips: undefined, sources: undefined });

    await act(async () => {
      await result.current.send("colours");
    });

    expect(result.current.messages.at(-1).text).toBe("They carry no story.");
    expect(result.current.chips).toEqual([]);
    expect(result.current.messages.at(-1).sources).toBeUndefined();
    expect(result.current.status).toBe(Status.READY);
  });

  describe("what the visitor has heard", () => {
    it("counts the greeting as heard once it has been given", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });

      expect([...result.current.heard.topicIds]).toEqual(["greeting"]);
      expect([...result.current.heard.entryKeys]).toEqual(["greeting/replies"]);
    });

    it("adds each reply's topic and entry, whether the question was typed or chosen", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });

      await act(async () => {
        await result.current.send("colours");
      });

      expect([...result.current.heard.topicIds]).toEqual(["greeting", "colour"]);
      expect([...result.current.heard.entryKeys]).toEqual(["greeting/replies", "colour/replies"]);
    });

    it("hears a reply only with its last line", async () => {
      const { result } = await openConversation({
        typingDelay: (line) => (line.startsWith("They") ? endlessPause() : 0),
      });

      await act(async () => {
        result.current.send("colours");
        await settle();
      });

      expect(result.current.messages.at(-1).text).toBe("Red, blue and yellow.");
      expect(result.current.heard.topicIds.has("colour")).toBe(false);
    });

    it("hears nothing from a reply in the server's own voice", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });
      api.sendMessage.mockResolvedValueOnce({ ...REPLY, topic: "fallback", entry: undefined });

      await act(async () => {
        await result.current.send("what is the weather?");
      });

      expect([...result.current.heard.topicIds]).toEqual(["greeting"]);
    });

    it("notes a chosen suggestion that is only words once it is answered", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });

      await act(async () => {
        await result.current.send("Were you ever lonely?", { label: "Were you ever lonely?" });
      });

      expect([...result.current.heard.clickedChipLabels]).toEqual(["Were you ever lonely?"]);
    });

    it("notes nothing about a chosen suggestion whose message did not get through", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });
      api.sendMessage.mockRejectedValueOnce(new ApiError("Down.", { status: 503 }));

      await act(async () => {
        await result.current.send("Were you ever lonely?", { label: "Were you ever lonely?" });
      });

      expect(result.current.heard.clickedChipLabels.size).toBe(0);
    });

    it("forgets everything when the conversation is started again", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });
      await act(async () => {
        await result.current.send("colours");
      });

      api.startConversation.mockResolvedValue(GREETING);
      await act(async () => {
        result.current.restart();
      });

      expect([...result.current.heard.topicIds]).toEqual(["greeting"]);
      expect(api.getGraph).toHaveBeenCalledTimes(2);
    });

    it("asks for the conversation's shape when it opens", async () => {
      await openConversation({ typingDelay: () => 0 });

      expect(api.getGraph).toHaveBeenCalledTimes(1);
    });

    it("grays an offered suggestion once its topic has been heard", async () => {
      const { result } = await openConversation({ typingDelay: () => 0 });
      const colourSuggestion = { label: "Why only primary colours?", topic: "colour" };

      expect(result.current.isChipGrayed(colourSuggestion)).toBe(false);

      await act(async () => {
        await result.current.send("colours");
      });

      expect(result.current.isChipGrayed(colourSuggestion)).toBe(true);
    });

    it("keeps an answered question gray after the visitor asks Mondrian to go on", async () => {
      const STRAIGHT = {
        ...REPLY,
        topic: "lines",
        entry: "straight",
        chips: [{ label: "Tell me more", continue: true }],
      };
      // Going on, he names the question already answered among his suggestions.
      const EVOLUTION = {
        ...REPLY,
        topic: "lines",
        entry: "evolution",
        chips: [{ label: "Why straight lines?", topic: "lines", entry: "straight" }],
      };
      const { result } = await openConversation({ typingDelay: () => 0 });

      api.sendMessage.mockResolvedValueOnce(STRAIGHT);
      await act(async () => {
        await result.current.send("Why straight lines?");
      });
      api.sendMessage.mockResolvedValueOnce(EVOLUTION);
      await act(async () => {
        await result.current.send("Tell me more", { label: "Tell me more", continue: true });
      });

      expect(result.current.isChipGrayed(EVOLUTION.chips[0])).toBe(true);
    });

    it("grays nothing when the conversation's shape cannot be had", async () => {
      api.getGraph.mockRejectedValue(new ApiError("Not found.", { status: 404 }));
      const { result } = await openConversation({ typingDelay: () => 0 });

      await act(async () => {
        await result.current.send("colours");
      });

      expect(result.current.isChipGrayed({ label: "Why only primary colours?", topic: "colour" })).toBe(false);
    });

    it("carries on as usual when the conversation's shape cannot be had", async () => {
      api.getGraph.mockRejectedValue(new ApiError("Not found.", { status: 404 }));
      const { result } = await openConversation({ typingDelay: () => 0 });

      await act(async () => {
        await result.current.send("colours");
      });

      expect(result.current.error).toBeNull();
      expect(result.current.messages.at(-1).text).toBe("They carry no story.");
    });
  });
});
