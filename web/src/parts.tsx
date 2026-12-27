import { statuses } from "./domain";

export function Badge({ status }: { status: number }) {
  return <span className={"badge b" + status}>{statuses[status]}</span>;
}

export function TestMode() {
  return (
    <p className="testmode">
      <strong>Practice mode.</strong> All money here is test money. Nothing you
      do costs anything.
    </p>
  );
}

export type Slice = { key: string; label: string; value: bigint; tone: string };

/** One whole split into named parts, wide enough to stay visible. */
export function SplitBar({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0n);
  if (total <= 0n) return <div className="bar" aria-hidden="true" />;
  return (
    <div className="bar" aria-hidden="true">
      {slices
        .filter((slice) => slice.value > 0n)
        .map((slice) => (
          <span
            key={slice.key}
            className={"fill " + slice.tone}
            style={{ flexGrow: Number((slice.value * 1000n) / total) }}
          />
        ))}
    </div>
  );
}
