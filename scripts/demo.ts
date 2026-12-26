import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Asset, Keypair, Operation, type contract } from "@stellar/stellar-sdk";
import {
  NETWORK_PASSPHRASE,
  UNIT,
  connect,
  contractLink,
  expectRejected,
  fundAccount,
  read,
  send,
  sleep,
  submitClassic,
  trustAndIssue,
  txLink,
} from "./stellar.ts";
import { submitSoroban } from "./soroban.ts";

const CATEGORY = { transport: 0, accommodation: 1 } as const;
const STATUS = ["Open", "Confirmed", "Completed", "Refunding"] as const;

// Real trips use weeks and months. These are short so the whole story fits in one run.
const JOIN_WINDOW_SECONDS = 120;
const OBJECTION_SECONDS = 20;
const SETTLE_WINDOW_SECONDS = 420;

const PRICE = 1_000n * UNIT;
const TRANSPORT_CAP = 500n * UNIT;
const HOTEL_CAP = 400n * UNIT;
const OPERATOR_FEE = 100n * UNIT;
const SEATS_PER_GROUP = 3;

type Summary = {
  status: number;
  seats: number;
  pool: bigint;
  paid_out: bigint;
};

type Group = { id: string; operator: contract.Client; pilgrims: Keypair[] };

const money = (stroops: bigint): string => `${Number(stroops) / Number(UNIT)} tUSDC`;
const step = (title: string): void => console.log(`\n== ${title}`);
const evidence = (text: string): Uint8Array =>
  new Uint8Array(createHash("sha256").update(text).digest());

function logTx(label: string, hash: string): void {
  console.log(`   ${label}\n     ${txLink(hash)}`);
}

async function loadFactoryId(): Promise<string> {
  if (process.env.FACTORY_ID) return process.env.FACTORY_ID;
  const file = new URL("../deployments/testnet.json", import.meta.url);
  const { factory } = JSON.parse(await readFile(file, "utf8")) as { factory?: string };
  if (!factory) throw new Error("deployments/testnet.json has no factory address");
  return factory;
}

async function showSummary(label: string, group: Group): Promise<Summary> {
  const summary = await read<Summary>(group.operator, "summary");
  console.log(
    `   ${label}: ${STATUS[summary.status]}, ${summary.seats} seats, ` +
      `${money(summary.pool)} held, ${money(summary.paid_out)} paid out`,
  );
  return summary;
}

function expectEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
}

async function main(): Promise<void> {
  const factoryId = await loadFactoryId();
  console.log(`Kloter demo on Stellar testnet\nFactory: ${contractLink(factoryId)}`);

  step("Setup: fresh accounts and a test token (tUSDC has no value)");
  const issuer = Keypair.random();
  const operator = Keypair.random();
  const airline = Keypair.random();
  const hotel = Keypair.random();
  const pilgrims = Array.from({ length: SEATS_PER_GROUP * 2 }, () => Keypair.random());
  const holders = [operator, airline, hotel, ...pilgrims];
  await Promise.all([issuer, ...holders].map(fundAccount));

  const asset = new Asset("tUSDC", issuer.publicKey());
  const token = asset.contractId(NETWORK_PASSPHRASE);
  const issueHash = await submitClassic(
    issuer,
    trustAndIssue(
      asset,
      holders.map((keypair) => ({ keypair, amount: pilgrims.includes(keypair) ? "1000" : "0" })),
    ),
    [issuer, ...holders],
  );
  logTx("Test token issued to 6 pilgrims", issueHash);
  await submitSoroban(issuer, Operation.createStellarAssetContract({ asset }));

  step("1. The operator opens two separate departures");
  const factory = await connect(factoryId, operator);
  const openGroup = async (name: string, members: Keypair[]): Promise<Group> => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const { value: id, hash } = await send<string>(factory, "create_departure", {
      config: {
        name,
        operator: operator.publicKey(),
        token,
        price: PRICE,
        min_seats: SEATS_PER_GROUP,
        max_seats: SEATS_PER_GROUP,
        budget: [
          { category: CATEGORY.transport, vendor: airline.publicKey(), cap_per_seat: TRANSPORT_CAP },
          { category: CATEGORY.accommodation, vendor: hotel.publicKey(), cap_per_seat: HOTEL_CAP },
        ],
        operator_fee: OPERATOR_FEE,
        join_deadline: now + BigInt(JOIN_WINDOW_SECONDS),
        objection_period: BigInt(OBJECTION_SECONDS),
        settle_deadline: now + BigInt(SETTLE_WINDOW_SECONDS),
      },
    });
    logTx(`${name}: vault ${id}`, hash);
    return { id, operator: await connect(id, operator), pilgrims: members };
  };
  const groupA = await openGroup("Departure A", pilgrims.slice(0, SEATS_PER_GROUP));
  const groupB = await openGroup("Departure B", pilgrims.slice(SEATS_PER_GROUP));

  step("2. Every pilgrim pays into the vault of their own group");
  await Promise.all(
    [groupA, groupB].flatMap((group) =>
      group.pilgrims.map(async (pilgrim) => {
        const client = await connect(group.id, pilgrim);
        await send(client, "deposit", { pilgrim: pilgrim.publicKey(), amount: PRICE });
      }),
    ),
  );
  logTx("Departure A confirmed", (await send(groupA.operator, "confirm")).hash);
  logTx("Departure B confirmed", (await send(groupB.operator, "confirm")).hash);
  await showSummary("A", groupA);
  await showSummary("B", groupB);

  step("3. The operator tries to pay double fares out of vault A, to cover group B");
  const fares = TRANSPORT_CAP * BigInt(SEATS_PER_GROUP);
  await expectRejected(groupA.operator, "propose_payment", "CapExceeded", {
    category: CATEGORY.transport,
    amount: fares * 2n,
    evidence_hash: evidence("tickets for groups A and B"),
  });
  console.log("   Refused by the contract: CapExceeded (no transaction was sent)");

  step("4. Group A pays its own fares; group B objects to a suspicious hotel bill");
  const ticket = await send<number>(groupA.operator, "propose_payment", {
    category: CATEGORY.transport,
    amount: fares,
    evidence_hash: evidence("airline invoice, group A"),
  });
  logTx("A: airline payment proposed", ticket.hash);
  const bill = await send<number>(groupB.operator, "propose_payment", {
    category: CATEGORY.accommodation,
    amount: HOTEL_CAP * BigInt(SEATS_PER_GROUP),
    evidence_hash: evidence("unverified hotel invoice, group B"),
  });
  logTx("B: hotel payment proposed", bill.hash);
  for (const pilgrim of groupB.pilgrims.slice(0, 2)) {
    const client = await connect(groupB.id, pilgrim);
    const { hash } = await send(client, "object", {
      pilgrim: pilgrim.publicKey(),
      payment_id: bill.value,
    });
    logTx("B: a pilgrim objects", hash);
  }
  expectEqual((await showSummary("B", groupB)).status, 3, "Departure B status");

  step("5. Group B takes its money back without asking the operator");
  await Promise.all(
    groupB.pilgrims.map(async (pilgrim) => {
      const client = await connect(groupB.id, pilgrim);
      const refund = await send<bigint>(client, "claim_refund", { pilgrim: pilgrim.publicKey() });
      logTx(`B: refunded ${money(refund.value)}`, refund.hash);
    }),
  );
  expectEqual((await showSummary("B", groupB)).pool, 0n, "Departure B pool");

  step("6. Group A: the objection window ends and the airline is paid");
  const payment = await read<{ execute_after: bigint }>(groupA.operator, "payment", {
    id: ticket.value,
  });
  const waitMs = Number(payment.execute_after) * 1000 - Date.now() + 6_000;
  if (waitMs > 0) await sleep(waitMs);
  const executed = await send(groupA.operator, "execute_payment", { payment_id: ticket.value });
  logTx(`A: airline received ${money(fares)}`, executed.hash);

  step("7. Group A departs; a majority says so and only then the operator is paid");
  for (const pilgrim of groupA.pilgrims.slice(0, 2)) {
    const client = await connect(groupA.id, pilgrim);
    const { hash } = await send(client, "attest_departure", { pilgrim: pilgrim.publicKey() });
    logTx("A: a pilgrim confirms departure", hash);
  }
  expectEqual((await showSummary("A", groupA)).status, 2, "Departure A status");

  console.log(`\nDone. Inspect the vaults:\n  A ${contractLink(groupA.id)}\n  B ${contractLink(groupB.id)}`);
}

main().catch((error: unknown) => {
  console.error("\nDemo failed:", error);
  process.exitCode = 1;
});
