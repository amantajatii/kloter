import { useEffect, useState, type ReactNode } from "react";
import type { xdr } from "@stellar/stellar-sdk";
import { now } from "./domain";
import { fresh, server, testXlm, explorer } from "./chain";
import { explain } from "./errors";

export type Call = [id: string, method: string, ...args: xdr.ScVal[]];
export type Session = {
  account: string;
  busy: boolean;
  revision: number;
  signIn: () => void;
  run: (done: string, ...call: Call) => Promise<boolean>;
};

export function TokenWarning({ id }: { id: string }) {
  return id === testXlm ? null : (
    <p className="help bad">
      Unverified token. This is not native XLM. Check the contract before
      signing. <Address id={id} full />
    </p>
  );
}
export function useClock() {
  const [time, tick] = useState(now);
  useEffect(() => {
    let stopped = false,
      offset = 0n;
    const update = () => tick(now() + offset);
    async function sync() {
      try {
        const ledger = await fresh(async () => {
          const { sequence, closeTime } = await server.getLatestLedger();
          return { latestLedger: sequence, closeTime };
        });
        if (stopped) return;
        const close = BigInt(ledger.closeTime);
        if (close > 0n) {
          offset = close - now();
          update();
        }
      } catch {
        // Keep ticking from the last successful sync during RPC outages.
      }
    }
    void sync();
    const timer = setInterval(update, 1000);
    const refresh = setInterval(sync, 60000);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(refresh);
    };
  }, []);
  return time;
}
export const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

export function ExternalIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M6.5 3.5H3.5v9h9v-3M9.5 3h3.5v3.5M12.5 3.5 7.5 8.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArrowIcon({ direction }: { direction: "down" | "right" }) {
  return (
    <span className="arrow" aria-hidden="true">
      <svg viewBox="0 0 16 16">
        <path
          d={
            direction === "down" ? "M8 3v10M4 9l4 4 4-4" : "M3 8h10M9 4l4 4-4 4"
          }
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Address({ id, full = false }: { id: string; full?: boolean }) {
  const kind = id.startsWith("C") ? "contract/" : "account/";
  return (
    <a
      className="address"
      title={id}
      href={explorer + kind + encodeURIComponent(id)}
      target="_blank"
      rel="noreferrer"
    >
      {full ? id : short(id)}
      <ExternalIcon />
      <span className="sr">opens the explorer</span>
    </a>
  );
}

/** A button that asks once more, in place, before anything irreversible. */
export function Confirm({
  label,
  question,
  busy,
  tone = "primary",
  onConfirm,
}: {
  label: string;
  question: string;
  busy: boolean;
  tone?: "primary" | "quiet" | "danger";
  onConfirm: () => void;
}) {
  const [asking, ask] = useState(false);
  if (!asking)
    return (
      <button
        type="button"
        className={tone}
        disabled={busy}
        onClick={() => ask(true)}
      >
        {label}
      </button>
    );
  return (
    <div className="confirm" role="group" aria-label={label}>
      <p>{question}</p>
      <button
        type="button"
        className={tone === "danger" ? "danger" : "primary"}
        disabled={busy}
        autoFocus
        onClick={() => {
          ask(false);
          onConfirm();
        }}
      >
        {label}
      </button>
      <button type="button" className="quiet" onClick={() => ask(false)}>
        Go back
      </button>
    </div>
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
  return {
    value: data?.key === key ? data.value : undefined,
    last: data?.value,
    error,
    retry: () => retry(count + 1),
  };
}

export function ReadError({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="alert" role="alert">
      <p>{message}</p>
      <button type="button" className="quiet" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export function Skeleton({ rows }: { rows: number }): ReactNode {
  return (
    <div role="status">
      <span className="sr">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton" key={i} />
      ))}
    </div>
  );
}
