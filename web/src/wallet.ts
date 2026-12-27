import {
  Networks,
  type SwkAppTheme,
} from "@creit.tech/stellar-wallets-kit/types";
import { StellarWalletsKit as Kit } from "@creit.tech/stellar-wallets-kit/sdk";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { network } from "./chain";
import { Notice, wrongNetwork } from "./errors";

Kit.init({
  modules: [new VarialModule()],
  network: Object.values(Networks).find((value) => value === network),
});

/** The site's own colours, so the wallet list follows dark and light mode. */
const THEME: SwkAppTheme = {
  background: "var(--raised)",
  "background-secondary": "var(--raised)",
  "foreground-strong": "var(--ink)",
  foreground: "var(--ink)",
  "foreground-secondary": "var(--muted)",
  primary: "#ff6215",
  "primary-foreground": "#08090b",
  transparent: "transparent",
  lighter: "var(--raised)",
  light: "var(--lift)",
  "light-gray": "var(--muted)",
  gray: "var(--muted)",
  danger: "var(--danger)",
  border: "var(--rule)",
  shadow: "none",
  "border-radius": "0",
  "font-family": "var(--body)",
};
Kit.setTheme(THEME);

async function requireNetwork(): Promise<void> {
  const { networkPassphrase } = await Kit.getNetwork();
  if (networkPassphrase !== network) throw wrongNetwork(networkPassphrase);
}

export async function openWallet(): Promise<string> {
  const { address } = await Kit.authModal();
  await requireNetwork();
  return address;
}

export const closeWallet = () => Kit.disconnect();

export async function signWallet(
  address: string,
  transactionXdr: string,
): Promise<string> {
  await requireNetwork();
  if ((await Kit.getAddress()).address !== address)
    throw new Notice("Your wallet account changed. Sign in again.");
  const { signedTxXdr } = await Kit.signTransaction(transactionXdr, {
    address,
    networkPassphrase: network,
  });
  return signedTxXdr;
}
