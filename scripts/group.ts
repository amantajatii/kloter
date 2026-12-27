import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Asset, Keypair, Operation, type contract } from "@stellar/stellar-sdk";
import {
  deploymentFile,
  NETWORK_PASSPHRASE,
  UNIT,
  connect,
  fundAccount,
  send,
  submitClassic,
  trustAndIssue,
  txLink,
} from "./stellar.ts";
import { submitSoroban } from "./soroban.ts";

export const CATEGORY = { transport: 0, accommodation: 1 } as const;
export const PRICE = 1_000n * UNIT;
export const TRANSPORT_CAP = 500n * UNIT;
export const HOTEL_CAP = 400n * UNIT;
export const OPERATOR_FEE = 100n * UNIT;

export type Cast = {
  token: string;
  operator: Keypair;
  airline: Keypair;
  hotel: Keypair;
  pilgrims: Keypair[];
};

export type Group = {
  id: string;
  operator: contract.Client;
  pilgrims: Keypair[];
};

export type Terms = {
  name: string;
  pilgrims: Keypair[];
  minSeats: number;
  maxSeats: number;
  joinSeconds: number;
  objectionSeconds: number;
  departSeconds: number;
  settleSeconds: number;
};

export const step = (title: string): void => console.log(`\n== ${title}`);
export const logTx = (label: string, hash: string): void =>
  console.log(`   ${label}\n     ${txLink(hash)}`);
export const evidence = (text: string): Uint8Array =>
  new Uint8Array(createHash("sha256").update(text).digest());

export async function loadFactoryId(): Promise<string> {
  if (process.env.FACTORY_ID) return process.env.FACTORY_ID;

  const { factory } = JSON.parse(await readFile(deploymentFile, "utf8")) as {
    factory?: string;
  };
  if (!factory)
    throw new Error("deployments/testnet.json has no factory address");
  return factory;
}

/** Creates throwaway testnet accounts and a worthless test token held by the pilgrims. */
export async function createCast(pilgrimCount: number): Promise<Cast> {
  const issuer = Keypair.random();
  const [operator, airline, hotel] = [
    Keypair.random(),
    Keypair.random(),
    Keypair.random(),
  ];
  const pilgrims = Array.from({ length: pilgrimCount }, () => Keypair.random());
  const holders = [operator, airline, hotel, ...pilgrims];
  await Promise.all([issuer, ...holders].map(fundAccount));

  const asset = new Asset("tUSDC", issuer.publicKey());
  const issueHash = await submitClassic(
    issuer,
    trustAndIssue(
      asset,
      holders.map((keypair) => ({
        keypair,
        amount: pilgrims.includes(keypair) ? "1000" : "0",
      })),
    ),
    [issuer, ...holders],
  );
  logTx(`Test token issued to ${pilgrimCount} pilgrims`, issueHash);
  await submitSoroban(issuer, Operation.createStellarAssetContract({ asset }));
  return {
    token: asset.contractId(NETWORK_PASSPHRASE),
    operator,
    airline,
    hotel,
    pilgrims,
  };
}

/** Accounts that use test XLM, so any visitor with a funded account can join. */
export async function createXlmCast(pilgrimCount: number): Promise<Cast> {
  const [operator, airline, hotel] = [
    Keypair.random(),
    Keypair.random(),
    Keypair.random(),
  ];
  const pilgrims = Array.from({ length: pilgrimCount }, () => Keypair.random());
  await Promise.all([operator, airline, hotel, ...pilgrims].map(fundAccount));
  const token = Asset.native().contractId(NETWORK_PASSPHRASE);
  return { token, operator, airline, hotel, pilgrims };
}

export async function openGroup(
  factory: contract.Client,
  cast: Cast,
  terms: Terms,
): Promise<Group> {
  const now = Math.floor(Date.now() / 1000);
  const { value: id, hash } = await send<string>(factory, "create_departure", {
    config: {
      name: terms.name,
      operator: cast.operator.publicKey(),
      token: cast.token,
      price: PRICE,
      min_seats: terms.minSeats,
      max_seats: terms.maxSeats,
      budget: [
        {
          category: CATEGORY.transport,
          vendor: cast.airline.publicKey(),
          cap_per_seat: TRANSPORT_CAP,
        },
        {
          category: CATEGORY.accommodation,
          vendor: cast.hotel.publicKey(),
          cap_per_seat: HOTEL_CAP,
        },
      ],
      operator_fee: OPERATOR_FEE,
      join_deadline: BigInt(now + terms.joinSeconds),
      objection_period: BigInt(terms.objectionSeconds),
      departs_at: BigInt(now + terms.departSeconds),
      settle_deadline: BigInt(now + terms.settleSeconds),
    },
  });
  logTx(`${terms.name}: vault ${id}`, hash);
  return {
    id,
    operator: await connect(id, cast.operator),
    pilgrims: terms.pilgrims,
  };
}

export async function deposit(
  group: Group,
  pilgrim: Keypair,
  amount: bigint,
): Promise<void> {
  const client = await connect(group.id, pilgrim);
  await send(client, "deposit", { pilgrim: pilgrim.publicKey(), amount });
}
