import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { StellarWalletsKit as Kit } from "@creit.tech/stellar-wallets-kit/sdk";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { network } from "./chain";
import { Notice } from "./errors";

Kit.init({
  modules: [new VarialModule()],
  network: Object.values(Networks).find((value) => value === network),
});

async function requireNetwork(): Promise<void> {
  if ((await Kit.getNetwork()).networkPassphrase !== network)
    throw new Notice("Switch your wallet to Stellar Testnet, then try again.");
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
