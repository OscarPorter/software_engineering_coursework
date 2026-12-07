import "./MessageList.css";

/** How a reply was chosen, in plain words. The key is what the server sends as `match.via`. */
const HOW_CHOSEN = Object.freeze({
  intent: "Chosen by the chosen suggestion",
  keywords: "Chosen by the words",
  context: "Chosen by what went before",
  fallback: "No topic weighed enough",
  clarify: "Two topics weighed the same",
});

/**
 * Describes, in plain words, how the server chose a reply.
 *
 * @param {{ via: string, score: number }} how - What the server sent as `match`.
 * @returns {string}
 */
function describeHow(how) {
  const words = HOW_CHOSEN[how.via] ?? `Chosen by ${how.via}`;
  // Only the visitor's words have a weight to report.
  return how.via === "keywords" ? `${words}, weight ${how.score}` : words;
}

/**
 * Brings the sources into view when they are opened. They open downwards, under
 * the last line of a reply, so in a conversation that scrolls they can open out
 * of sight: the log follows new messages, but not something that grows inside it.
 *
 * The log is moved as little as brings the whole panel into view. Nothing else
 * moves, and nothing moves at all when the panel is closed.
 *
 * @param {import("react").SyntheticEvent<HTMLDetailsElement>} event - The panel being opened or closed.
 */
function revealSources(event) {
  if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "nearest" });
}

/**
 * One thing said in the conversation: by the visitor, on the right, or by
 * Mondrian, on the left. The speaker is named for assistive technology.
 *
 * The last line of a reply can carry its sources, which the visitor who wants to
 * read further can open (user story 2). When the address asks for it, it also
 * says how the server chose the reply.
 *
 * @param {{ message: import("../../hooks/useConversation.js").Message }} props
 */
export default function Message({ message }) {
  const isVisitor = message.role === "visitor";
  // The trailing space keeps the label and the message apart when they are read out.
  const speaker = isVisitor ? "You said: " : "Piet Mondrian said: ";
  const sources = message.sources ?? [];

  return (
    <li className={`message ${isVisitor ? "message--visitor" : "message--mondrian"}`}>
      <span className="visually-hidden">{speaker}</span>
      <p className="message__text">{message.text}</p>

      {message.how && <p className="message__how">{describeHow(message.how)}</p>}

      {sources.length > 0 && (
        <details className="message__sources" onToggle={revealSources}>
          <summary>Where this comes from</summary>
          <ul>
            {sources.map((source) => (
              <li key={source.url}>
                {/* The hidden words say for assistive technology what the link cannot show: that it opens a new tab. */}
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title}
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}
