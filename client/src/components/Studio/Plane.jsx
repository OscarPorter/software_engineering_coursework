import "./Studio.css";

/**
 * One coloured rectangle of the composition around the chat. It is decorative,
 * so it is hidden from assistive technology (requirement N4).
 *
 * @param {{ colour: string, row: number, column: number, frozenColour?: string }} props
 */
export default function Plane({ colour, row, column, frozenColour }) {
  const className = `plane plane--${colour}`;

  return (
    <div
      aria-hidden="true"
      className={className}
      style={{
        "--row": row,
        "--column": column,
        ...(frozenColour !== undefined ? { backgroundColor: frozenColour } : {}),
      }}
    />
  );
}
