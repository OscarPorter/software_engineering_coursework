import "./ChipRow.css";

/** The colours of the small square before each suggestion, taken in turn. */
const MARKS = ["red", "blue", "yellow"];

/**
 * Suggested questions. Choosing one sends it as the visitor's message
 * (requirement F2), so the conversation can continue without typing.
 *
 * Each suggestion carries where it leads, which the server is told, so that a
 * chosen question is never mistaken for another.
 *
 * @param {{ chips: import("../../hooks/useConversation.js").Suggestion[], onChoose: (suggestion: import("../../hooks/useConversation.js").Suggestion) => void }} props
 */
export default function ChipRow({ chips, onChoose }) {
  if (chips.length === 0) return null;

  return (
    <div className="chip-row" role="group" aria-label="Suggested questions">
      {chips.map((chip, index) => (
        // Keyed by position. The suggestions are replaced as a whole at every turn and never reordered,
        // and two of them may one day share a label.
        <button key={index} type="button" className="chip" onClick={() => onChoose(chip)}>
          <span
            aria-hidden="true"
            className={`chip__mark chip__mark--${MARKS[index % MARKS.length]}`}
          />
          {chip.label}
        </button>
      ))}
    </div>
  );
}
