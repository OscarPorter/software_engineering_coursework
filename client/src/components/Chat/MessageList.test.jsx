import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import MessageList from "./MessageList.jsx";

const FIRST = { id: 1, role: "mondrian", text: "Welcome." };
const SECOND = { id: 2, role: "visitor", text: "Why only primary colours?" };

/** Gives the log a size it can be scrolled through, which the test document otherwise lacks. */
function makeScrollable(element, { contentHeight, frameHeight }) {
  Object.defineProperty(element, "scrollHeight", { configurable: true, value: contentHeight });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: frameHeight });
}

describe("MessageList", () => {
  it("shows each message with the name of whoever said it", () => {
    render(<MessageList messages={[FIRST, SECOND]} isTyping={false} />);

    const log = screen.getByRole("log", { name: "Messages" });
    expect(log.querySelectorAll("li")).toHaveLength(2);
    expect(log).toHaveTextContent("Piet Mondrian said: Welcome.");
    expect(log).toHaveTextContent("You said: Why only primary colours?");
  });

  it("shows markup in a message as the words that were typed, and never as markup", () => {
    const hostile = {
      id: 3,
      role: "visitor",
      text: '<img src=x onerror="window.__xss = 1"><script>window.__xss = 1</script>',
    };
    const { container } = render(<MessageList messages={[FIRST, hostile]} isTyping={false} />);

    expect(screen.getByRole("log", { name: "Messages" })).toHaveTextContent(hostile.text);
    expect(container.querySelector("img, script")).toBeNull();
  });

  it("is a live region, so that new replies are announced (requirement N4)", () => {
    render(<MessageList messages={[FIRST]} isTyping={false} />);

    expect(screen.getByRole("log", { name: "Messages" })).toHaveAttribute("aria-live", "polite");
  });

  it("can be focused from the keyboard, so that a long conversation can be scrolled (requirement N3)", () => {
    render(<MessageList messages={[FIRST]} isTyping={false} />);

    const log = screen.getByRole("log", { name: "Messages" });
    expect(log).toHaveAttribute("tabindex", "0");

    // Nothing has a size in this document, so the log cannot be shown to scroll here.
    // That it does, and that the focus lets it be scrolled, was checked in a real browser.
    log.focus();
    expect(log).toHaveFocus();
  });

  it("shows the typing squares only while Mondrian is writing (requirement F10)", () => {
    const { rerender } = render(<MessageList messages={[FIRST]} isTyping={false} />);
    expect(document.querySelector(".typing")).toBeNull();

    rerender(<MessageList messages={[FIRST, SECOND]} isTyping={true} />);
    expect(document.querySelector(".typing")).not.toBeNull();
  });

  it("brings a new message into view for a visitor who is following", () => {
    const { rerender } = render(<MessageList messages={[FIRST]} isTyping={false} />);
    const log = screen.getByRole("log", { name: "Messages" });
    makeScrollable(log, { contentHeight: 500, frameHeight: 100 });
    // At the end of what can be scrolled: 500 of content in 100 of frame.
    log.scrollTop = 400;

    rerender(<MessageList messages={[FIRST, SECOND]} isTyping={false} />);

    // The document the tests run in stores whatever it is set to, where a browser would stop at
    // 400, the end of the scroll. So "followed" is shown by the log being set to its whole height.
    expect(log.scrollTop).toBe(log.scrollHeight);
  });

  it("leaves the log where it is for a visitor who has scrolled up to read", () => {
    const { rerender } = render(<MessageList messages={[FIRST, SECOND]} isTyping={false} />);
    const log = screen.getByRole("log", { name: "Messages" });
    makeScrollable(log, { contentHeight: 500, frameHeight: 100 });
    log.scrollTop = 100;
    fireEvent.scroll(log);

    rerender(<MessageList messages={[FIRST, SECOND, { ...SECOND, id: 3 }]} isTyping={false} />);

    expect(log.scrollTop).toBe(100);
  });

  it("follows a conversation that has started again, even if the visitor had scrolled up", () => {
    const long = Array.from({ length: 8 }, (_, index) => ({
      ...FIRST,
      id: index + 1,
      text: `Line ${index + 1}.`,
    }));
    const { rerender } = render(<MessageList messages={long} isTyping={false} />);
    const log = screen.getByRole("log", { name: "Messages" });
    makeScrollable(log, { contentHeight: 500, frameHeight: 100 });

    // The visitor scrolls up to read, and stays there as the conversation grows.
    log.scrollTop = 100;
    fireEvent.scroll(log);
    rerender(<MessageList messages={[...long, SECOND]} isTyping={false} />);
    expect(log.scrollTop).toBe(100);

    // "Start again": the log is emptied while the greeting is on its way, and then fills again.
    rerender(<MessageList messages={[]} isTyping={true} />);
    rerender(<MessageList messages={long} isTyping={false} />);

    expect(log.scrollTop).toBe(log.scrollHeight);
  });

  it("says how a reply was chosen in plain words, when the server says", () => {
    // What the server sends as `match`, and what the visitor should read.
    const cases = [
      ["intent", 0, "Chosen by the chosen suggestion"],
      ["keywords", 3.5, "Chosen by the words, weight 3.5"],
      ["context", 0, "Chosen by what went before"],
      ["fallback", 0, "No topic weighed enough"],
      ["clarify", 0, "Two topics weighed the same"],
    ];
    for (const [via, score, expected] of cases) {
      const { container, unmount } = render(
        <MessageList messages={[{ ...FIRST, how: { via, score } }]} isTyping={false} />,
      );
      expect(container.querySelector(".message__how")).toHaveTextContent(expected);
      unmount();
    }

    // Without it, nothing is shown.
    const { container } = render(<MessageList messages={[FIRST]} isTyping={false} />);
    expect(container.querySelector(".message__how")).toBeNull();
  });
});
