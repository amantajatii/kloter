export type DotOptions = {
  src: string;
  pitch?: number;
  range?: [number, number];
  focus?: [number, number];
  reach?: number;
  every?: number;
};

/** Placeholder. The effect itself was written anew in PhotoDots.tsx. */
export function DotMatrix(_: DotOptions) {
  return <canvas className="dots" aria-hidden="true" />;
}
