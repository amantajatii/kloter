import { afterEach, expect, it, vi } from "vitest";
import { Account, contract, Keypair } from "@stellar/stellar-sdk";
import {
  broadcast,
  FailedReceipt,
  retryFailed,
  UnknownReceipt,
} from "../../scripts/receipt.ts";
import { build, factory, fresh, submit, testXlm, token } from "./chain";
import { closePractice, openPractice, savedPractice } from "./practice";
import { explain } from "./errors";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("rebuilds after a failed receipt and requests one new signature", async () => {
  const retry = vi.fn();
  const send = vi
    .fn()
    .mockRejectedValueOnce(new FailedReceipt("hash", 10))
    .mockResolvedValue("SUCCESS");
  expect(await retryFailed(send, retry)).toBe("SUCCESS");
  expect(send).toHaveBeenCalledTimes(2);
  expect(retry).toHaveBeenCalledOnce();
});
it("reports the new simulation refusal and does not sign again", async () => {
  const refusal = Error("Error(Contract, #33)");
  const send = vi
    .fn()
    .mockRejectedValueOnce(new FailedReceipt("hash", 10))
    .mockRejectedValue(refusal);
  await expect(retryFailed(send)).rejects.toBe(refusal);
  expect(explain(refusal)).toBe("You already objected.");
  expect(send).toHaveBeenCalledTimes(2);
});
it("limits retries even when every receipt fails", async () => {
  const send = vi.fn().mockRejectedValue(new FailedReceipt("hash", 10));
  await expect(retryFailed(send)).rejects.toBeInstanceOf(FailedReceipt);
  expect(send).toHaveBeenCalledTimes(4);
});
it("polls the original hash until expiry without submitting twice", async () => {
  vi.useFakeTimers();
  const tx = build(
    new Account(contract.NULL_ACCOUNT, "0"),
    factory,
    "count",
    [],
  );
  const server = {
    sendTransaction: vi.fn().mockRejectedValue(Error("lost response")),
    getTransaction: vi.fn().mockResolvedValue({ status: "NOT_FOUND" }),
  };
  const result = retryFailed(() => broadcast(server, tx)).catch((e) => e);
  await vi.advanceTimersByTimeAsync(121000);
  const error = await result;
  expect(error).toBeInstanceOf(UnknownReceipt);
  expect(server.sendTransaction).toHaveBeenCalledOnce();
  expect(server.getTransaction.mock.calls.length).toBeGreaterThan(1);
  const hashes = new Set(
    server.getTransaction.mock.calls.map(([hash]) => hash),
  );
  expect(hashes.size).toBe(1);
  expect(explain(error)).toContain(server.getTransaction.mock.calls[0][0]);
});
it("blocks unlisted targets before signing", async () => {
  const sign = vi.fn();
  await expect(
    submit(contract.NULL_ACCOUNT, testXlm, "execute_payment", [], sign),
  ).rejects.toThrow("not listed");
  expect(sign).not.toHaveBeenCalled();
  expect(await token(testXlm)).toEqual({ symbol: "XLM", d: 7 });
});
it("rejects a stale ledger even on the final attempt", async () => {
  vi.useFakeTimers();
  const load = vi.fn().mockResolvedValue({ latestLedger: -1 });
  const error = expect(fresh(load)).rejects.toThrow("catching up");
  await vi.runAllTimersAsync();
  await error;
  expect(load).toHaveBeenCalledTimes(12);
});
it("signs out without deleting the key until explicitly requested", async () => {
  const pair = Keypair.random();
  const storage = new Map([["kloter-practice-account", pair.secret()]]);
  for (const name of ["localStorage", "sessionStorage"]) {
    const data = name === "localStorage" ? storage : new Map<string, string>();
    vi.stubGlobal(name, {
      getItem: data.get.bind(data),
      setItem: data.set.bind(data),
      removeItem: data.delete.bind(data),
    });
  }
  expect(await openPractice()).toBe(pair.publicKey());
  expect(savedPractice()).toBe(pair.publicKey());
  closePractice();
  expect(savedPractice()).toBe("");
  expect(await openPractice()).toBe(pair.publicKey());
  closePractice(true);
  expect(storage.size).toBe(0);
});
it("allows public browsing with blocked storage", () => {
  vi.stubGlobal("localStorage", {
    getItem() {
      throw Error("blocked");
    },
  });
  expect(savedPractice()).toBe("");
});
