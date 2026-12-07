import { useEffect, useRef } from "react";
import Message from "./Message.jsx";
import TypingIndicator from "./TypingIndicator.jsx";
import "./MessageList.css";

/** How close to the newest message a visitor must be to count as following the conversation. */
const FOLLOWING_DISTANCE_PX = 40;

/**
 * Keeps the newest message in view for a visitor who is following the
 * conversation, and leaves the log alone for a visitor who has scrolled up to
 * read something earlier.
 *
 * The log is also followed whenever its own size changes, because the
 * composition around it moves when the topic changes.
 *
 * @param {string} latest - Changes whenever something is added to the log.
 * @param {boolean} emptied - Whether the log now holds nothing, as when the visitor starts again.
 * @returns {import("react").RefObject<HTMLDivElement | null>} The log's element.
 */
function useScrollToBottom(latest, emptied) {
  const list = useRef(null);

  /** Whether the visitor is at the newest message. */
  const following = useRef(true);

  useEffect(() => {
    const element = list.current;
    if (!element) return undefined;

    // A conversation that has started again is followed from its first line, wherever the visitor had
    // scrolled in the one before. Nothing else sets this right: a visitor at the top of the old log is
    // still at the top, so no scroll event comes to say that they are no longer reading back.
    if (emptied) following.current = true;

    /** @returns {number} How far the newest message is below the visible area. */
    const distanceFromEnd = () => element.scrollHeight - element.scrollTop - element.clientHeight;

    /** Brings the newest message into view, unless the visitor has scrolled away from it. */
    const follow = () => {
      if (following.current) element.scrollTop = element.scrollHeight;
    };

    /** Notes whether the visitor is still at the newest message. */
    const notePosition = () => {
      following.current = distanceFromEnd() <= FOLLOWING_DISTANCE_PX;
    };

    follow();
    element.addEventListener("scroll", notePosition);

    // The log changes size while the composition moves, so keep following it.
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(follow) : null;
    observer?.observe(element);

    return () => {
      element.removeEventListener("scroll", notePosition);
      observer?.disconnect();
    };
  }, [latest, emptied]);

  return list;
}

/**
 * The conversation so far.
 *
 * The log is a live region: a new reply is read out by screen readers without
 * the rest of the page being repeated (requirement N4).
 *
 * It can also take focus from the keyboard (requirement N3). Once a
 * conversation is long, the log scrolls, and a visitor who cannot use a pointer
 * must be able to scroll it: it is reached with Tab and scrolled with the arrow
 * keys. The automated tests cannot show the need for this, because nothing has
 * a size in the document they run in; it was found by scanning the real page.
 *
 * @param {{ messages: import("../../hooks/useConversation.js").Message[], isTyping: boolean }} props
 */
export default function MessageList({ messages, isTyping }) {
  const list = useScrollToBottom(`${messages.length}-${isTyping}`, messages.length === 0);

  return (
    <div
      className="message-list"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-label="Messages"
      tabIndex={0}
      ref={list}
    >
      <ul className="message-list__items" role="list">
        {messages.map((message) => (
          <Message key={message.id} message={message} />
        ))}
      </ul>

      {isTyping && <TypingIndicator />}
    </div>
  );
}
