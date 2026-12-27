import { useEffect, useRef, type ReactNode } from "react";
import { Address, short } from "./shared";
import { useTheme } from "./theme";

export type Account = { address: string; kind: "practice" | "wallet" };

const LINKS = [
  { href: "#/how", label: "How it works" },
  { href: "#/app", label: "Groups" },
  { href: "#/new", label: "Start a group" },
];

function Links({ route }: { route: string }) {
  return LINKS.map(({ href, label }) => (
    <a
      key={href}
      href={href}
      aria-current={route === href ? "page" : undefined}
    >
      {label}
    </a>
  ));
}

/** A panel under its button that closes on Escape, a click outside or a visit. */
function Menu({
  className,
  label,
  button,
  children,
}: {
  className: string;
  label: string;
  button: ReactNode;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const node = menu.current!;
    const close = () => {
      node.open = false;
    };
    const onPointer = (e: PointerEvent) => {
      if (!node.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !node.open) return;
      close();
      node.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    addEventListener("hashchange", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      removeEventListener("hashchange", close);
    };
  }, []);
  return (
    <details className={"menu " + className} ref={menu}>
      <summary aria-label={label}>{button}</summary>
      <div className="menu-panel">{children}</div>
    </details>
  );
}

function ThemeButton() {
  const { theme, toggle } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="theme"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={(e) => toggle(e.currentTarget)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {theme === "dark" ? (
          <path d="M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4" />
        ) : (
          <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z" />
        )}
      </svg>
    </button>
  );
}

function AccountMenu({
  account,
  busy,
  signOut,
}: {
  account: Account;
  busy: boolean;
  signOut: () => void;
}) {
  const kind = account.kind === "practice" ? "Practice account" : "Wallet";
  return (
    <Menu
      className="account"
      label={`${kind} ${short(account.address)}`}
      button={
        <>
          <span className="account-mark" />
          <span className="account-id">{short(account.address)}</span>
          <svg className="chevron" viewBox="0 0 12 12" aria-hidden="true">
            <path d="m3 4.5 3 3 3-3" />
          </svg>
        </>
      }
    >
      <p>
        <strong>{kind}</strong>
      </p>
      <p>
        <Address id={account.address} full />
      </p>
      <button type="button" className="quiet" disabled={busy} onClick={signOut}>
        Sign out
      </button>
    </Menu>
  );
}

export function Header({
  route,
  over,
  account,
  busy,
  signIn,
  signOut,
}: {
  route: string;
  /** Floats above the landing page instead of taking its own space. */
  over: boolean;
  account: Account | null;
  busy: boolean;
  signIn: () => void;
  signOut: () => void;
}) {
  return (
    <header className={over ? "over" : ""}>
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
          <Links route={route} />
        </div>
        <div className="tools">
          <ThemeButton />
          {account ? (
            <AccountMenu account={account} busy={busy} signOut={signOut} />
          ) : (
            <button
              type="button"
              className="signin-open"
              disabled={busy}
              onClick={signIn}
            >
              Sign in
            </button>
          )}
          <Menu
            className="pages"
            label="Pages"
            button={
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 7h14M3 13h14" />
              </svg>
            }
          >
            <Links route={route} />
          </Menu>
        </div>
      </nav>
    </header>
  );
}
