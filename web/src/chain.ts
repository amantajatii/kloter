import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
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

async function read<T>(
  id: string,
  method: string,
  ...args: xdr.ScVal[]
): Promise<T> {
  for (let i = 1; ; i += 1) {
    const sim = await simulate(
      build(new Account(contract.NULL_ACCOUNT, "0"), id, method, args),
    );
    // The public RPC runs several nodes, and some lag behind the others.
    if (sim.latestLedger < newestLedger && i < CATCH_UP_TRIES) {
      await wait(CATCH_UP_MS);
      continue;
    }
    if ("error" in sim) throw Error(sim.error);
    if (!sim.result) throw new Notice("No contract data returned.");
    return scValToNative(sim.result.retval);
  }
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
  return { symbol, d };
}
export async function departures() {
  const ids: string[] = [];
  for (let end = await read<number>(factory, "count"); end > 0; end -= 25) {
    ids.push(
      ...(
        await read<string[]>(
          factory,
          "departures",
          u32(Math.max(0, end - 25)),
          u32(Math.min(end, 25)),
        )
      ).reverse(),
    );
  }
  return ids;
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
  const [g, ids] = await Promise.all([group(id), departures()]);
  const listed = ids.includes(id);
  const person = wallet && listed ? await membership(id, wallet) : undefined;
  const payments: Payment[] = [];
  const votes = new Set<number>();
  if (!Number.isSafeInteger(g.s.payment_count) || g.s.payment_count < 0)
    throw new Notice("This is not a Kloter vault.");
  // Never paginate through an arbitrary count supplied by an unlisted contract.
  const limit = listed ? g.s.payment_count : Math.min(20, g.s.payment_count);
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
        for (const entry of (await server.getLedgerEntries(...keys)).entries)
          if (entry.key.type === "contractData")
            votes.add(scValToNative(entry.key.contractData.key)[1]);
    }
  }
  return { ...g, listed, person, payments, votes };
}
const CREATE = "create_departure";
const CREATE_ATTEMPTS = 4;

/** Prepares, signs and submits one call, then waits for the final result. */
async function attempt(
  address: string,
  id: string,
  method: string,
  args: xdr.ScVal[],
  sign: (transactionXdr: string) => Promise<string>,
) {
  const tx = build(await server.getAccount(address), id, method, args);
  const sim = await server.simulateTransaction(tx);
  if ("error" in sim) throw Error(sim.error);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  const signed = await sign(prepared.toXDR());
  const sent = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed, network),
  );
  if (!["PENDING", "DUPLICATE"].includes(sent.status))
    throw new Notice(
      "The network did not accept this. Check your balance and try again.",
    );
  const result = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (result.status === "NOT_FOUND")
    throw new Notice("Still waiting for the network. Refresh in a minute.");
  return { hash: sent.hash, result };
}

/**
 * The factory numbers its vaults, so two groups created in the same ledger
 * prepare for the same number and the later one fails without any effect.
 * Preparing it again picks up the next number.
 */
export async function submit(...call: Parameters<typeof attempt>) {
  const [, , method] = call;
  const attempts = method === CREATE ? CREATE_ATTEMPTS : 1;
  for (let i = 0; i < attempts; i += 1) {
    const { hash, result } = await attempt(...call);
    if (result.status !== "SUCCESS") continue;
    newestLedger = Math.max(newestLedger, result.ledger);
    const created =
      method === CREATE && result.returnValue
        ? String(scValToNative(result.returnValue))
        : "";
    return { hash, created };
  }
  throw new Notice("This did not go through. Refresh and try again.");
}
export type Group = Awaited<ReturnType<typeof group>>;
export type Vault = Awaited<ReturnType<typeof vault>>;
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
