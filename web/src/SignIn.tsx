import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { DotMatrix } from "./DotMatrix";
import { useDialogMotion } from "./motion";

export type AccountKind = "practice" | "wallet";
export type SignInHandle = { open: () => void };

/** One clear way in, with the wallet as the quieter second choice. */
export function SignIn({
  handle,
  signIn,
}: {
  handle: Ref<SignInHandle>;
  /** Resolves to an error message, or to an empty string on success. */
  signIn: (kind: AccountKind) => Promise<string>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, count] = useState(0);
  const [pending, wait] = useState<AccountKind | null>(null);
  const [error, fail] = useState("");
  useDialogMotion(dialog, opened);
  useImperativeHandle(handle, () => ({
    open: () => {
      fail("");
      dialog.current?.showModal();
      count((n) => n + 1);
    },
  }));

  async function choose(kind: AccountKind) {
    fail("");
    wait(kind);
    // A wallet opens its own window, which must not sit under this dialog.
    if (kind === "wallet") dialog.current?.close();
    const problem = await signIn(kind);
    wait(null);
    if (!problem) return dialog.current?.close();
    fail(problem);
    if (!dialog.current?.open) dialog.current?.showModal();
  }

  return (
    <dialog
      ref={dialog}
      className="signin"
      aria-labelledby="signin-title"
      onCancel={(e) => pending && e.preventDefault()}
      onClick={(e) => {
        if (e.target === dialog.current && !pending) dialog.current.close();
      }}
    >
      <div className="signin-body">
        <div className="signin-stage" aria-hidden="true">
          <DotMatrix
            range={[0.76, 0.16]}
            src="/photos/kaaba-small.webp"
            pitch={8}
            reach={70}
          />
          <div className={"pass" + (pending ? " working" : "")}>
            <span className="pass-name">Practice account</span>
            <span className="pass-money">10,000 XLM</span>
            <span className="pass-note">Test money, not real</span>
          </div>
        </div>
        <button
          type="button"
          className="signin-close"
          aria-label="Close"
          disabled={!!pending}
          onClick={() => dialog.current?.close()}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="m4 4 8 8m0-8-8 8"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <div className="signin-text">
          <h2 id="signin-title">Try it with test money</h2>
          <p>
            We create or reopen a test account. Its key stays in this browser
            after sign-out. Anyone using this browser can reopen it. You can
            delete it in the account menu.
          </p>
          {error && (
            <p className="help bad" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="primary"
            autoFocus
            disabled={!!pending}
            onClick={() => void choose("practice")}
          >
            {pending === "practice"
              ? "Filling your account…"
              : "Get a practice account"}
          </button>
          <button
            type="button"
            className="signin-wallet"
            disabled={!!pending}
            onClick={() => void choose("wallet")}
          >
            I have a Varial (Freighter) wallet
          </button>
        </div>
      </div>
    </dialog>
  );
}
