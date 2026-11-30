/**
 * Three small squares that blink while Mondrian "writes").
 *
 * Purely visual: the reply itself is what gets announced.
 */
export default function TypingIndicator() {
  return (
    <span className="typing" aria-hidden="true">
      <span className="typing__dot typing__dot--red" />
      <span className="typing__dot typing__dot--blue" />
      <span className="typing__dot typing__dot--yellow" />
    </span>
  );
}
