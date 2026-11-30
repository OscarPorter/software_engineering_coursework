import "./ErrorNotice.css";

/**
 * Tells the visitor, in character, that something did not get through, and
 * offers to try again. It is an alert, so it is announced at once.
 *
 * @param {{ text: string, onRetry: () => void }} props
 */
export default function ErrorNotice({ text, onRetry }) {
  return (
    <div className="notice" role="alert">
      <p className="notice__text">{text}</p>
      <button type="button" className="text-button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
