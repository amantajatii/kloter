import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  Address,
  Keypair,
  Operation,
  hash,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { contractLink, fundAccount, txLink } from "./stellar.ts";
import { submitSoroban } from "./soroban.ts";

const RELEASE_DIR = new URL(
  "../target/wasm32v1-none/release/",
  import.meta.url,
);
const OUTPUT = new URL("../deployments/testnet.json", import.meta.url);

async function main(): Promise<void> {
  const vaultWasm = await readFile(new URL("kloter_vault.wasm", RELEASE_DIR));
  const factoryWasm = await readFile(
    new URL("kloter_factory.wasm", RELEASE_DIR),
  );

  // The factory has no admin, so this key is worthless once the deployment is done.
  const deployer = Keypair.random();
  await fundAccount(deployer);

  const vaultUpload = await submitSoroban(
    deployer,
    Operation.uploadContractWasm({ wasm: vaultWasm }),
  );
  await submitSoroban(
    deployer,
    Operation.uploadContractWasm({ wasm: factoryWasm }),
  );

  const vaultHash = hash(vaultWasm);
  const created = await submitSoroban(
    deployer,
    Operation.createCustomContract({
      address: Address.fromString(deployer.publicKey()),
      wasmHash: hash(factoryWasm),
      constructorArgs: [xdr.ScVal.scvBytes(vaultHash)],
    }),
  );
  if (!created.returnValue)
    throw new Error("The factory deployment returned no address");
  const factory = String(scValToNative(created.returnValue));

  const deployment = {
    network: "testnet",
    factory,
    vaultWasmHash: Buffer.from(vaultHash).toString("hex"),
    vaultUploadTx: vaultUpload.txHash,
    factoryDeployTx: created.txHash,
    deployedAt: new Date().toISOString(),
  };
  await mkdir(new URL(".", OUTPUT), { recursive: true });
  await writeFile(OUTPUT, `${JSON.stringify(deployment, null, 2)}\n`);
  console.log(
    `Factory ${contractLink(factory)}\nTransaction ${txLink(created.txHash)}`,
  );
}

main().catch((error: unknown) => {
  console.error("Deployment failed:", error);
  process.exitCode = 1;
});
