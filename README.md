# Kloter

**One vault for each Umrah group.** Kloter holds a pilgrim group's money on Stellar. It can only be spent on vendors named before anyone paid, within a cap for each cost category, after the pilgrims have had time to object. If the trip does not happen, pilgrims take back what is left without asking the travel operator.

*Kloter* is the Indonesian word for a departure group of pilgrims. Built for Stellar Hacks: Full Orbit, December 2026.

> Testnet prototype. Not audited. Test tokens have no value.

## The problem

Pilgrims in Indonesia pay a travel operator months before they fly. When an operator fails, that money is often gone. In July 2026 the national police task force for hajj and umrah reported [3,550 people who never departed and losses of Rp116.7 billion](https://rmol.id/read/2026/07/07/713614/kerugian-tembus-rp116-7-miliar-satgas-haji-polri-jerat-32-tersangka-dari-64-laporan). The report does not separate hajj from umrah cases.

[Government Regulation 38/2021](https://peraturan.go.id/id/pp-no-38-tahun-2021) already requires operators to keep pilgrims' money in a separate bank account. It does not say when money may leave that account, does not separate one departure from another, and gives pilgrims no way to take money back themselves. In December 2026 the government said it is [drafting a new escrow requirement](https://www.antaranews.com/berita/5889735/cegah-penipuan-kemenhaj-wajibkan-ppiu-miliki-rekening-penampungan).

Kloter is a working model of those three missing rules.

**Who it is for:** licensed operators who want to prove that deposits are safe, and pilgrims who want to check for themselves.

## How it works

1. **Open.** The operator creates a vault for one departure. Price, vendors, caps and deadlines can never change afterwards.
2. **Pay.** Pilgrims deposit, in installments if they like. Until the group is confirmed they can withdraw everything.
3. **Confirm.** Once enough pilgrims have paid in full, the operator locks the seats.
4. **Spend.** Each vendor payment waits in an objection window. If more than half the seats object, spending stops and refunds begin.
5. **Settle.** When more than half the seats confirm that they departed, the remaining money goes to the operator. If the deadline passes first, it is shared back equally.

Each departure is its own contract with its own balance, so money for one group cannot pay for another. The vault has no admin and no upgrade function.

## How to run

You need Node.js 22.18 or later. No wallet, Rust or real money is needed.

```bash
npm install
npm run demo
```

The demo creates new testnet accounts, opens two departures on the live factory, and prints an explorer link for each main step. It shows:

- the operator trying to pay double fares from group A's vault, and the contract refusing with `CapExceeded`
- group B objecting to a hotel bill and taking back every deposit
- group A's airline being paid, then the operator, after a majority confirms departure

It stops with an error if any of these outcomes differ. Demo deadlines are seconds and minutes instead of weeks.

To open the web app:

```bash
npm run web
```

Anyone can read vault pages without a wallet. Actions need the Varial (formerly Freighter) extension set to Testnet.

### Contracts

Rust with the `wasm32v1-none` target and Stellar CLI 30 are needed only to change the contracts.

```bash
make test             # build and run the contract tests
make lint             # rustfmt and clippy
npm run test:web      # web unit tests
npm run typecheck     # scripts and web
npm run deploy:testnet  # deploy your own factory
```

No environment variables are required. Optional overrides: `FACTORY_ID` and `RPC_URL` for scripts, `VITE_FACTORY` and `VITE_RPC_URL` for the web app.

## On testnet

| What | Where |
|---|---|
| Factory | [`CCM3CIS5…FR3M3Q5X`](https://stellar.expert/explorer/testnet/contract/CCM3CIS5K5YZXZQJ7QZQLCSJFIYL7LHUTZYSFNSEYXONNN7MFR3M3Q5X) |
| Departure A, completed | [`CCBZFBFF…4FFEX7TCL`](https://stellar.expert/explorer/testnet/contract/CCBZFBFFDBM4HT7YOM76UEEWY4TMVQJ3534IIX63YH3OQCD4FFEX7TCL) |
| Departure B, refunded | [`CAAMR3FB…OAIKWWH6Q`](https://stellar.expert/explorer/testnet/contract/CAAMR3FB47VFPMABV3FBY4SBC7QBQ32MR7FJ6BZT3BVIJY7OAIKWWH6Q) |
| Objection that stopped group B's spending | [`73b4eada…`](https://stellar.expert/explorer/testnet/tx/73b4eada25f31accbcf44fd51cd621b77b721061670bf810fbbc3b79ff23f9a3) |
| A refund to a group B pilgrim | [`897cdcb0…`](https://stellar.expert/explorer/testnet/tx/897cdcb07b0ca5e23753db57c5650868b7fd778ea9b3efbfad4125eadcf6339b) |
| Airline paid after the objection window | [`6b0cee90…`](https://stellar.expert/explorer/testnet/tx/6b0cee9021c6af9dbcea1fbae754b02a1d7f590a6cd0c9a685f4f6283bf22eeb) |

## What it does not do

- **It is not a legal escrow account.** Regulation 38/2021 requires an account at an Islamic bank. Real use in Indonesia would need a licensed bank or payment partner, and rupiah deposits are not part of this prototype.
- **Money paid to a vendor cannot be recovered.** Refunds cover only what is still in the vault.
- **It cannot tell whether a vendor is genuine.** An operator could name an accomplice. Pilgrims can check the vendors before paying and object before each payment.
- **Votes can be bought.** An operator could buy seats in its own group. Each one costs a full seat price, but a majority would control the outcome.
- **Departure is decided by votes, not proof.** Pilgrims should confirm only after they have left, because confirming also releases unspent budget to the operator. If most pilgrims never vote, an honest operator loses its fee.
- **A vault cannot be fixed.** With no admin and no upgrades, a bug in a live vault would stay there.
- **Evidence is only a file hash.** The app does not store or check the invoice.
- **Wallet actions in the web app are lightly tested.** The demo covers the contract from end to end with generated keys.

## Code

| Path | Contents |
|---|---|
| `contracts/vault` | Rules for one departure, with tests |
| `contracts/factory` | Creates and lists vaults |
| `scripts` | Testnet deployment, demo and sample data |
| `web` | Public vault pages and wallet actions |
| `docs/SPEC.md` | Design notes, in Indonesian |

Contract tests cover each rule and its limits, required signatures, rounding, separation between vaults, and a seeded random sequence that checks balances after every step.

## Related work

- [Pacta](https://stellarlight.xyz/hackathons/stellar-pro-hackathon-istanbul-2026): escrow for medical travel on Stellar.
- [apac-stellar-lomba](https://github.com/agaggigit/apac-stellar-lomba): a milestone escrow concept for Indonesian services, including umrah.
- [Bayyinah](https://github.com/fahrizapcode/bayyinah-app): checks umrah bookings without holding money.

Kloter differs in keeping a separate vault for each departure, letting the group stop spending, and paying refunds without the operator.

## License

[MIT](LICENSE)
