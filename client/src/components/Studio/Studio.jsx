import { useEffect, useRef } from "react";
import layouts from "../../data/layouts.json";
import { DEFAULT_LAYOUT, useConversation } from "../../hooks/useConversation.js";
import { useMotionPreference } from "../../hooks/useMotionPreference.js";
import ChipRow from "../Chat/ChipRow.jsx";
import Composer from "../Chat/Composer.jsx";
import ErrorNotice from "../Chat/ErrorNotice.jsx";
import MessageList from "../Chat/MessageList.jsx";
import MotionToggle from "../Controls/MotionToggle.jsx";
import Plane from "./Plane.jsx";
import "./Studio.css";

/** Where each of the eight coloured planes sits in the grid: [row, column]. */
const PLANE_POSITIONS = [
  [1, 1],
  [1, 2],
  [1, 3],
  [2, 1],
  [2, 3],
  [3, 1],
  [3, 2],
  [3, 3],
];

/**
 * Whether the address asks to show how each reply was chosen, as `/?how` does.
 * It is for the demonstration: without it, nothing about the page changes.
 *
 * @returns {boolean}
 */
function addressAsksHow() {
  return new URLSearchParams(window.location.search).has("how");
}

/**
 * Mondrian's studio: a composition of coloured planes with the conversation in
 * the largest space, at its centre (requirement F8).
 *
 * Each topic names a composition, and several may share one. When the topic
 * changes to one with another composition, the planes move and change colour
 * (requirement F9).
 *
 * @param {object} [props]
 * @param {(line: string) => number} [props.typingDelay] - How long to pause
 * before each line of a reply. The page leaves this to the conversation's own
 * judgement; tests, which cannot sit through each pause, pass a faster one.
 */
export default function Studio({ typingDelay }) {
  const [reducedMotion, setReducedMotion] = useMotionPreference();
  const conversation = useConversation({
    reducedMotion,
    showHow: addressAsksHow(),
    typingDelay,
  });
  const layout = layouts[conversation.layout] ?? layouts[DEFAULT_LAYOUT];

  /** The visitor's input. */
  const input = useRef(null);
  /** Whether the visitor began a turn, so that focus should return to the input when the turn ends. */
  const focusWanted = useRef(false);

  /**
   * Sends what the visitor said, by typing it or by choosing a suggestion, and
   * notes that focus should come back to the input afterwards.
   *
   * @param {string} text - The question.
   * @param {import("../../hooks/useConversation.js").Suggestion} [suggestion] - The chosen suggestion, if there was one.
   * @returns {Promise<void>}
   */
  function send(text, suggestion) {
    focusWanted.current = true;
    return conversation.send(text, suggestion);
  }

  // While a reply is on its way the input cannot be used, and a control that cannot be used loses the focus.
  // A chosen suggestion disappears altogether. So focus comes back to the input when the visitor can type
  // again, where it was before they sent. A visitor who uses only the keyboard otherwise loses their place
  // after every turn (requirement N3). It comes back only when it was lost: a visitor who moved it to
  // another control while the reply was on its way keeps it there.
  useEffect(() => {
    if (!conversation.ready || !focusWanted.current) return;
    focusWanted.current = false;
    if (document.activeElement === document.body) input.current?.focus();
  }, [conversation.ready]);

  return (
    <main className="studio" style={{ "--layout-cols": layout.cols, "--layout-rows": layout.rows }}>
      {layout.cells.map((colour, index) => {
        const [row, column] = PLANE_POSITIONS[index];
        return <Plane key={index} colour={colour} row={row} column={column} />;
      })}

      <section className="chat-panel" aria-labelledby="chat-title">
        <header className="chat-panel__header">
          <h1 className="chat-panel__title" id="chat-title">
            Piet Mondrian <span className="chat-panel__years">1872–1944</span>
          </h1>

          <div className="chat-panel__controls">
            <MotionToggle reduced={reducedMotion} onChange={setReducedMotion} />
            <button type="button" className="text-button" onClick={conversation.restart}>
              Start again
            </button>
          </div>
        </header>

        <MessageList messages={conversation.messages} isTyping={conversation.isTyping} />

        {conversation.error && (
          <ErrorNotice
            text={conversation.error.text}
            onRetry={() => {
              focusWanted.current = true;
              conversation.retry();
            }}
          />
        )}

        {/* A chosen suggestion is sent as its question, together with where it leads. */}
        <ChipRow
          chips={conversation.chips}
          onChoose={(suggestion) => send(suggestion.label, suggestion)}
        />

        {/* Until a conversation is open there is nothing to send to. If the opening failed, "Try again" in
            the notice opens one. Without this the visitor could type, press Send, and see it vanish. */}
        <Composer
          onSend={send}
          disabled={!conversation.ready || conversation.messages.length === 0}
          inputRef={input}
        />
      </section>
    </main>
  );
}
