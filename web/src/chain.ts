import { Buffer } from "buffer";
import {
  broadcast,
  retryFailed,
  FailedReceipt,
} from "../../scripts/receipt.ts";
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  contract,
  rpc,
  scValToNative,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import deployment from "../../deployments/testnet.json";
import { tokenLabel } from "./domain";
import type { Config, Summary, Payment, Person } from "./domain";
import { Notice } from "./errors";
export const factory: string =
  import.meta.env.VITE_FACTORY || deployment.factory;
export const network: string =
  import.meta.env.VITE_NETWORK_PASSPHRASE || Networks.TESTNET;
export const server = new rpc.Server(
  import.meta.env.VITE_RPC_URL || "https://soroban-testnet.stellar.org",
  { timeout: 15000 },
);
export const explorer = "https://stellar.expert/explorer/testnet/";
export const u32 = xdr.ScVal.scvU32;
export const addr = (id: string) => Address.fromString(id).toScVal();
export function build(
  account: Account,
  id: string,
  method: string,
  args: xdr.ScVal[],
) {
  return new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: network,
  })
    .addOperation(new Contract(id).call(method, ...args))
    .setTimeout(120)
    .build();
}
const CATCH_UP_TRIES = 12;
const CATCH_UP_MS = 600;
const NETWORK_TRIES = 4;
const NETWORK_WAIT_MS = 400;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks again when the public RPC is briefly busy or unreachable. */
async function simulate(tx: ReturnType<typeof build>) {
  for (let i = 1; ; i += 1) {
    try {
      return await server.simulateTransaction(tx);
    } catch (e) {
      if (i === NETWORK_TRIES) throw e;
      await wait(NETWORK_WAIT_MS * 2 ** (i - 1));
    }
  }
}
/** Ledger of this visitor's newest transaction; older answers are stale. */
let newestLedger = 0;
export async function fresh<T extends { latestLedger: number }>(
  fetch: () => Promise<T>,
) {
  for (let i = 0; i < CATCH_UP_TRIES; i++) {
    const result = await fetch();
    if (result.latestLedger >= newestLedger) return result;
    if (i + 1 < CATCH_UP_TRIES) await wait(CATCH_UP_MS);
  }
  throw new Notice("The network is catching up. Try again shortly.");
}

async function read<T>(
  id: string,
  method: string,
  ...args: xdr.ScVal[]
): Promise<T> {
  const sim = await fresh(() =>
    simulate(build(new Account(contract.NULL_ACCOUNT, "0"), id, method, args)),
  );
  if ("error" in sim) throw Error(sim.error);
  if (!sim.result) throw new Notice("No contract data returned.");
  return scValToNative(sim.result.retval);
}
/** Wrapped test XLM. Every funded testnet account already holds it. */
export const testXlm = Asset.native().contractId(network);
export const samples: { airline?: string; hotel?: string; groups?: string[] } =
  "samples" in deployment ? (deployment.samples as object) : {};
export async function token(id: string) {
  if (id === testXlm) return { symbol: "XLM", d: 7 };
  const [symbol, d] = await Promise.all([
    read<string>(id, "symbol"),
    read<number>(id, "decimals"),
  ]);
  if (typeof symbol !== "string" || !Number.isInteger(d) || d < 0 || d > 38)
    throw new Notice("Unsupported token details.");
  return { symbol: tokenLabel(symbol), d };
}
const listed = new Set<string>();
const registry: string[] = [];
export async function departures(limit = Infinity) {
  const count = await read<number>(factory, "count");
  const end = Math.max(0, count - limit);
  for (let high = count; high > end;) {
    if (registry[high - 1]) {
      high--;
      continue;
    }
    let low = Math.max(end, high - 25);
    if (high > registry.length) low = Math.max(low, registry.length);
    const page = await read<string[]>(
      factory,
      "departures",
      u32(low),
      u32(high - low),
    );
    if (page.length !== high - low)
      throw new Notice("Group list is catching up. Try again.");
    page.forEach((id, i) => {
      registry[low + i] = id;
      listed.add(id);
    });
    high = low;
  }

  return { ids: registry.slice(end, count).reverse(), total: count };
}
let loadingRegistry: Promise<unknown> | undefined;
export async function isListed(id: string) {
  if (!StrKey.isValidContract(id)) return false;
  if (!listed.has(id)) {
    loadingRegistry ??= departures().finally(() => {
      loadingRegistry = undefined;
    });
    await loadingRegistry;
  }
  return listed.has(id);
}
export async function group(id: string) {
  if (!StrKey.isValidContract(id))
    throw new Notice("This is not a Kloter vault.");
  const [c, s] = await Promise.all([
    read<Config>(id, "config"),
    read<Summary>(id, "summary"),
  ]);
  if (
    !c ||
    !s ||
    typeof c.name !== "string" ||
    !StrKey.isValidContract(c.token) ||
    !Array.isArray(s.lines) ||
    !Array.isArray(c.budget) ||
    typeof s.pool !== "bigint" ||
    ![0, 1, 2, 3].includes(s.status)
  )
    throw new Notice("This is not a Kloter vault.");
  return { id, c, s, ...(await token(c.token)) };
}
export const membership = (id: string, account: string) =>
  read<Person>(id, "pilgrim", addr(account));
export async function vault(id: string, wallet: string) {
  if (!(await isListed(id))) return null;
  const g = await group(id);
  const person = wallet ? await membership(id, wallet) : undefined;
  const payments: Payment[] = [];
  const votes = new Set<number>();
  if (!Number.isSafeInteger(g.s.payment_count) || g.s.payment_count < 0)
    throw new Notice("This is not a Kloter vault.");
  const limit = g.s.payment_count;
  for (let i = 0; i < limit; i += 20) {
    const page = await read<Payment[]>(id, "payments", u32(i), u32(20));
    payments.push(...page);
    if (!page.length) break;
    if (person?.seated) {
      const keys = page
        .filter((p) => p.status === 0)
        .map((p) =>
          xdr.LedgerKey.contractData(
            new xdr.LedgerKeyContractData({
              contract: Address.fromString(id).toScAddress(),
              key: xdr.ScVal.scvVec([
                xdr.ScVal.scvSymbol("Vote"),
                u32(p.id),
                addr(wallet),
              ]),
              durability: xdr.ContractDataDurability.persistent,
            }),
          ),
        );
      if (keys.length)
        for (const entry of (
          await fresh(() => server.getLedgerEntries(...keys))
        ).entries)
          if (entry.key.type === "contractData")
            votes.add(scValToNative(entry.key.contractData.key)[1]);
    }
  }
  return { ...g, wallet, person, payments, votes };
}
const CREATE = "create_departure";

/** Prepares, signs and submits one call, then waits for the final result. */
async function attempt(
  address: string,
  id: string,
  method: string,
  args: xdr.ScVal[],
  sign: (transactionXdr: string) => Promise<string>,
) {
  const key = xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({
      accountId: Keypair.fromPublicKey(address).xdrPublicKey(),
    }),
  );
  const account = (await fresh(() => server.getLedgerEntries(key))).entries[0]
    ?.val;
  if (account?.type !== "account")
    throw new Notice("Fund this account on Testnet first.");
  const tx = build(
    new Account(address, account.value.seqNum.toString()),
    id,
    method,
    args,
  );
  const sim = await fresh(() => server.simulateTransaction(tx));
  if ("error" in sim) throw Error(sim.error);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  const signed = await sign(prepared.toXDR());
  const signedTx = TransactionBuilder.fromXDR(signed, network);
  if (
    !("timeBounds" in signedTx) ||
    !Buffer.from(signedTx.hash()).equals(Buffer.from(prepared.hash()))
  )
    throw new Notice("Wallet returned a different transaction.");
  try {
    const receipt = await broadcast(server, signedTx);
    newestLedger = Math.max(newestLedger, receipt.ledger);
    return receipt;
  } catch (error) {
    if (error instanceof FailedReceipt)
      newestLedger = Math.max(newestLedger, error.ledger);
    throw error;
  }
}

export async function submit(
  ...call: [...Parameters<typeof attempt>, onRetry?: () => void]
) {
  const [address, id, method, args, sign, onRetry] = call;
  if (method === CREATE ? id !== factory : !listed.has(id))
    throw new Notice("This address is not listed by Kloter.");
  const result = await retryFailed(
    () => attempt(address, id, method, args, sign),
    onRetry,
  );
  const hash = result.txHash;

  const created =
    method === CREATE && result.returnValue
      ? String(scValToNative(result.returnValue))
      : "";
  return { hash, created };
}
export type Group = Awaited<ReturnType<typeof group>>;
export type Vault = NonNullable<Awaited<ReturnType<typeof vault>>>;
export const amount = (n: bigint) => nativeToScVal(n, { type: "i128" });
function record(fields: Record<string, xdr.ScVal>) {
  return nativeToScVal(
    new Map(
      Object.entries(fields).map(([k, v]) => [xdr.ScVal.scvSymbol(k), v]),
    ),
  );
}
export function encode(c: Config) {
  const time = (n: bigint) => nativeToScVal(n, { type: "u64" });
  return record({
    name: nativeToScVal(c.name),
    operator: addr(c.operator),
    token: addr(c.token),
    price: amount(c.price),
    operator_fee: amount(c.operator_fee),
    min_seats: u32(c.min_seats),
    max_seats: u32(c.max_seats),
    join_deadline: time(c.join_deadline),
    settle_deadline: time(c.settle_deadline),
    objection_period: time(c.objection_period),
    budget: xdr.ScVal.scvVec(
      c.budget.map((b) =>
        record({
          category: u32(b.category),
          vendor: addr(b.vendor),
          cap_per_seat: amount(b.cap_per_seat),
        }),
      ),
    ),
  });
}
