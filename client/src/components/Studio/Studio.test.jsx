import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, api, MAX_MESSAGE_LENGTH } from "../../api/client.js";
import Studio from "./Studio.jsx";

vi.mock("../../api/client.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    api: {
      startConversation: vi.fn(),
      sendMessage: vi.fn(),
      endConversation: vi.fn(),
    },
  };
});

const GREETING = {
  sessionId: "session-1",
  topic: "greeting",
  entry: "replies",
  messages: ["Welcome. You find me in the middle of a composition."],
  layout: "home",
  chips: [
    { label: "Why only primary colours?", topic: "colour" },
    { label: "What is De Stijl?", topic: "deStijl" },
    { label: "Tell me about New York" },
    { label: "Where did you begin?" },
    // The server offers the guided tour after the greeting's own four.
    { label: "Take me through your life, from the beginning", topic: "life" },
  ],
  sources: [],
  match: { via: "intent", score: 0 },
};

const SOURCE = {
  title: "Piet Mondrian: Wikipedia",
  url: "https://en.wikipedia.org/wiki/Piet_Mondrian",
};

/** A reply in two lines, with a source. */
const COLOUR = {
  sessionId: "session-1",
  topic: "colour",
  entry: "replies",
  messages: ["Red, blue and yellow, with white and black.", "They carry no story."],
  layout: "colour",
  chips: [
    { label: "What is De Stijl?", topic: "deStijl" },
    { label: "Why straight lines?" },
    { label: "Tell me about New York" },
  ],
  sources: [SOURCE],
  match: { via: "keywords", score: 3 },
};

/**
 * A `window.matchMedia` that reports whether the device asks for less movement,
 * and can change its mind. It keeps the listener the page registers, as a
 * browser does, so that a test can send it a change.
 */
function matchMedia(reduced) {
  /** @type {((event: { matches: boolean }) => void)[]} */
  const listeners = [];
  return Object.assign(
    () => ({
      matches: reduced,
      addEventListener(_type, listener) {
        listeners.push(listener);
      },
      removeEventListener() {},
    }),
    {
      deviceChangesTo: (matches) =>
        act(() => listeners.forEach((listener) => listener({ matches }))),
    },
  );
}

/** Renders the studio and waits for the greeting. */
async function openStudio() {
  api.startConversation.mockResolvedValue(GREETING);
  api.endConversation.mockResolvedValue(null);
  const view = render(<Studio />);
  await screen.findByText(GREETING.messages[0]);
  return view;
}

/** The conversation log. */
const log = () => screen.getByRole("log", { name: "Messages" });

describe("Studio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.sendMessage.mockResolvedValue(COLOUR);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("greets the visitor and offers at least three suggested questions (story 1)", async () => {
    await openStudio();

    expect(log()).toHaveTextContent(GREETING.messages[0]);
    expect(
      within(screen.getByRole("group", { name: "Suggested questions" })).getAllByRole("button"),
    ).toHaveLength(5);
  });

  it("sends a chosen question, tells the server where it leads, and shows the reply (requirement F2)", async () => {
    await openStudio();

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));

    await within(log()).findByText(COLOUR.messages[1]);

    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    expect(api.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Why only primary colours?",
        intent: { topic: "colour" },
      }),
    );
    expect(screen.getByRole("button", { name: "Why straight lines?" })).toBeInTheDocument();
  });

  it("shows a reply in several lines, each read out as Mondrian's (requirement F11)", async () => {
    await openStudio();

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));

    const first = await within(log()).findByText(COLOUR.messages[0]);
    const last = await within(log()).findByText(COLOUR.messages[1]);

    expect(first.closest("li")).toHaveTextContent(`Piet Mondrian said: ${COLOUR.messages[0]}`);
    expect(last.closest("li")).toHaveTextContent(`Piet Mondrian said: ${COLOUR.messages[1]}`);
  });

  it("shows where a reply comes from, folded away until wanted (story 2)", async () => {
    await openStudio();

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
    await within(log()).findByText(COLOUR.messages[1]);

    const details = screen.getByText("Where this comes from").closest("details");
    expect(details).not.toHaveAttribute("open");

    fireEvent.click(within(details).getByText("Where this comes from"));

    expect(details.open).toBe(true);
    // The link says for assistive technology that it opens a new tab. How much space the test
    // document puts between the title and those words is not the page's doing, so any is accepted.
    const link = within(details).getByRole("link", {
      name: /^Piet Mondrian: Wikipedia\s*\(opens in a new tab\)$/,
    });
    expect(link).toHaveAttribute("href", SOURCE.url);
  });

  it("sends a typed question and shows the reply (requirement F1)", async () => {
    await openStudio();

    fireEvent.change(screen.getByRole("textbox", { name: "Ask Piet Mondrian" }), {
      target: { value: "tell me about colour" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await within(log()).findByText(COLOUR.messages[1]);

    expect(api.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "session-1", message: "tell me about colour" }),
    );
  });

  it("does not send an empty question", async () => {
    await openStudio();

    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("rearranges the composition to match the topic (requirement F9)", async () => {
    await openStudio();

    const studio = document.querySelector(".studio");
    expect(studio.style.getPropertyValue("--layout-cols")).toBe("1fr 5fr 1.4fr");

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
    await within(log()).findByText(COLOUR.messages[0]);

    expect(studio.style.getPropertyValue("--layout-cols")).toBe("2fr 5fr 1.5fr");
  });

  it("keeps the coloured planes out of the conversation for assistive technology (requirement N4)", async () => {
    await openStudio();

    const planes = document.querySelectorAll(".plane");
    expect(planes).toHaveLength(8);
    for (const plane of planes) expect(plane).toHaveAttribute("aria-hidden", "true");
  });

  it("names every control (requirement N3)", async () => {
    await openStudio();

    expect(screen.getByRole("switch", { name: "Motion" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Start again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Ask Piet Mondrian" })).toBeInTheDocument();
    expect(log()).toBeInTheDocument();
  });

  it("limits a message to the server's maximum (requirement F13)", async () => {
    await openStudio();

    expect(screen.getByRole("textbox", { name: "Ask Piet Mondrian" })).toHaveAttribute(
      "maxLength",
      String(MAX_MESSAGE_LENGTH),
    );
  });

  it("can switch motion off, and remembers the choice (requirement N5)", async () => {
    await openStudio();

    fireEvent.click(screen.getByRole("switch", { name: "Motion" }));

    expect(screen.getByRole("switch", { name: "Motion" })).toHaveAttribute("aria-checked", "false");
    expect(document.documentElement).toHaveAttribute("data-motion", "reduced");
    expect(window.localStorage.getItem("mondrian.motion")).toBe("reduced");
  });

  it("follows the device setting until the visitor chooses (requirement N5)", async () => {
    const device = matchMedia(true);
    vi.stubGlobal("matchMedia", device);
    await openStudio();

    const toggle = () => screen.getByRole("switch", { name: "Motion" });
    // The device asks for less movement, so movement starts switched off.
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    expect(document.documentElement).toHaveAttribute("data-motion", "reduced");

    // The device changes its mind, and the page follows.
    device.deviceChangesTo(false);
    expect(toggle()).toHaveAttribute("aria-checked", "true");

    // The visitor chooses: movement off. From now on the device is not followed.
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-checked", "false");

    device.deviceChangesTo(true);
    device.deviceChangesTo(false);
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    expect(window.localStorage.getItem("mondrian.motion")).toBe("reduced");
  });

  it("shows an error and tries again when a message does not get through", async () => {
    await openStudio();
    api.sendMessage.mockRejectedValueOnce(
      new ApiError("The server could not be reached.", { code: "NETWORK" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("The line has gone quiet. Mondrian did not hear you.");

    fireEvent.click(within(notice).getByRole("button", { name: "Try again" }));

    await within(log()).findByText(COLOUR.messages[1]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("starts the conversation again", async () => {
    await openStudio();
    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
    await within(log()).findByText(COLOUR.messages[1]);

    fireEvent.click(screen.getByRole("button", { name: "Start again" }));

    await waitFor(() => expect(api.startConversation).toHaveBeenCalledTimes(2));
    expect(api.endConversation).toHaveBeenCalledWith("session-1");
    await waitFor(() => expect(within(log()).getAllByRole("listitem")).toHaveLength(1));
  });

  it("shows how a reply was chosen when the address asks for it", async () => {
    window.history.replaceState({}, "", "/?how");
    try {
      const { container } = await openStudio();

      expect(within(log()).getByText("Chosen by the chosen suggestion")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
      await within(log()).findByText(COLOUR.messages[1]);

      const how = within(log()).getByText("Chosen by the words, weight 3");
      // It sits under the reply, on its last line.
      expect(how.closest("li")).toHaveTextContent(COLOUR.messages[1]);
      expect(await axe(container)).toHaveNoViolations();
    } finally {
      window.history.replaceState({}, "", "/");
    }
  });

  it("shows nothing about how a reply was chosen unless the address asks for it", async () => {
    await openStudio();

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
    await within(log()).findByText(COLOUR.messages[1]);

    expect(document.querySelector(".message__how")).toBeNull();
    expect(within(log()).queryByText(/^Chosen by/)).not.toBeInTheDocument();
  });

  it("does not move the focus to the input before the visitor has sent anything (requirement N3)", async () => {
    await openStudio();

    expect(screen.getByRole("textbox", { name: "Ask Piet Mondrian" })).not.toHaveFocus();
  });

  it("keeps the composer closed until a conversation is open", async () => {
    api.startConversation.mockRejectedValueOnce(
      new ApiError("The server could not be reached.", { code: "NETWORK" }),
    );
    api.startConversation.mockResolvedValue(GREETING);
    api.endConversation.mockResolvedValue(null);
    render(<Studio />);

    // The opening failed. There is no conversation to send to, so nothing can be typed.
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Mondrian could not be reached.");
    expect(screen.getByRole("textbox", { name: "Ask Piet Mondrian" })).toBeDisabled();

    // "Try again" opens one, and the composer comes back.
    fireEvent.click(within(notice).getByRole("button", { name: "Try again" }));

    await screen.findByText(GREETING.messages[0]);
    expect(screen.getByRole("textbox", { name: "Ask Piet Mondrian" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("brings the focus back to the input after a reply to a typed question (requirement N3)", async () => {
    await openStudio();
    const input = screen.getByRole("textbox", { name: "Ask Piet Mondrian" });

    fireEvent.change(input, { target: { value: "tell me about colour" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    // While the reply is on its way the input cannot be used, and a browser takes the focus off a control
    // that cannot be used. Do the same here, whatever this document has done with it.
    await waitFor(() => expect(input).toBeDisabled());
    input.blur();
    expect(document.body).toHaveFocus();

    await within(log()).findByText(COLOUR.messages[1]);

    // The reply's own pause before its last line can eat the usual one-second
    // window when the machine is busy, so the wait here is given a wider one.
    // The state that matters - the input holding the focus again - is the same.
    await waitFor(() => expect(input).toHaveFocus(), { timeout: 3000 });
  });

  it("brings the focus back to the input after a reply to a chosen suggestion (requirement N3)", async () => {
    await openStudio();
    const input = screen.getByRole("textbox", { name: "Ask Piet Mondrian" });
    const suggestion = screen.getByRole("button", { name: "Why only primary colours?" });
    suggestion.focus();

    // The suggestion the visitor chose disappears while the reply is on its way, and the focus goes with it.
    // Wait for that, as for any other change: reading it at one instant failed once in eight runs.
    fireEvent.click(suggestion);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Why only primary colours?" })).toBeNull(),
    );
    await waitFor(() => expect(document.body).toHaveFocus());

    await within(log()).findByText(COLOUR.messages[1]);

    // Wider window as above: the reply pauses for its lines, and a busy machine
    // can exceed the default one second. This test failed once in eight runs on
    // 29 November and once in this branch's first full run.
    await waitFor(() => expect(input).toHaveFocus(), { timeout: 3000 });
  });

  it("brings the focus back to the input after a message that did not get through is sent again", async () => {
    await openStudio();
    const input = screen.getByRole("textbox", { name: "Ask Piet Mondrian" });
    api.sendMessage.mockRejectedValueOnce(
      new ApiError("The server could not be reached.", { code: "NETWORK" }),
    );
    fireEvent.change(input, { target: { value: "tell me about colour" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const notice = await screen.findByRole("alert");
    const again = within(notice).getByRole("button", { name: "Try again" });
    again.focus();
    fireEvent.click(again);

    await within(log()).findByText(COLOUR.messages[1]);

    // Wider window, as in the tests above.
    await waitFor(() => expect(input).toHaveFocus(), { timeout: 3000 });
  });

  it("leaves the focus where the visitor moved it while a reply was on its way (requirement N3)", async () => {
    await openStudio();
    const input = screen.getByRole("textbox", { name: "Ask Piet Mondrian" });

    fireEvent.change(input, { target: { value: "tell me about colour" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    // While the reply is on its way, the visitor moves to another control.
    await waitFor(() => expect(input).toBeDisabled());
    const elsewhere = screen.getByRole("button", { name: "Start again" });
    elsewhere.focus();

    await within(log()).findByText(COLOUR.messages[1]);
    await waitFor(() => expect(input).toBeEnabled());

    expect(elsewhere).toHaveFocus();
  });

  it("brings the sources into view when they are opened", async () => {
    await openStudio();

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
    await within(log()).findByText(COLOUR.messages[1]);

    const details = screen.getByText("Where this comes from").closest("details");
    const summary = () => within(details).getByText("Where this comes from");
    // Nothing has a size in this document, so the browser's own scrolling cannot be shown here.
    // That the opened panel comes into view was checked in a real browser. The call is what can be checked.
    details.scrollIntoView = vi.fn();

    /** Resolves when the document announces that the panel has changed. */
    const announced = () =>
      new Promise((resolve) => details.addEventListener("toggle", resolve, { once: true }));

    // The document the tests run in announces the change a moment after the click, as a browser does,
    // though not at once. The page listens for that, so the test waits for it rather than reading at once.
    const opening = announced();
    fireEvent.click(summary());
    expect(details.open).toBe(true);
    await opening;
    expect(details.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(details.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

    // Closing the panel is announced in the same way, and moves nothing.
    const closing = announced();
    fireEvent.click(summary());
    expect(details.open).toBe(false);
    await closing;
    expect(details.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const { container } = await openStudio();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations once a reply with its sources is shown", async () => {
    const { container } = await openStudio();

    fireEvent.click(screen.getByRole("button", { name: "Why only primary colours?" }));
    await within(log()).findByText(COLOUR.messages[1]);

    expect(await axe(container)).toHaveNoViolations();
  });
});
