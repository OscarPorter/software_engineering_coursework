import { useState } from "react";
import layouts from "./data/layouts.json";
import Plane from "./components/Studio/Plane.jsx";
import MotionToggle from "./components/Controls/MotionToggle.jsx";
import "./components/Studio/Studio.css";
import "./components/Chat/MessageList.css";
import "./components/Chat/ChipRow.css";
import "./components/Chat/Composer.css";

// TEMPORARY FRONTEND
// Make App() return <Studio /> once functionality has been added to client.js, useConversation.js, and useMotionPreference.js

function App() {
  const layout = layouts.home;
  const [reducedMotion, setReducedMotion] = useState(false);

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

  return (
    <main
      className="studio"
      style={{ "--layout-cols": layout.cols, "--layout-rows": layout.rows }}
    >
      {layout.cells.map((colour, index) => {
        const [row, column] = PLANE_POSITIONS[index];
        return <Plane key={index} colour={colour} row={row} column={column} />;
      })}

      <section className="chat-panel" aria-labelledby="chat-title">
        <header className="chat-panel__header">
          <h1 className="chat-panel__title" id="chat-title">
            Piet Mondrian <span className="chat-panel__years">1872-1944</span>
          </h1>
          <div className="chat-panel__controls">
            <MotionToggle reduced={reducedMotion} onChange={setReducedMotion} />
          </div>
        </header>

        <div className="message-list" aria-label="Messages">
          <ul className="message-list__items">
            <li className="message message--mondrian">
              <p className="message__text">
                Welcome. This page preview is ready; the chat features are not connected yet.
              </p>
            </li>
          </ul>
        </div>

        <div className="chip-row" aria-label="Example questions">
          <button type="button" className="chip" disabled>
            <span className="chip__mark chip__mark--red" aria-hidden="true" />
            Tell me about his paintings
          </button>
          <button type="button" className="chip" disabled>
            <span className="chip__mark chip__mark--blue" aria-hidden="true" />
            What is neoplasticism?
          </button>
        </div>

        <form className="composer">
          <label className="composer__label" htmlFor="composer-input">
            Ask Piet Mondrian
          </label>
          <div className="composer__row">
            <input
              id="composer-input"
              className="composer__input"
              type="text"
              placeholder="Chat is not connected yet"
              disabled
            />
            <button type="button" className="composer__send" disabled>
              Send
            </button>
          </div>
          <p className="composer__hint">Preview only</p>
        </form>
      </section>
    </main>
  );
}

export default App;
