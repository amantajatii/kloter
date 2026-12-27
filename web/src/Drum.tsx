/** A label that rolls over to a copy of itself when its button is hovered. */
export function Drum({ children }: { children: string }) {
  return (
    <span className="drum">
      <span>{children}</span>
      <span aria-hidden="true">{children}</span>
    </span>
  );
}
