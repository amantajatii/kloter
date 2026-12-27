import type { Keypair } from "@stellar/stellar-sdk";
import {
  CATEGORY,
  HOTEL_CAP,
  PRICE,
  OPERATOR_FEE,
  TRANSPORT_CAP,
  type Group,
  createCast,
  deposit,
  evidence,
  loadFactoryId,
  logTx,
  openGroup,
  step,
} from "./group.ts";
import {
  UNIT,
  connect,
  contractLink,
  expectRejected,
  read,
  send,
  sleep,
} from "./stellar.ts";

const STATUS = ["Open", "Confirmed", "Completed", "Refunding"] as const;
const SEATS_PER_GROUP = 3;

// Real trips use weeks and months. These are short so the whole story fits in one run.
const TERMS = {
  minSeats: SEATS_PER_GROUP,
  maxSeats: SEATS_PER_GROUP,
  joinSeconds: 240,
  objectionSeconds: 30,
  departSeconds: 0,
  settleSeconds: 420,
};

type Summary = {
  status: number;
  seats: number;
  pool: bigint;
  operator_paid: bigint;
  refunded: bigint;
  objections: number;
};

const money = (stroops: bigint): string =>
  `${Number(stroops) / Number(UNIT)} tUSDC`;

async function showSummary(label: string, group: Group): Promise<Summary> {
  const summary = await read<Summary>(group.operator, "summary");
  console.log(
    `   ${label}: ${STATUS[summary.status]}, ${summary.seats} seats, ` +
      `${money(summary.pool)} held, ${money(summary.operator_paid)} in fees, ${money(summary.refunded)} returned`,
  );
  return summary;
}

function expectEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected)
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
}

async function main(): Promise<void> {
  const factoryId = await loadFactoryId();
  console.log(
    `Kloter demo on Stellar testnet\nFactory: ${contractLink(factoryId)}`,
  );

  step("Setup: fresh accounts and a test token (tUSDC has no value)");
  const cast = await createCast(SEATS_PER_GROUP * 2);

  step("1. The operator opens two separate departures");
  const factory = await connect(factoryId, cast.operator);
  const open = (name: string, pilgrims: Keypair[]): Promise<Group> =>
    openGroup(factory, cast, { ...TERMS, name, pilgrims });
  const token = await connect(cast.token, cast.operator);
  const balance = (owner: Keypair) =>
    read<bigint>(token, "balance", { id: owner.publicKey() });
  async function claim(group: Group, expected: bigint) {
    await Promise.all(
      group.pilgrims.map(async (pilgrim) => {
        const client = await connect(group.id, pilgrim);
        const refund = await send<bigint>(client, "claim_refund", {
          pilgrim: pilgrim.publicKey(),
        });
        expectEqual(refund.value, expected, "Claim amount");
        expectEqual(await balance(pilgrim), expected, "Pilgrim balance");
        logTx("Pilgrim received " + money(expected), refund.hash);
      }),
    );
    expectEqual(
      (await showSummary(group.id, group)).pool,
      0n,
      "Remaining pool",
    );
  }
  const groupA = await open(
    "Demo: departure A",
    cast.pilgrims.slice(0, SEATS_PER_GROUP),
  );
  const groupB = await open(
    "Demo: departure B",
    cast.pilgrims.slice(SEATS_PER_GROUP),
  );

  step("2. Every pilgrim pays into the vault of their own group");
  await Promise.all(
    [groupA, groupB].flatMap((group) =>
      group.pilgrims.map((pilgrim) => deposit(group, pilgrim, PRICE)),
    ),
  );
  logTx("Departure A confirmed", (await send(groupA.operator, "confirm")).hash);
  logTx("Departure B confirmed", (await send(groupB.operator, "confirm")).hash);
  await showSummary("A", groupA);
  await showSummary("B", groupB);

  step(
    "3. The operator tries to pay double fares out of vault A, to cover group B",
  );
  const fares = TRANSPORT_CAP * BigInt(SEATS_PER_GROUP);
  await expectRejected(groupA.operator, "propose_payment", "CapExceeded", {
    category: CATEGORY.transport,
    amount: fares * 2n,
    evidence_hash: evidence("tickets for groups A and B"),
  });
  console.log(
    "   Refused by the contract: CapExceeded (no transaction was sent)",
  );

  step(
    "4. Group A pays its own fares; group B objects to a suspicious hotel bill",
  );
  const ticket = await send<number>(groupA.operator, "propose_payment", {
    category: CATEGORY.transport,
    amount: fares,
    evidence_hash: evidence("airline invoice, group A"),
  });
  logTx("A: airline payment proposed", ticket.hash);
  const voters = await Promise.all(
    groupB.pilgrims.slice(0, 2).map((pilgrim) => connect(groupB.id, pilgrim)),
  );
  const bill = await send(groupB.operator, "propose_payment", {
    category: CATEGORY.accommodation,
    amount: HOTEL_CAP * BigInt(SEATS_PER_GROUP),
    evidence_hash: evidence("unverified hotel invoice, group B"),
  });
  logTx("B: hotel payment proposed", bill.hash);
  await Promise.all(
    voters.map(async (client, i) => {
      const pilgrim = groupB.pilgrims[i];
      const { hash } = await send(client, "object", {
        pilgrim: pilgrim.publicKey(),
      });
      logTx("B: a pilgrim objects", hash);
    }),
  );
  const stopped = await showSummary("B", groupB);
  expectEqual(stopped.objections, 2, "Standing objections");
  expectEqual(stopped.status, 3, "Departure B status");
  step("5. Group B takes its money back without asking the operator");
  await claim(groupB, PRICE);
  expectEqual(await balance(cast.hotel), 0n, "Hotel balance");

  step("6. Group A: the objection window ends and the airline is paid");
  const payment = await read<{ execute_after: bigint }>(
    groupA.operator,
    "payment",
    {
      id: ticket.value,
    },
  );
  const waitMs = Number(payment.execute_after) * 1000 - Date.now() + 6_000;
  if (waitMs > 0) await sleep(waitMs);
  const executed = await send(groupA.operator, "execute_payment", {
    payment_id: ticket.value,
  });
  expectEqual(await balance(cast.airline), fares, "Airline received");
  logTx(`A: airline received ${money(fares)}`, executed.hash);

  step("7. A majority confirms departure. The operator gets only its fee.");
  for (const pilgrim of groupA.pilgrims.slice(0, 2)) {
    const client = await connect(groupA.id, pilgrim);
    const { hash } = await send(client, "attest_departure", {
      pilgrim: pilgrim.publicKey(),
    });
    logTx("A: a pilgrim confirms departure", hash);
  }
  const completed = await showSummary("A", groupA);
  expectEqual(completed.status, 2, "Departure A status");
  const fee = OPERATOR_FEE * BigInt(SEATS_PER_GROUP);
  expectEqual(completed.operator_paid, fee, "Agreed fee");
  expectEqual(await balance(cast.operator), fee, "Operator balance");
  expectEqual(await balance(cast.airline), fares, "Final airline balance");
  step("8. Each seat claims the unspent hotel budget");
  await claim(groupA, HOTEL_CAP);

  console.log(
    `\nDone. Inspect the vaults:\n  A ${contractLink(groupA.id)}\n  B ${contractLink(groupB.id)}`,
  );
}

main().catch((error: unknown) => {
  console.error("\nDemo failed:", error);
  process.exitCode = 1;
});
