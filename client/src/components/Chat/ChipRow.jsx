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
 * A suggestion that leads somewhere the visitor has already heard is shown
 * grayed. It can still be chosen: graying only tells the visitor they have
 * been there. Assistive technology hears "already heard" after its question,
 * so that the gray is not carried by colour alone. Without `isChipGrayed`,
 * no suggestion is grayed.
 *
 * @param {{
 *   chips: import("../../hooks/useConversation.js").Suggestion[],
 *   onChoose: (suggestion: import("../../hooks/useConversation.js").Suggestion) => void,
 *   isChipGrayed?: (suggestion: import("../../hooks/useConversation.js").Suggestion) => boolean,
 * }} props
 */
export default function ChipRow({ chips, onChoose, isChipGrayed = () => false }) {
  if (chips.length === 0) return null;

  return (
    <div className="chip-row" role="group" aria-label="Suggested questions">
      {chips.map((chip, index) => (
        // Keyed by position. The suggestions are replaced as a whole at every turn and never reordered,
        // and two of them may one day share a label.
        <ChipButton
          key={index}
          chip={chip}
          markColour={MARKS[index % MARKS.length]}
          isGrayed={isChipGrayed(chip)}
          onChoose={onChoose}
        />
      ))}
    </div>
  );
}

/**
 * One suggested question.
 *
 * @param {{
 *   chip: import("../../hooks/useConversation.js").Suggestion,
 *   markColour: string,
 *   isGrayed: boolean,
 *   onChoose: (suggestion: import("../../hooks/useConversation.js").Suggestion) => void,
 * }} props
 */
function ChipButton({ chip, markColour, isGrayed, onChoose }) {
  return (
    <button
      type="button"
      className={isGrayed ? "chip chip--grayed" : "chip"}
      onClick={() => onChoose(chip)}
    >
      <span aria-hidden="true" className={`chip__mark chip__mark--${markColour}`} />
      {chip.label}
      {/* The space sits outside the hidden text, so that the button's name keeps it. */}
      {isGrayed && (
        <>
          {" "}
          <span className="visually-hidden">(already heard)</span>
        </>
      )}
    </button>
  );
}
