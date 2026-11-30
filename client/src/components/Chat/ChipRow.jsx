import "./ChipRow.css";

// The colours of the small square before each suggestion, taken in turn.
const MARKS = ["red", "blue", "yellow"];

export default function ChipRow({ chips, onChoose }) {
  if (chips.length === 0) return null;

  return (
    <div className="chip-row" role="group" aria-label="Suggested questions">
      {chips.map((chip, index) => (
        <button key={chip.label} type="button" className="chip" onClick={() => onChoose(chip)}>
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
