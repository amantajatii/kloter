/** Opens two long-running sample departures so the web app has something live to show. */
import {
  CATEGORY,
  HOTEL_CAP,
  PRICE,
  TRANSPORT_CAP,
  createCast,
  deposit,
  evidence,
  loadFactoryId,
  logTx,
  openGroup,
  step,
} from "./group.ts";
import { connect, send } from "./stellar.ts";

const DAY_SECONDS = 86_400;
const TERMS = {
  joinSeconds: 45 * DAY_SECONDS,
  objectionSeconds: 30 * DAY_SECONDS,
  settleSeconds: 120 * DAY_SECONDS,
};

async function main(): Promise<void> {
  const cast = await createCast(8);
  const factory = await connect(await loadFactoryId(), cast.operator);

  step("Sample 1: still collecting deposits");
  const collecting = await openGroup(factory, cast, {
    ...TERMS,
    name: "Sample: collecting deposits",
    pilgrims: cast.pilgrims.slice(0, 3),
    minSeats: 4,
    maxSeats: 10,
  });
  const [first, second, partial] = collecting.pilgrims;
  await Promise.all([
    deposit(collecting, first, PRICE),
    deposit(collecting, second, PRICE),
    deposit(collecting, partial, PRICE / 4n),
  ]);

  step("Sample 2: payments waiting in the objection window");
  const waiting = await openGroup(factory, cast, {
    ...TERMS,
    name: "Sample: payments under review",
    pilgrims: cast.pilgrims.slice(3),
    minSeats: 5,
    maxSeats: 5,
  });
  await Promise.all(
    waiting.pilgrims.map((pilgrim) => deposit(waiting, pilgrim, PRICE)),
  );
  await send(waiting.operator, "confirm");
  const seats = BigInt(waiting.pilgrims.length);
  await send(waiting.operator, "propose_payment", {
    category: CATEGORY.transport,
    amount: TRANSPORT_CAP * seats,
    evidence_hash: evidence("sample airline invoice"),
  });
  const hotel = await send<number>(waiting.operator, "propose_payment", {
    category: CATEGORY.accommodation,
    amount: (HOTEL_CAP * seats) / 2n,
    evidence_hash: evidence("sample hotel deposit"),
  });
  const [objector] = waiting.pilgrims;
  const objection = await send(await connect(waiting.id, objector), "object", {
    pilgrim: objector.publicKey(),
    payment_id: hotel.value,
  });
  logTx("One pilgrim objects to the hotel deposit", objection.hash);
}

main().catch((error: unknown) => {
  console.error("Seeding failed:", error);
  process.exitCode = 1;
});
