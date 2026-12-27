import { readFile } from "node:fs/promises";
import { hash, rpc } from "@stellar/stellar-sdk";
import { RPC_URL, deploymentFile } from "./stellar.ts";

/** Checks that the live contracts were built from this code. Run `make build` first. */

const RELEASE_DIR = new URL(
  "../target/wasm32v1-none/release/",
  import.meta.url,
);
const server = new rpc.Server(RPC_URL, { timeout: 15000 });
const hex = (bytes: Uint8Array): string =>
  Buffer.from(hash(Buffer.from(bytes))).toString("hex");

async function built(name: string): Promise<string> {
  const file = new URL(`${name}.wasm`, RELEASE_DIR);
  try {
    return hex(await readFile(file));
  } catch (cause) {
    throw new Error(`${name}.wasm is missing. Run "make build" first.`, {
      cause,
    });
  }
}

const live = async (contractId: string): Promise<string> =>
  hex(await server.getContractWasmByContractId(contractId));

async function main(): Promise<void> {
  const deployment = JSON.parse(await readFile(deploymentFile, "utf8")) as {
    factory: string;
    samples?: { groups?: string[] };
  };
  // Pass vault addresses to check your own group instead of the samples.
  const asked = process.argv.slice(2);
  const vaults = asked.length ? asked : (deployment.samples?.groups ?? []);
  const [factoryCode, vaultCode] = await Promise.all([
    built("kloter_factory"),
    built("kloter_vault"),
  ]);
  const checks = await Promise.all(
    [
      { name: "Factory", id: deployment.factory, expected: factoryCode },
      ...vaults.map((id) => ({ name: "Vault", id, expected: vaultCode })),
    ].map(async (check) => ({ ...check, actual: await live(check.id) })),
  );
  for (const { name, id, expected, actual } of checks)
    console.log(
      `${actual === expected ? "MATCH   " : "DIFFERENT"} ${name} ${id}\n   live  ${actual}\n   built ${expected}`,
    );
  if (checks.some(({ expected, actual }) => actual !== expected))
    throw new Error(
      "A live contract does not match this build. The README lists the system and tool versions that give the same bytes.",
    );
  console.log("\nThe live contracts were built from this code.");
}

main().catch((error: unknown) => {
  console.error(
    "Check failed:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
