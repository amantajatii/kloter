import { Buffer } from "buffer";
import type { rpc, Transaction } from "@stellar/stellar-sdk";

export class UnknownReceipt extends Error {}
export class FailedReceipt extends Error {
  readonly ledger: number;
  constructor(hash: string, ledger: number) {
    super("Transaction failed: " + hash);
    this.ledger = ledger;
  }
}

export async function broadcast(
  server: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
  tx: Transaction,
) {
  const hash = Buffer.from(tx.hash()).toString("hex");
  const expires = Number(tx.timeBounds?.maxTime);
  if (!expires) throw new Error("Missing transaction expiry.");
  // A lost response can still mean the transaction reached the ledger.
  const sent = await server.sendTransaction(tx).catch(() => null);
  if (sent?.status === "ERROR" || sent?.status === "TRY_AGAIN_LATER")
    throw new Error("Network refused transaction " + hash);
  for (;;) {
    const receipt = await server.getTransaction(hash).catch(() => null);
    if (receipt?.status === "SUCCESS") return receipt;
    if (receipt?.status === "FAILED")
      throw new FailedReceipt(hash, receipt.ledger);
    if (Date.now() >= expires * 1000)
      throw new UnknownReceipt(
        "Result unknown. Check this transaction before trying again: " + hash,
      );
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

export async function retryFailed<T>(
  attempt: () => Promise<T>,
  onRetry?: (error: FailedReceipt) => void,
) {
  for (let i = 1; ; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof FailedReceipt) || i >= 4) throw error;
      onRetry?.(error);
    }
  }
}
