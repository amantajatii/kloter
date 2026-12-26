import { useEffect, useState, type ReactNode } from "react";
import type { xdr } from "@stellar/stellar-sdk";
import { explorer } from "./chain";
import { explain } from "./errors";
export type Session = {
  wallet: string;
  busy: boolean;
  run: (id: string, method: string, ...args: xdr.ScVal[]) => void;
  revision: number;
};
export const short = (a: string) => a.slice(0, 6) + "…" + a.slice(-6);
export function Address({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  return (
    <a
      className="address"
      title={id}
      href={
        explorer +
        (id.startsWith("C") ? "contract/" : "account/") +
        encodeURIComponent(id)
      }
      target="_blank"
      rel="noreferrer"
    >
      {compact ? short(id) : id} ↗
    </a>
  );
}
export function useRead<T>(load: () => Promise<T>, key: string, poll = false) {
  const [data, set] = useState<{ key: string; value: T }>();
  const [error, fail] = useState("");
  const [count, retry] = useState(0);
  useEffect(() => {
    let stop = false,
      running = false;
    async function refresh() {
      if (running || stop) return;
      running = true;
      try {
        const value = await load();
        if (!stop) {
          set({ key, value });
          fail("");
        }
      } catch (e) {
        if (!stop) fail(explain(e));
      } finally {
        running = false;
      }
    }
    fail("");
    void refresh();
    const tick = () => {
      if (!document.hidden) void refresh();
    };
    const timer = poll ? setInterval(tick, 10000) : undefined;
    if (poll) document.addEventListener("visibilitychange", tick);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [key, count, poll]);
  const value = data?.key === key ? data.value : undefined;
  const state = error ? (
    <p role="alert">
      {error}{" "}
      <button onClick={() => retry(count + 1)} type="button">
        Retry
      </button>
    </p>
  ) : value === undefined ? (
    <p role="status">Reading the ledger…</p>
  ) : null;
  return { value, state };
}
export function Table({
  heads,
  children,
}: {
  heads: string[];
  children: ReactNode;
}) {
  return (
    <div className="scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
