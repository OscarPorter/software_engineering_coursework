import { useEffect, useRef, useState } from "react";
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
 * Takes a snapshot of the rendered grid and its coloured planes.
 *
 * @param {HTMLElement} element - The studio.
 * @returns {{ cols: string, rows: string, colours: string[] }}
 */
function readComposition(element) {
  const current = window.getComputedStyle(element);
  return {
    cols: current.gridTemplateColumns,
    rows: current.gridTemplateRows,
    colours: Array.from(element.querySelectorAll(".plane"), (plane) =>
      window.getComputedStyle(plane).backgroundColor,
    ),
  };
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
  const [frozenComposition, setFrozenComposition] = useState(null);
  const conversation = useConversation({
    reducedMotion,
    showHow: addressAsksHow(),
    typingDelay,
  });
  const layout = layouts[conversation.layout] ?? layouts[DEFAULT_LAYOUT];

  /** The rendered composition, used to hold its exact dimensions when movement is switched off. */
  const studio = useRef(null);
  /** The visitor's input. */
  const input = useRef(null);
  /** Whether the visitor began a turn, so that focus should return to the input when the turn ends. */
  const focusWanted = useRef(false);

  /**
   * Freezes the rendered composition at the moment movement is switched off.
   *
   * @param {boolean} reduced - Whether movement should be reduced.
   */
  function changeMotionPreference(reduced) {
    if (reduced && studio.current) {
      setFrozenComposition(readComposition(studio.current));
    } else {
      setFrozenComposition(null);
    }

    setReducedMotion(reduced);
  }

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
    <main
      ref={studio}
      className="studio"
      style={{
        "--layout-cols": layout.cols,
        "--layout-rows": layout.rows,
        ...(frozenComposition
          ? {
              gridTemplateColumns: frozenComposition.cols,
              gridTemplateRows: frozenComposition.rows,
            }
          : {}),
      }}
    >
      {layout.cells.map((colour, index) => {
        const [row, column] = PLANE_POSITIONS[index];
        return (
          <Plane
            key={index}
            colour={colour}
            row={row}
            column={column}
            frozenColour={frozenComposition?.colours[index]}
          />
        );
      })}

      <section className="chat-panel" aria-labelledby="chat-title">
        <header className="chat-panel__header">
          <h1 className="chat-panel__title" id="chat-title">
            Piet Mondrian <span className="chat-panel__years">1872–1944</span>
          </h1>

          <div className="chat-panel__controls">
            <MotionToggle reduced={reducedMotion} onChange={changeMotionPreference} />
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

        {/* A chosen suggestion is sent as its question, together with where it leads.
            One that leads somewhere already heard is shown grayed, and can still be chosen. */}
        <ChipRow
          chips={conversation.chips}
          isChipGrayed={conversation.isChipGrayed}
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
