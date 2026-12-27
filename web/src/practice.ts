import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { network } from "./chain";
import { Notice } from "./errors";

const STORAGE_KEY = "kloter-practice-account";
const FRIENDBOT_URL = "https://friendbot.stellar.org";

function load(): Keypair | null {
  try {
    const secret = localStorage.getItem(STORAGE_KEY);
    if (!secret) return null;
    return Keypair.fromSecret(secret);
  } catch {
    return null;
  }
}

/** Returns this browser's throwaway testnet account, creating and funding it once. */
export async function openPractice(): Promise<string> {
  const saved = load();
  if (saved) {
    sessionStorage.setItem(STORAGE_KEY, saved.publicKey());
    return saved.publicKey();
  }
  const keypair = Keypair.random();
  const response = await fetch(`${FRIENDBOT_URL}?addr=${keypair.publicKey()}`);
  if (!response.ok)
    throw new Notice(
      "The testnet could not fund a practice account. Try again in a moment.",
    );
  localStorage.setItem(STORAGE_KEY, keypair.secret());
  sessionStorage.setItem(STORAGE_KEY, keypair.publicKey());
  return keypair.publicKey();
}

export function savedPractice() {
  try {
    const account = load()?.publicKey();
    return account && sessionStorage.getItem(STORAGE_KEY) === account
      ? account
      : "";
  } catch {
    return "";
  }
}
export function closePractice(remove = false) {
  sessionStorage.removeItem(STORAGE_KEY);
  if (remove) localStorage.removeItem(STORAGE_KEY);
}

export async function signPractice(transactionXdr: string): Promise<string> {
  const keypair = load();
  if (!keypair || keypair.publicKey() !== savedPractice())
    throw new Notice("The practice account is gone. Sign in again.");
  const transaction = TransactionBuilder.fromXDR(transactionXdr, network);
  transaction.sign(keypair);
  return transaction.toXDR();
}
