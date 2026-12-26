import { Buffer } from "buffer";
import { createRoot } from "react-dom/client";
import { Component, useEffect, useState, type ReactNode } from "react";
import { Home } from "./Home";
import { New } from "./New";
import { VaultPage } from "./Vault";
import { short, type Session } from "./shared";
import { explorer } from "./chain";
import { explain } from "./errors";
import "./style.css";
Object.assign(globalThis, { Buffer });
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert">
        Invalid Kloter vault data. <a href="#/">See departures</a>
      </p>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [route, navigate] = useState(location.hash);
  const [wallet, set] = useState("");
  const [busy, wait] = useState(false);
  const [message, show] = useState<ReactNode>();
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const update = () => {
      navigate(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  async function perform(label: string, work: () => Promise<void>) {
    wait(true);
    show(label);
    try {
      await work();
    } catch (e) {
      show(explain(e));
    } finally {
      wait(false);
    }
  }
  const session: Session = {
    wallet,
    busy,
    revision,
    run: (id, method, ...args) =>
      void perform(
        "Transaction pending · Check your wallet, then wait for confirmation.",
        async () => {
          const { hash, created } = await (
            await import("./wallet")
          ).send(wallet, id, method, args);
          show(
            <a href={explorer + "tx/" + hash} target="_blank" rel="noreferrer">
              Transaction confirmed · View receipt ↗
            </a>,
          );
          refresh((x) => x + 1);
          if (created) location.hash = "/vault/" + created;
        },
      ),
  };
  return (
    <>
      <header>
        <nav>
          <a href="#/" className="brand">
            <svg viewBox="0 0 32 32" width="32" aria-hidden="true">
              <path
                fill="currentColor"
                d="M1 30V14Q1 6 16 1Q31 6 31 14V30H24V15Q24 10 16 8Q8 10 8 15V30ZM12 30V16L16 12L20 16V30Z"
              />
            </svg>
            Kloter
          </a>
          <a href="#/">Departures</a>
          <button
            disabled={busy}
            onClick={() =>
              void perform("Check your wallet…", async () => {
                const kit = await import("./wallet");
                if (wallet) {
                  await kit.disconnect();
                  set("");
                } else set(await kit.connect());
                show(null);
              })
            }
          >
            {wallet ? "Disconnect " + short(wallet) : "Connect wallet"}
          </button>
        </nav>
      </header>
      <aside>
        Stellar testnet prototype · Not audited. Test tokens have no value. This
        does not replace the bank account required by Indonesian regulation PP
        38/2021.
      </aside>
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <main>
        <Boundary key={route}>
          {route === "#/new" ? (
            <New {...session} />
          ) : route.startsWith("#/vault/") ? (
            <VaultPage {...session} id={route.slice(8)} />
          ) : (
            <Home />
          )}
        </Boundary>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
