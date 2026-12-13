import { useRef, useState } from "react";
import { MAX_MESSAGE_LENGTH } from "../../api/client.js";
import "./Composer.css";

/** From this many characters left, the countdown is shown. */
const COUNTDOWN_FROM = 50;

/**
 * Where the visitor types a question (requirement F1).
 *
 * The page that holds the composer may pass its own `inputRef`, so that it can
 * give the input focus from elsewhere.
 *
 * @param {{
 *   onSend: (text: string) => void,
 *   disabled?: boolean,
 *   inputRef?: import("react").RefObject<HTMLInputElement | null>,
 * }} props
 */
export default function Composer({ onSend, disabled = false, inputRef }) {
  const [value, setValue] = useState("");
  const ownInput = useRef(null);
  // The page that holds the composer may keep the input instead.
  const input = inputRef ?? ownInput;

  const trimmed = value.trim();
  const remaining = MAX_MESSAGE_LENGTH - value.length;

  function handleSubmit(event) {
    event.preventDefault();
    if (disabled || !trimmed) return;

    onSend(trimmed);
    setValue("");

    // Keep the visitor where they were, ready for the next question.
    input.current?.focus();
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <label className="composer__label" htmlFor="composer-input">
        Ask Piet Mondrian
      </label>

      <div className="composer__row">
        <input
          ref={input}
          id="composer-input"
          className="composer__input"
          type="text"
          value={value}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Type a question"
          autoComplete="off"
          enterKeyHint="send"
          disabled={disabled}
          aria-describedby="composer-hint"
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="composer__send" disabled={disabled || !trimmed}>
          Send
        </button>
      </div>

      <p className="composer__hint" id="composer-hint">
        Up to {MAX_MESSAGE_LENGTH} characters.
        {remaining <= COUNTDOWN_FROM && <span> {remaining} left.</span>}
      </p>
    </form>
  );
}
