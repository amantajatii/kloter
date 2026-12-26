import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { StellarWalletsKit as Kit } from "@creit.tech/stellar-wallets-kit/sdk";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import {
  TransactionBuilder,
  rpc,
  scValToNative,
  type xdr,
} from "@stellar/stellar-sdk";
import { build, network, server } from "./chain";
import { Notice } from "./errors";
Kit.init({
  modules: [new VarialModule()],
  network: Object.values(Networks).find((value) => value === network),
});
async function check() {
  if ((await Kit.getNetwork()).networkPassphrase !== network)
    throw new Notice(
      "Wrong network. Switch your wallet to Stellar Testnet and reconnect.",
    );
}
export async function connect() {
  const { address } = await Kit.authModal();
  await check();
  return address;
}
export const disconnect = () => Kit.disconnect();
export async function send(
  address: string,
  id: string,
  method: string,
  args: xdr.ScVal[],
) {
  await check();
  if ((await Kit.getAddress()).address !== address)
    throw new Notice("Your account changed. Reconnect your wallet.");
  const tx = build(await server.getAccount(address), id, method, args);
  const sim = await server.simulateTransaction(tx);
  if ("error" in sim) throw Error(sim.error);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  const signed = await Kit.signTransaction(prepared.toXDR(), {
    address,
    networkPassphrase: network,
  });
  const res = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed.signedTxXdr, network),
  );
  if (!["PENDING", "DUPLICATE"].includes(res.status))
    throw new Notice(
      "Transaction not accepted. Check your balance and try again.",
    );
  const result = await server.pollTransaction(res.hash);
  if (result.status === "FAILED")
    throw new Notice("Transaction failed. Refresh the group and try again.");
  if (result.status !== "SUCCESS")
    throw new Notice(
      "Still awaiting confirmation. Check your wallet before retrying.",
    );
  return {
    hash: res.hash,
    created:
      method === "create_departure" && result.returnValue
        ? String(scValToNative(result.returnValue))
        : "",
  };
}
