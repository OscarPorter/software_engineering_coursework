import "./MotionToggle.css";

/**
 * Lets the visitor switch movement on or off (requirement N5).
 *
 * @param {{ reduced: boolean, onChange: (reduced: boolean) => void }} props
 */
export default function MotionToggle({ reduced, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!reduced}
      className="motion-toggle"
      onClick={() => onChange(!reduced)}
    >
      <span className="motion-toggle__label">Motion</span>
      <span className="motion-toggle__track" aria-hidden="true">
        <span className="motion-toggle__thumb" />
      </span>
      <span className="motion-toggle__state" aria-hidden="true">
        {reduced ? "Off" : "On"}
      </span>
    </button>
  );
}
