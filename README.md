# Kloter

**One vault for each Umrah group.** Kloter holds a pilgrim group's money on Stellar. Vendor payments must stay within agreed caps and go to addresses named before anyone paid. Pilgrims can stop spending together and claim unspent money without asking the operator.

**Try it: [kloter.vercel.app](https://kloter.vercel.app)**. It runs on Stellar testnet with test money, and needs no wallet.

**Watch the demo: [youtu.be/nIxj1Jigni0](https://youtu.be/nIxj1Jigni0)** (1:45).

![A Kloter group page. Two vendor payments are waiting, and one of the three objections needed to stop all spending is recorded.](docs/images/group.jpg)

*Kloter* is the Indonesian word for a departure group of pilgrims. Built for Stellar Hacks: Full Orbit, December 2026.

> Testnet prototype. Not audited. Test tokens have no value.

## The problem

Pilgrims in Indonesia pay a travel operator months before they fly. When an operator fails, that money is often gone. In July 2026 the national police task force for hajj and umrah reported [3,550 people who never departed and losses of Rp116.7 billion](https://rmol.id/read/2026/07/07/713614/kerugian-tembus-rp116-7-miliar-satgas-haji-polri-jerat-32-tersangka-dari-64-laporan). The report does not separate hajj from umrah cases.

[Government Regulation 38/2021](https://peraturan.go.id/id/pp-no-38-tahun-2021) already requires operators to keep pilgrims' money in a separate bank account. It does not say when money may leave that account, does not separate one departure from another, and gives pilgrims no way to take money back themselves. In December 2026 the government said it is [drafting a new escrow requirement](https://www.antaranews.com/berita/5889735/cegah-penipuan-kemenhaj-wajibkan-ppiu-miliki-rekening-penampungan).

Kloter is a working model of those three missing rules.

**Who it is for:** licensed operators who want to prove that deposits are safe, and pilgrims who want to check for themselves.

## What is different

Many escrows hold money until someone approves a payment. A group of 40 pilgrims would never manage that, and flights still have to be booked on time. Kloter turns it around:

- **The operator can pay by default,** but only named vendors, only within fixed caps, and only after a waiting period.
- **The group can stop everything** with a simple majority, any time before the trip is settled. One objection covers all further bills, so splitting a bill does not get around it.
- **Refunds need nobody's permission.** Once spending ends, each seat claims its share directly from the contract.

## How it works

```mermaid
flowchart LR
  P[Pilgrims pay in] --> V[(Vault of one group)]
  V --> B[Bill waits, everyone can see it]
  B -->|no majority objects| D[Named vendor, within the cap]
  B -->|majority objects| R[Spending stops for good]
  V -->|majority confirms departure| F[Operator gets the agreed fee]
  F --> C[Pilgrims claim what is left]
  R --> C
```

1. **Open.** The operator creates a vault for one departure. Price, token, vendors, caps, fee and dates can never change afterwards.
2. **Pay.** Pilgrims deposit, in installments if they like. Until the group is confirmed they can withdraw everything.
3. **Confirm.** Once enough pilgrims have paid in full, the operator locks the seats before joining closes. Partial deposits can still be withdrawn in full.
4. **Spend.** Each vendor payment waits at least 30 seconds. While the group is confirmed, each seat can object to all further spending, even without a pending bill. A pilgrim can withdraw that objection. Once more than half the seats object, spending stops permanently and refunds begin.
5. **Settle.** From the departure time until the confirmation deadline, each seat can confirm departure once. A majority pays the operator only the agreed fee per seat. If the deadline passes first, anyone can start refunds and the operator gets no fee. The deadline must be within 730 days of creation.
6. **Claim.** In either outcome, pending bills are cancelled. Each seat can claim an equal share of the remaining pool. The last claim gets the rounding remainder. Anyone can submit a claim, but the money always goes to the seat holder.

Each departure is its own contract with its own balance, so money for one group cannot pay for another. The vault has no admin and no upgrade function.

## How to run

You need Node.js 22.18 or later. No wallet, Rust or real money is needed.

```bash
npm install
npm run demo
```

The demo creates new testnet accounts, issues its own test token (tUSDC), opens two departures on the live factory, and prints an explorer link for each main step. It shows:

- the operator trying to pay double fares from group A's vault, and the contract refusing with `CapExceeded`
- two of group B's three seats stopping all spending after a hotel proposal. Each gets 1,000 tUSDC back
- group A paying the airline 1,500 tUSDC. After departure votes, the operator gets 300 in fees and each pilgrim claims 400

It checks the refusal code, both objections, the final balances of all participants and both empty pools. Demo deadlines are seconds and minutes instead of weeks.

To open the web app:

```bash
npm run web
```

Open the address it prints. The landing page explains the idea and lets you stop a sample payment. The app is under **Groups**. To try every step yourself in a few minutes:

1. Choose **Start a group**, then sign in with a **practice account**. The app creates a testnet account in your browser and fills it with test money. There is nothing to install.
2. Press **Next** through the five steps to create the example group, deposit the price of the one seat it needs, and confirm the trip.
3. Propose a payment. Choose **Object to further spending** to stop the group and take your refund. In a one-seat group this vote is final.
4. For the other outcome, start a new group. Propose 20 XLM, wait two minutes and pay the vendor. Choose **I have departed** and claim the 70 XLM left after the 10 XLM fee. The example sets departure to now for practice only.

You can also use your own Varial (formerly Freighter) wallet set to Testnet. Group pages can be read without signing in. Practice groups default to native test XLM. Other token contracts can report misleading symbols or balances. Check the token address before signing.

### Contracts

Rust with the `wasm32v1-none` target and Stellar CLI 30 are needed only to change the contracts.

```bash
make test             # build and run the contract tests
make lint             # rustfmt and clippy
npm run test:web      # web unit tests
npm run typecheck     # scripts and web
npm run deploy:testnet  # deploy your own factory after make build
npm run seed            # restore sample groups and funded example vendors
```

To check that the live contracts were built from this code:

```bash
make build && npm run verify
```

It rebuilds both contracts and compares their hashes with the bytes on testnet. Use a Mac with an Apple chip, Rust 1.95.0 and Stellar CLI 30.1.0. On Linux the factory matches, but the compiler gives the vault different bytes, so CI runs this check on a Mac. Add a vault address after `npm run verify --` to check one group.

No environment variables are required. Scripts accept `FACTORY_ID` and `RPC_URL`. Set `DEPLOYMENT_FILE` for both deploy and seed to keep a separate deployment record. The web app accepts `VITE_FACTORY` and `VITE_RPC_URL`.

## On testnet

| What | Where |
|---|---|
| Factory | [`CDZ2AWKU…LHPDKFWA`](https://stellar.expert/explorer/testnet/contract/CDZ2AWKUDTM7FJPGNI3MDSTRU5ZFU5RZXDZDGMOV5IGCKKPTLHPDKFWA) |
| Departure A, completed | [`CBIAKNUC…V3Y7VXKL`](https://stellar.expert/explorer/testnet/contract/CBIAKNUCPVS4QCDGV4GFSK6XQQ5ET5BGJZCGJW5NCP7NKMQAV3Y7VXKL) |
| Airline paid after the objection window | [`b75211bb…77abb194`](https://stellar.expert/explorer/testnet/tx/b75211bb75b0a62b9b6b928410ed691ee160fde4dd6b1838b9c3140977abb194) |
| Vote that completed departure A and paid only the fee | [`0318d947…33ae32b0`](https://stellar.expert/explorer/testnet/tx/0318d9473a6c16207b5734a2130ef8b534d7adfff6698290b2ff192a33ae32b0) |
| Unspent budget back to a group A pilgrim | [`16df28d0…3628fb77`](https://stellar.expert/explorer/testnet/tx/16df28d06de8c844910a800dbb748601e03a2455361baecf84afd5c53628fb77) |
| Departure B, stopped and refunded | [`CABN4RZF…W4GPIP2W`](https://stellar.expert/explorer/testnet/contract/CABN4RZFS2GZRBMABXEF72IUG5T5QCD6KLGNVT2AVIEYTBM7W4GPIP2W) |
| Objection that stopped group B's spending | [`7bf9d0f3…367308f8`](https://stellar.expert/explorer/testnet/tx/7bf9d0f3089d89b50ea11ee312752d829399dd514a8233db2eb39241367308f8) |
| Refund to a group B pilgrim | [`0be1dae7…5eab1f7b`](https://stellar.expert/explorer/testnet/tx/0be1dae7fbffc246169aaf7e3e26e89e918978d6a3f30e87200787b45eab1f7b) |

## What it does not do

- **It is not a legal escrow account.** Regulation 38/2021 requires an account at an Islamic bank. Real use in Indonesia would need a licensed bank or payment partner, and rupiah deposits are not part of this prototype.
- **Money paid to a vendor cannot be recovered.** Refunds cover only what is still in the vault.
- **Names are unverified.** Anyone can use an operator's name or name an accomplice as a vendor. Only join if you know more than half the group, and check the vendors before paying.
- **Half the seats can prevent a stop.** Each seat has one standing objection for the whole group. If the operator buys at least half the seats, the others cannot stop payments to an accomplice vendor within the caps after the waiting period. The buyer can recover its own seat money through the vendor and its share of the remaining pool.
- **A bought majority cannot take the unspent budget.** It can stop the trip or falsely confirm departure to release the agreed fee. Splitting or replacing bills never resets objections.
- **The operator chooses the token.** Clawbacks and transfer fees can leave the vault short. The app marks every token except native XLM as unverified.
- **The operator sets departure day.** It can fall before joining closes. The app marks this as practice only.
- **Seats can be blocked.** Someone can pay for the remaining seats and withdraw just as joining closes if the operator has not locked them.
- **The fee depends on honest votes.** Even after travelling, pilgrims can get more back by stopping spending or withholding enough votes to miss the deadline. A majority confirming departure cancels every unpaid bill. Operators should pay every bill before departure day and must trust the group to confirm the trip.
- **Lost keys cannot be recovered.** A pilgrim who loses the only key loses access to their share, even if someone else submits the claim.
- **A vault cannot be fixed.** With no admin and no upgrades, a bug in a live vault would stay there.
- **Two groups created in the same few seconds compete for one number.** The factory numbers its vaults, so the later transaction fails without moving money. After a confirmed ledger failure the app and scripts prepare a fresh transaction, up to four attempts in total. A wallet asks for a new signature each time. If the outcome is unknown, check the original hash before trying again.
- **Evidence is only a file hash.** The app does not store or check the invoice.
- **Practice accounts are for testing only.** Their key stays in local storage after sign-out. Anyone using that browser can reopen the account. Choosing **Delete this account** removes its key and access to its test money.
- **Browser wallets are only partly tested.** Signing in and paying for a seat have been done with a Varial wallet on testnet. The other steps have been run with practice accounts only.

## Security review

An internal, AI-assisted review found and fixed ways to divert unspent money, confirm departure early and bypass objections by splitting or replacing bills. The attack cases are kept as tests in [attacks.rs](contracts/vault/src/attacks.rs). This work does not constitute an independent audit.

## Code

| Path | Contents |
|---|---|
| `contracts/vault` | Rules for one departure, with tests |
| `contracts/factory` | Creates and lists vaults |
| `scripts` | Testnet deployment, demo and sample data |
| `.github/workflows` | Tests, lint, builds and the live contract check on every push |
| `web` | Public vault pages and wallet actions |
| [`docs/SPEC.md`](docs/SPEC.md) | Design notes: states, every function, accounting and invariants |

Contract tests cover each rule and its limits, required signatures, rounding, separation between vaults, and a seeded random sequence that checks balances after every step.

## Related work

- [Pacta](https://stellarlight.xyz/hackathons/stellar-pro-hackathon-istanbul-2026): escrow for medical travel on Stellar.
- [apac-stellar-lomba](https://github.com/agaggigit/apac-stellar-lomba): a milestone escrow concept for Indonesian services, including umrah.
- [Bayyinah](https://github.com/fahrizapcode/bayyinah-app): checks umrah bookings without holding money.

Kloter differs in keeping a separate vault for each departure, letting the group stop spending, and paying refunds without the operator.

## License

[MIT](LICENSE) for this repository's code. Photos in `web/public/photos` come from Unsplash under the [Unsplash License](https://unsplash.com/license). Inter Tight and Fragment Mono use the SIL Open Font License. Helvetica Neue is used only when installed on the system. Animation uses [GSAP](https://gsap.com/standard-license) under its own free licence, with [Lenis](https://github.com/darkroomengineering/lenis) (MIT) for smooth scrolling.
