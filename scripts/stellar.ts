import { pathToFileURL } from "node:url";
import { broadcast, retryFailed } from "./receipt.ts";
import {
  rpc,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  contract,
} from "@stellar/stellar-sdk";

export const deploymentFile = process.env.DEPLOYMENT_FILE
  ? pathToFileURL(process.env.DEPLOYMENT_FILE)
  : new URL("../deployments/testnet.json", import.meta.url);
export const RPC_URL =
  process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
export const HORIZON_URL =
  process.env.HORIZON_URL ?? "https://horizon-testnet.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const UNIT = 10_000_000n;

const FRIENDBOT_URL = "https://friendbot.stellar.org";
const EXPLORER_URL = "https://stellar.expert/explorer/testnet";
const FRIENDBOT_ATTEMPTS = 4;

const server = new rpc.Server(RPC_URL, { timeout: 15000 });
export const horizon = new Horizon.Server(HORIZON_URL);

export const txLink = (hash: string): string => `${EXPLORER_URL}/tx/${hash}`;
export const contractLink = (id: string): string =>
  `${EXPLORER_URL}/contract/${id}`;
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function fundAccount(keypair: Keypair): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(
      `${FRIENDBOT_URL}?addr=${keypair.publicKey()}`,
    );
    if (response.ok) return;
    if (attempt === FRIENDBOT_ATTEMPTS) {
      throw new Error(
        `Friendbot failed with HTTP ${response.status}: ${await response.text()}`,
      );
    }
    await sleep(attempt * 1_500);
  }
}

export async function submitClassic(
  source: Keypair,
  operations: Parameters<TransactionBuilder["addOperation"]>[0][],
  signers: Keypair[],
): Promise<string> {
  const account = await horizon.loadAccount(source.publicKey());
  const builder = new TransactionBuilder(account, {
    fee: String(Number(BASE_FEE) * 10),
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  operations.forEach((operation) => builder.addOperation(operation));
  const transaction = builder.setTimeout(60).build();
  transaction.sign(...signers);
  const result = await horizon.submitTransaction(transaction);
  return result.hash;
}

export function trustAndIssue(
  asset: Asset,
  holders: { keypair: Keypair; amount: string }[],
): Parameters<TransactionBuilder["addOperation"]>[0][] {
  return holders.flatMap(({ keypair, amount }) => [
    Operation.changeTrust({ asset, source: keypair.publicKey() }),
    ...(Number(amount) > 0
      ? [Operation.payment({ asset, destination: keypair.publicKey(), amount })]
      : []),
  ]);
}

type Method = (
  args?: Record<string, unknown>,
  options?: contract.MethodOptions,
) => Promise<contract.AssembledTransaction<unknown>>;

export async function connect(
  contractId: string,
  signer: Keypair,
): Promise<contract.Client> {
  return contract.Client.from({
    contractId,
    rpcUrl: RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    publicKey: signer.publicKey(),
    ...contract.basicNodeSigner(signer, NETWORK_PASSPHRASE),
  });
}

const methodOf = (client: contract.Client, name: string): Method => {
  const method = (client as unknown as Record<string, Method | undefined>)[
    name
  ];
  if (!method) throw new Error(`Contract has no method "${name}"`);
  return method.bind(client);
};

export class ContractError extends Error {
  readonly code: string;
  constructor(method: string, code: string) {
    super(`${method} was refused by the contract: ${code}`);
    this.name = "ContractError";
    this.code = code;
  }
}

function errorName(client: contract.Client, simulationError: string): string {
  const code = /Error\(Contract, #(\d+)\)/.exec(simulationError)?.[1];
  const match = client.spec
    .errorCases()
    .find((entry) => String(entry.value) === code);
  return match ? String(match.name) : simulationError;
}

/** Simulates a call and turns a contract refusal into a named error. */
async function prepare(
  client: contract.Client,
  name: string,
  args?: Record<string, unknown>,
): Promise<contract.AssembledTransaction<unknown>> {
  const transaction = await methodOf(client, name)(args);
  const { simulation } = transaction;
  if (simulation && "error" in simulation) {
    throw new ContractError(name, errorName(client, simulation.error));
  }
  return transaction;
}

/** Contract functions that return `Result` come back wrapped; plain values do not. */
function unwrap(value: unknown): unknown {
  const isResult =
    typeof value === "object" &&
    value !== null &&
    "isErr" in value &&
    "unwrap" in value;
  return isResult ? (value as { unwrap(): unknown }).unwrap() : value;
}

export async function read<T>(
  client: contract.Client,
  name: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const transaction = await prepare(client, name, args);
  return unwrap(transaction.result) as T;
}

async function sendOnce<T>(
  client: contract.Client,
  name: string,
  args?: Record<string, unknown>,
): Promise<{ value: T; hash: string }> {
  const transaction = await prepare(client, name, args);
  await transaction.sign();
  if (!transaction.signed) throw new Error("Missing signature");
  const result = await broadcast(server, transaction.signed);
  if (!result.returnValue)
    throw new Error("Missing return value: " + result.txHash);
  return {
    value: unwrap(transaction.options.parseResultXdr(result.returnValue)) as T,
    hash: result.txHash,
  };
}

export async function send<T>(
  client: contract.Client,
  name: string,
  args?: Record<string, unknown>,
): Promise<{ value: T; hash: string }> {
  return retryFailed(
    () => sendOnce<T>(client, name, args),
    () => console.log(name + " failed on the ledger. Preparing again."),
  );
}

/** Passes only when the contract refuses the call for exactly the expected reason. */
export async function expectRejected(
  client: contract.Client,
  name: string,
  expectedCode: string,
  args: Record<string, unknown>,
): Promise<void> {
  try {
    await prepare(client, name, args);
  } catch (error) {
    if (error instanceof ContractError && error.code === expectedCode) return;
    throw error;
  }
  throw new Error(
    `Expected the contract to refuse "${name}" with ${expectedCode}`,
  );
}
