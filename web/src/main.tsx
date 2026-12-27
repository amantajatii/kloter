import { Buffer } from "buffer";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Header, type Account } from "./Header";
import { Home } from "./Home";
import { Footer, Landing } from "./Landing";
import { New } from "./New";
import { VaultPage } from "./Vault";
import { explorer, submit } from "./chain";
import { explain } from "./errors";
import {
  closePractice,
  openPractice,
  savedPractice,
  signPractice,
} from "./practice";
import { SignIn, type SignInHandle } from "./SignIn";
import { throughTiles } from "./tiles";
import { usePageMotion } from "./motion";
import { type Call, type Session } from "./shared";
import "@fontsource-variable/inter-tight";
import "@fontsource/fragment-mono";
import "./style.css";
import "./header.css";
import "./group.css";
import "./wizard.css";
import "./footer.css";
import "./landing.css";
import "./window.css";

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

const IN_APP = /^#\/(app|new|vault\/)/;

type Toast = { tone: "busy" | "done" | "error"; text: string; hash?: string };

function restore(): Account | null {
  const address = savedPractice();
  return address ? { address, kind: "practice" } : null;
}

function App() {
  const [route, navigate] = useState(location.hash);
  const [account, setAccount] = useState<Account | null>(restore);
  const [toast, show] = useState<Toast | null>(null);
  const [revision, refresh] = useState(0);
  const dialog = useRef<SignInHandle>(null);
  const busy = toast?.tone === "busy";
  const onLanding = !IN_APP.test(route);

  useEffect(() => {
    const update = () => {
      navigate(location.hash);
      if (location.hash !== "#/how") window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    if (!onLanding) return;
    /** Walking from the landing page into the app is the one staged change. */
    const enter = (e: MouseEvent) => {
      const link = (e.target as Element).closest<HTMLAnchorElement>("a");
      const href = link?.getAttribute("href") ?? "";
      const plain = !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
      if (e.button !== 0 || !plain || !IN_APP.test(href)) return;
      e.preventDefault();
      const { x, y } =
        e.detail === 0 ? { x: innerWidth / 2, y: innerHeight / 2 } : e;
      throughTiles({ x, y }, () => {
        flushSync(() => navigate(href));
        location.hash = href;
        window.scrollTo(0, 0);
      });
    };
    document.addEventListener("click", enter);
    return () => document.removeEventListener("click", enter);
  }, [onLanding]);

  useEffect(() => {
    if (toast?.tone !== "done") return;
    const timer = setTimeout(() => show(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function choose(kind: Account["kind"]) {
    try {
      const address =
        kind === "practice"
          ? await openPractice()
          : await (await import("./wallet")).openWallet();
      setAccount({ address, kind });
      show({ tone: "done", text: "You are signed in." });
      return "";
    } catch (e) {
      return explain(e);
    }
  }

  async function signOut(remove = false) {
    if (account?.kind === "practice") {
      try {
        closePractice(remove);
      } catch {
        show({
          tone: "error",
          text: "Browser storage is blocked. Check your browser settings.",
        });
        return;
      }
    }
    if (account?.kind === "wallet")
      await (await import("./wallet")).closeWallet().catch(() => undefined);
    setAccount(null);
    show(null);
  }

  async function perform(done: string, ...[id, method, ...args]: Call) {
    if (!account) {
      dialog.current?.open();
      return false;
    }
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
        () =>
          show({
            tone: "busy",
            text:
              account.kind === "wallet"
                ? "The transaction failed. Approve the new request in your wallet to try again."
                : "The transaction failed. Trying again.",
          }),
      );
      show({ tone: "done", text: done, hash });
      refresh((n) => n + 1);
      if (created) location.hash = "/vault/" + created;
      return true;
    } catch (e) {
      show({ tone: "error", text: explain(e) });
      refresh((n) => n + 1);
      return false;
    }
  }

  const session: Session = {
    account: account?.address ?? "",
    busy,
    revision,
    signIn: () => dialog.current?.open(),
    run: perform,
  };

  const main = useRef<HTMLElement>(null);
  usePageMotion(main, onLanding ? "" : route);
  return (
    <>
      <Header
        route={route}
        place={onLanding ? "landing" : route === "#/new" ? "form" : "app"}
        account={account}
        busy={busy}
        signIn={session.signIn}
        signOut={(remove) => void signOut(remove)}
      />
      <main
        ref={main}
        className={onLanding ? "wide" : route === "#/new" ? "full" : ""}
      >
        <Boundary key={onLanding ? "landing" : route}>
          {route === "#/new" ? (
            <New {...session} />
          ) : route.startsWith("#/vault/") ? (
            <VaultPage {...session} id={route.slice(8)} />
          ) : route === "#/app" ? (
            <Home key={session.account} {...session} />
          ) : (
            <Landing section={route === "#/how" ? "how" : undefined} />
          )}
        </Boundary>
      </main>
      {route !== "#/new" && <Footer />}
      <SignIn handle={dialog} signIn={choose} />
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
