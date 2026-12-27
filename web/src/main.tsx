import { Buffer } from "buffer";
import { createRoot } from "react-dom/client";
import {
  Component,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Home } from "./Home";
import { Credits, Landing } from "./Landing";
import { New } from "./New";
import { VaultPage } from "./Vault";
import { explorer, submit } from "./chain";
import { explain } from "./errors";
import { openPractice, savedPractice, signPractice } from "./practice";
import { short, type Call, type Session } from "./shared";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "./style.css";
import "./landing.css";

Object.assign(globalThis, { Buffer });

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert">
        This page could not be shown. <a href="#/app">See all groups</a>
      </p>
    ) : (
      this.props.children
    );
  }
}

type Account = { address: string; kind: "practice" | "wallet" };
type Toast = { tone: "busy" | "done" | "error"; text: string; hash?: string };

function restore(): Account | null {
  const address = savedPractice();
  return address ? { address, kind: "practice" } : null;
}

function SignIn({
  busy,
  choose,
  dialog,
}: {
  busy: boolean;
  choose: (kind: Account["kind"]) => void;
  dialog: RefObject<HTMLDialogElement | null>;
}) {
  return (
    <dialog ref={dialog} aria-labelledby="signin-title">
      <h2 id="signin-title">How do you want to try Kloter?</h2>
      <button
        type="button"
        className="choice"
        disabled={busy}
        onClick={() => choose("practice")}
      >
        <strong>Use a practice account</strong>
        Nothing to install. We create a test account in this browser, filled
        with test money.
      </button>
      <button
        type="button"
        className="choice"
        disabled={busy}
        onClick={() => choose("wallet")}
      >
        <strong>Use my own wallet</strong>
        For people who have the Varial (Freighter) extension set to Testnet.
      </button>
      <form method="dialog">
        <button className="quiet">Cancel</button>
      </form>
    </dialog>
  );
}

function App() {
  const [route, navigate] = useState(location.hash);
  const [account, setAccount] = useState<Account | null>(restore);
  const [toast, show] = useState<Toast | null>(null);
  const [revision, refresh] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = toast?.tone === "busy";

  useEffect(() => {
    const update = () => {
      navigate(location.hash);
      if (location.hash !== "#/how") window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    if (toast?.tone !== "done") return;
    const timer = setTimeout(() => show(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function choose(kind: Account["kind"]) {
    dialog.current?.close();
    show({
      tone: "busy",
      text:
        kind === "practice"
          ? "Creating your practice account…"
          : "Check your wallet…",
    });
    try {
      const address =
        kind === "practice"
          ? await openPractice()
          : await (await import("./wallet")).openWallet();
      setAccount({ address, kind });
      show({ tone: "done", text: "You are signed in." });
    } catch (e) {
      show({ tone: "error", text: explain(e) });
    }
  }

  async function signOut() {
    if (account?.kind === "wallet")
      await (await import("./wallet")).closeWallet().catch(() => undefined);
    setAccount(null);
    show(null);
  }

  async function perform(done: string, ...[id, method, ...args]: Call) {
    if (!account) return dialog.current?.showModal();
    show({
      tone: "busy",
      text:
        account.kind === "wallet"
          ? "Approve this in your wallet. Then it takes about 5 seconds."
          : "Sending. This takes about 5 seconds…",
    });
    try {
      const { hash, created } = await submit(
        account.address,
        id,
        method,
        args,
        account.kind === "practice"
          ? signPractice
          : async (tx) =>
              (await import("./wallet")).signWallet(account.address, tx),
      );
      show({ tone: "done", text: done, hash });
      refresh((n) => n + 1);
      if (created) location.hash = "/vault/" + created;
    } catch (e) {
      show({ tone: "error", text: explain(e) });
      refresh((n) => n + 1);
    }
  }

  const session: Session = {
    account: account?.address ?? "",
    busy,
    revision,
    signIn: () => dialog.current?.showModal(),
    run: (...call) => void perform(...call),
  };

  const onLanding = !/^#\/(app|new|vault\/)/.test(route);
  return (
    <>
      <header>
        <nav aria-label="Main">
          <a href="#/" className="brand">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path
                fill="currentColor"
                d="M1 30V14Q1 6 16 1Q31 6 31 14V30H24V15Q24 10 16 8Q8 10 8 15V30ZM12 30V16L16 12L20 16V30Z"
              />
            </svg>
            Kloter
          </a>
          <div className="links">
            <a href="#/how">How it works</a>
            <a
              href="#/app"
              aria-current={route === "#/app" ? "page" : undefined}
            >
              Groups
            </a>
            <a
              href="#/new"
              aria-current={route === "#/new" ? "page" : undefined}
            >
              Start a group
            </a>
          </div>
          {account ? (
            <div className="account">
              <span>
                {account.kind === "practice" ? "Practice account" : "Wallet"}{" "}
                <span className="address">{short(account.address)}</span>
              </span>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => void signOut()}
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="quiet"
              disabled={busy}
              onClick={session.signIn}
            >
              Sign in
            </button>
          )}
        </nav>
      </header>
      <main className={onLanding ? "wide" : ""}>
        <Boundary key={onLanding ? "landing" : route}>
          {route === "#/new" ? (
            <New {...session} />
          ) : route.startsWith("#/vault/") ? (
            <VaultPage {...session} id={route.slice(8)} />
          ) : route === "#/app" ? (
            <Home {...session} />
          ) : (
            <Landing section={route === "#/how" ? "how" : undefined} />
          )}
        </Boundary>
      </main>
      <footer>
        <p>
          This is a test version. It has not been audited and the money is not
          real. It does not replace the bank account that Indonesian regulation
          PP 38/2021 requires.
        </p>
        <Credits />
      </footer>
      <SignIn
        busy={busy}
        choose={(kind) => void choose(kind)}
        dialog={dialog}
      />
      <div
        className="toasts"
        role={toast?.tone === "error" ? "alert" : "status"}
      >
        {toast && (
          <div className={"toast " + toast.tone}>
            <span>{toast.text}</span>
            {toast.hash && (
              <a
                href={explorer + "tx/" + toast.hash}
                target="_blank"
                rel="noreferrer"
              >
                Receipt
              </a>
            )}
            {!busy && (
              <button type="button" onClick={() => show(null)}>
                Close
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
