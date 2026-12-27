import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { network } from "./chain";
import { Notice } from "./errors";

const STORAGE_KEY = "kloter-practice-account";
const FRIENDBOT_URL = "https://friendbot.stellar.org";

function load(): Keypair | null {
  const secret = localStorage.getItem(STORAGE_KEY);
  if (!secret) return null;
  try {
    return Keypair.fromSecret(secret);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

/** Returns this browser's throwaway testnet account, creating and funding it once. */
export async function openPractice(): Promise<string> {
  const saved = load();
  if (saved) return saved.publicKey();
  const keypair = Keypair.random();
  const response = await fetch(`${FRIENDBOT_URL}?addr=${keypair.publicKey()}`);
  if (!response.ok)
    throw new Notice(
      "The testnet could not fund a practice account. Try again in a moment.",
    );
  localStorage.setItem(STORAGE_KEY, keypair.secret());
  return keypair.publicKey();
}

export const savedPractice = (): string => load()?.publicKey() ?? "";

export async function signPractice(transactionXdr: string): Promise<string> {
  const keypair = load();
  if (!keypair)
    throw new Notice("The practice account is gone. Sign in again.");
  const transaction = TransactionBuilder.fromXDR(transactionXdr, network);
  transaction.sign(keypair);
  return transaction.toXDR();
}
