import { Networks } from "@stellar/stellar-sdk";
import { UnknownReceipt } from "../../scripts/receipt.ts";
const messages = [
  "",
  "Use 1–64 bytes for the name.",
  "Price must be positive.",
  "Caps must be positive.",
  "Fees cannot be negative.",
  "Caps plus fee must equal price.",
  "Use one to seven categories.",
  "Choose each category once.",
  "The operator cannot be a vendor.",
  "The vault cannot be a vendor.",
  "Set at least one seat.",
  "Maximum seats must be between the minimum and 500.",
  "Joining has closed.",
  "Settlement must follow joining.",
  "Allow at least 30 seconds for objections.",
  "The objection period must fit between deadlines.",
  "This value exceeds the contract limit.",
  "Vault data is missing.",
  "Deposits are closed.",
  "Enter a positive amount.",
  "That exceeds the seat price.",
  "All seats are taken.",
  "There is no deposit to withdraw.",
  "This seat is locked.",
  "Too few pilgrims have paid in full.",
  "Payments require a group with locked seats.",
  "Unknown budget category.",
  "This payment exceeds the category cap.",
  "Too little time remains for objections.",
  "Payment not found.",
  "This payment is no longer pending.",
  "You need a locked seat.",
  "You have no objection to take back.",
  "You already objected.",
  "The objection period is still open.",
  "The departure deadline has passed.",
  "You already confirmed departure.",
  "Refunds cannot start yet.",
  "There is nothing to claim.",
  "This refund was already claimed.",
  "Choose a departure before the confirmation deadline.",
  "Choose a deadline within two years.",
  "Wait until departure day to confirm you have left.",
];
export class Notice extends Error {}

const NETWORK_NAMES: Record<string, string> = {
  [Networks.PUBLIC]: "Main Net",
  [Networks.FUTURENET]: "Futurenet",
};
export const wrongNetwork = (passphrase: string) =>
  new Notice(
    `Your wallet is on ${NETWORK_NAMES[passphrase] ?? "another network"}. Open it, switch to Test Net, then try again.`,
  );
export function explain(e: unknown) {
  if (e instanceof Notice || e instanceof UnknownReceipt) return e.message;
  const text =
    typeof e === "object" && e && "message" in e
      ? String(e.message)
      : String(e);
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(text)?.[1]);
  if (code)
    return (
      messages[code] ??
      (
        {
          101: "Factory setup is incomplete.",
          102: "The departure list is full.",
          103: "Departure not found.",
        } as Record<number, string>
      )[code] ??
      "The contract refused this request."
    );
  if (/reject|declin|denied|cancel|closed/i.test(text))
    return "Wallet request cancelled or rejected.";
  if (/MissingValue|InvalidAction.*function|non-existent contract/i.test(text))
    return "This is not a Kloter vault.";
  return "Could not complete the request. Check your connection and try again.";
}
