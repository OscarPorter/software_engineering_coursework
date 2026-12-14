# Requirements

## Functional requirements

| ID | Requirement Description |
| --- | --- |
| 1 | Conversation |
| 1.1 | The user can type a free-text question and receive a reply. |
| 1.2 | The user can start or continue a conversation using clickable suggestion chips. |
| 1.3 | The system matches questions to topics using keyword scoring, and handles spelling variants such as “colour” and “color”. |
| 1.4 | Unmatched questions get an in-character fallback with suggested topics. |
| 1.5 | The same reply is not repeated back to back when alternatives exist. |
| 1.6 | The conversation covers at least these topics: early life, colour, De Stijl, Neo-Plasticism, New York, jazz and his final unfinished work. |
| 1.7 | The system remembers context within a session, for example “tell me more” following a topic. |
| 1.8 | Replies are factually accurate, written in Mondrian’s voice, and checked against reliable sources. |
| 1.9 | Chips that lead only to things the user has already heard are shown greyed out, and can still be clicked. |
| 2 | Visual and interactive |
| 2.1 | The page shows a Mondrian-style grid with the chat panel as the main area. |
| 2.2 | The grid changes layout and colours with the conversation topic, using animation. |
| 2.3 | The messages should take a moment to appear after a “...” to give the appearance of thinking or typing. |
| 2.4 | Large messages should be split up into several different replies one after the other, without the need for the user to respond to each one. |
| 3 | Backend |
| 3.1 | POST /api/chat returns a reply, a layout name and follow-up chips. |
| 3.2 | The server validates input (non-empty, 500 characters maximum). |
| 3.3 | Conversation content is stored as editable data, so new topics don’t require code changes. |

## Non-functional requirements

| ID | Requirement Description |
| --- | --- |
| 4 | General |
| 4.1 | Replies appear within one second. |
| 4.2 | The layout works on desktop and phone screens. |
| 4.3 | The app is keyboard-accessible, with visible focus states and labelled controls. |
| 4.4 | Replies are announced to screen readers, and decorative boxes are hidden from them. |
| 4.5 | Animations are disabled when the user prefers reduced motion. |
| 4.6 | Text and background colours meet WCAG AA contrast. |
| 4.7 | The chat panel stays the largest element in every layout. |
| 4.8 | Setup takes one command to install and one to run. |
| 5 | Testing and delivery |
| 5.1 | The matcher has automated tests, for example every chip maps to its intended topic. |
| 5.2 | The app is tested in at least two browsers and on a phone. |
| 5.3 | There is documentation for running the project and adding content. |
