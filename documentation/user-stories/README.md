# User Stories

**1. The curious first-time visitor**

As a visitor who knows little about Mondrian, I want suggested questions I can click, so that I can learn about him without having to know what to ask.

**Acceptance criteria**

- After entering the studio, I see a greeting from Mondrian and at least three suggestion chips.
- Clicking a chip sends it as my message and returns a relevant reply.
- Each reply brings new chips, so the conversation can continue without typing.
- The grid changes layout to match the topic, so I can see that something has changed.

**2. The student researching his work**

As a student writing about De Stijl and Neo-Plasticism, I want to type my own questions and get in-character answers grounded in real facts, so that I can use the site as a starting point for my research.

**Acceptance criteria**

- I can type a free-text question such as “Why did you only use primary colours?” and get an answer on that topic.
- Wording variations (“colors” or “colours”, “New York” or “NYC”) reach the same answer.
- Asking the same thing twice doesn’t repeat the identical reply when other variants exist.
- If I ask something Mondrian can’t answer, he stays in character and suggests topics he can discuss, rather than showing an error.

**3. The visitor with accessibility needs**

As someone who is sensitive to motion or uses a screen reader, I want the site to be usable without the animation, so that I can read and chat comfortably.

**Acceptance criteria**

- If my device is set to reduce motion, the grid changes layout instantly with no transitions or pulsing.
- New replies are announced to screen readers, and the decorative boxes are ignored.
- Everything (chips, input, send button) can be reached and used with the keyboard.
- The chat panel stays the largest area in every layout, including on a phone.
