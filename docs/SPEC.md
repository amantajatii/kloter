# Kloter: design notes

How the contracts work and why. The [README](../README.md) covers the problem, how to run it, and every known limit.

## 1. Summary

Kloter is a vault for the money of one umrah departure on Stellar. Pilgrims pay into the vault of their own group. Vendor payments are capped per cost and can only go to addresses named at the start. The operator receives only the agreed fee, after a majority says the group has departed. Pilgrims take back what is left without asking the operator.

**Users:** licensed umrah operators who want to prove that deposits are safe, and pilgrims who pay months ahead.

## 2. The gap it fills

- The national police task force for hajj and umrah recorded 3,550 people who did not depart and Rp116.7 billion lost (RMOL, 7 July 2026). The figure does not separate hajj from umrah.
- Government Regulation 38/2021 requires a holding account that is separate from the operating account (Article 3), and names seven minimum uses for the money (Article 5).
- The regulation does not say when money may be released, does not separate money per departure, and gives pilgrims no way to take money back. Kloter models those three rules.
- The government is drafting a new escrow requirement (Antara, 1 December 2026).

Kloter does not replace the holding account. The regulation requires an account at an Islamic bank.

## 3. Contracts

Two Soroban contracts, Rust SDK 30.

**Factory** deploys one vault for each departure and keeps the list. Each vault has its own address and balance, so the ledger itself keeps groups apart.

**Vault** has no admin and no upgrade function. Its configuration never changes after creation.

### Configuration

| Field                    | Meaning                                                           |
| ------------------------ | ----------------------------------------------------------------- |
| `name`                   | Group name, 1 to 64 bytes                                         |
| `operator`               | Address of the travel operator                                    |
| `token`                  | Address of the token                                              |
| `price`                  | Price of one seat                                                 |
| `min_seats`, `max_seats` | Limits on the number of seats                                     |
| `budget`                 | List of costs: category, vendor address, cap per seat             |
| `operator_fee`           | Fee per seat, paid only on completion                             |
| `join_deadline`          | Last moment to deposit and to confirm the trip                    |
| `objection_period`       | How long each payment waits, at least 30 seconds                  |
| `departs_at`             | Earliest time a pilgrim can confirm departure                     |
| `settle_deadline`        | Last moment to confirm departure, at most 730 days after creation |

The categories follow Article 5: transport, accommodation, meals, guidance, health, protection, documents. All caps plus `operator_fee` must equal `price`.

At creation, `join_deadline` must be in the future. Both `join_deadline + objection_period` and `departs_at` must be earlier than `settle_deadline`. For practice, departure may come before joining closes. The web app warns about this, and about any waiting period shorter than one day.

A vendor address cannot be the operator or the vault.

### States

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> Confirmed: operator confirms the trip
  Open --> Refunding: joining closes unconfirmed
  Confirmed --> Completed: majority confirms departure
  Confirmed --> Refunding: majority objects, or the deadline passes
```

### Functions

| Function                                           | Caller         | Rule                                                                                                                                                        |
| -------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deposit(pilgrim, amount)`                         | Pilgrim        | While Open and before `join_deadline`. Installments allowed, up to `price` in total                                                                         |
| `withdraw(pilgrim)`                                | Pilgrim        | Everything, while Open. Later only for those without a seat, also in full                                                                                   |
| `confirm()`                                        | Operator       | Before `join_deadline`, with at least `min_seats` paid in full. Locks the seats                                                                             |
| `propose_payment(category, amount, evidence_hash)` | Operator       | While Confirmed. Proposed plus paid cannot exceed the cap times the seats                                                                                   |
| `cancel_payment(payment_id)`                       | Operator       | Only a pending payment. Its share of the cap becomes available again                                                                                        |
| `object(pilgrim)`                                  | Seated pilgrim | While Confirmed, even without a pending bill. One standing objection per seat covers the whole group. More than half the seats moves the vault to Refunding |
| `withdraw_objection(pilgrim)`                      | Seated pilgrim | Takes back your own objection while Confirmed                                                                                                               |
| `execute_payment(payment_id)`                      | Anyone         | After the waiting period and before the settle deadline, only to the vendor of that cost                                                                    |
| `attest_departure(pilgrim)`                        | Seated pilgrim | Once per seat, from `departs_at` until before `settle_deadline`. A majority completes the trip and pays the operator `operator_fee × seats`                 |
| `trigger_refund()`                                 | Anyone         | Once the deadline of the current state has passed                                                                                                           |
| `claim_refund(pilgrim)`                            | Anyone         | In Completed or Refunding, pays one equal share per seat, once, always to the pilgrim's address                                                             |
| `summary()` and other reads                        | Anyone         | Data for the public pages                                                                                                                                   |

Completed and Refunding both cancel every pending payment. Cancelling or splitting a bill never clears objections. A pilgrim can still object after a bill's waiting period while the vault is Confirmed.

### Accounting

The seated group's money always equals the sum of `lines[].paid`, `operator_paid`, `refunded` and `pool`. Pending amounts are still part of `pool`. Money from people without a seat is tracked apart as `unseated`.

The last claim receives the rounding remainder. Tokens sent straight to the vault without `deposit` do not count as a deposit.

### Invariants under test

1. Tokens only leave to a listed vendor, to the pilgrim who paid, or to the operator on completion.
2. The amount paid for each cost never exceeds its cap.
3. The vault can always cover every recorded obligation.
4. Money from pilgrims without a seat never pays a vendor.
5. No refund is claimed twice and no vote counts twice.
6. Actions in vault A never change the balance of vault B.

The third invariant assumes a token without clawback or transfer fees. The web app marks every token except native XLM as unverified.

## 4. Why these choices

- **A veto instead of approvals.** Asking a whole group to approve each bill would stall flights and hotels that have booking deadlines. The operator can pay within the caps by default, and the group can stop everything.
- **One objection for the whole group, not per bill.** With objections per bill, an operator could split or replace bills to reset the count.
- **The fee is fixed and paid last.** The operator gains nothing from spending less than planned, and leftover money goes to the pilgrims.
- **Anyone can execute a due payment or start a refund.** Nobody can block an outcome by staying silent.
- **No admin and no upgrades.** Pilgrims do not have to trust Kloter. The cost is that a bug in a live vault stays there.

## 5. App

- **Web (Vite, React, TypeScript):** group list, public group pages, and actions for operators and pilgrims through a practice account or Stellar Wallets Kit. Public pages need no wallet and read directly from Stellar RPC.
- **Demo script:** `npm run demo` creates new testnet accounts, deploys two vaults, runs the story below and prints a link for the main transactions.

### Demo story

1. The operator creates groups A and B. Pilgrims pay, and both trips are confirmed.
2. The operator tries to pay fares for both groups from vault A. The contract refuses because the amount is over the cap.
3. The operator proposes A's fares and B's hotel. Two of B's three seats object. Each pilgrim in B gets 1,000 tUSDC back.
4. After the waiting period, the airline receives 1,500 tUSDC from A.
5. A majority of A confirms departure. The operator receives 300 tUSDC in fees, and each of the three pilgrims claims 400 tUSDC of unspent budget.

Demo deadlines are seconds and minutes instead of weeks.

## 6. Out of scope

Mainnet, rupiah deposits, passkeys, identity checks, notifications, licence checks for operators, exchange rates, and document storage. Only a hash of each invoice is recorded.

## Sources

- Government Regulation 38/2021: https://peraturan.go.id/id/pp-no-38-tahun-2021
- RMOL, police task force figures: https://rmol.id/read/2026/07/07/713614/kerugian-tembus-rp116-7-miliar-satgas-haji-polri-jerat-32-tersangka-dari-64-laporan
- Antara, planned escrow requirement: https://www.antaranews.com/berita/5889735/cegah-penipuan-kemenhaj-wajibkan-ppiu-miliki-rekening-penampungan
