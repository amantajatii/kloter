import { useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { encode, factory, token } from "./chain";
import { categories, money, now, parse, sum, validate } from "./domain";
import { Address, useRead, type Session } from "./shared";
const blank = { vendor: "", cap: "", category: 0 };
const date = (s: string) => BigInt(Math.floor(Date.parse(s) / 1000) || 0);
export function New({ wallet, busy, run }: Session) {
  const [fields, set] = useState<Record<string, string>>({});
  const [rows, change] = useState([blank]);
  const [unit, setUnit] = useState("86400");
  const [checked, check] = useState(false);
  const id = fields.Token ?? "";
  const { value: asset, state } = useRead(
    () => (StrKey.isValidContract(id) ? token(id) : Promise.resolve(null)),
    id,
  );
  const d = asset?.d ?? 0;
  const numeric = (s: string) => parse(s ?? "", d) ?? -1n;
  const config = {
    name: fields.Name ?? "",
    operator: wallet,
    token: id,
    price: numeric(fields.Price),
    operator_fee: numeric(fields.Fee),
    min_seats: Number(fields.Minimum),
    max_seats: Number(fields.Maximum),
    join_deadline: date(fields.Join),
    settle_deadline: date(fields.Settle),
    objection_period:
      BigInt(/^\d{1,9}$/.test(fields.Period) ? fields.Period : 0) *
      BigInt(unit),
    budget: rows.map((r) => ({
      category: r.category,
      vendor: r.vendor,
      cap_per_seat: numeric(r.cap),
    })),
  };
  const errors = validate(config, now());
  const field = (key: string, label: string, type = "text") => (
    <label>
      {label}
      <input
        type={type}
        value={fields[key] ?? ""}
        onChange={(e) => set({ ...fields, [key]: e.target.value })}
      />
    </label>
  );
  const total = sum(config.budget) + config.operator_fee;
  return (
    <>
      <h1>New departure</h1>
      <p>
        Each group gets its own vault. These terms and vendor addresses cannot
        be changed after creation.
      </p>
      {wallet ? (
        <p>
          Operator · <Address id={wallet} />
        </p>
      ) : (
        <p>Connect your operator wallet to create the group.</p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          check(true);
          if (wallet && asset && !validate(config, now()).length)
            run(factory, "create_departure", encode(config));
        }}
      >
        <fieldset disabled={busy}>
          {field("Name", "Group name")}
          {field("Token", "Token contract address")}
          {state}
          {asset && (
            <p>
              <bdi>{asset.symbol}</bdi> · {d} decimal places
            </p>
          )}
          <div className="fields">
            {field("Price", "Price per seat")}
            {field("Fee", "Operator fee per seat")}
            {field("Minimum", "Minimum seats", "number")}
            {field("Maximum", "Maximum seats", "number")}
          </div>
          <h2>Deadlines in local time</h2>
          <div className="fields">
            {field("Join", "Join by", "datetime-local")}
            {field("Period", "Time to object")}
            <label>
              Unit
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="86400">Days</option>
                <option value="3600">Hours</option>
                <option value="60">Minutes</option>
              </select>
            </label>
            {field("Settle", "Confirm departure by", "datetime-local")}
          </div>
          <h2>Budget per seat</h2>
          {rows.map((r, i) => {
            function update(p: Partial<typeof blank>) {
              change(rows.map((x, j) => (i === j ? { ...x, ...p } : x)));
            }
            return (
              <div className="fields" key={i}>
                <label>
                  Category
                  <select
                    value={r.category}
                    onChange={(e) =>
                      update({ category: Number(e.target.value) })
                    }
                  >
                    {categories.map((name, k) => (
                      <option value={k} key={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Vendor address
                  <input
                    value={r.vendor}
                    onChange={(e) => update({ vendor: e.target.value })}
                  />
                </label>
                <label>
                  Cap
                  <input
                    value={r.cap}
                    onChange={(e) => update({ cap: e.target.value })}
                  />
                </label>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => change(rows.filter((x) => x !== r))}
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })}
          {rows.length < 7 && (
            <button
              type="button"
              onClick={() =>
                change([
                  ...rows,
                  {
                    ...blank,
                    category: categories.findIndex(
                      (_, i) => !rows.some((r) => r.category === i),
                    ),
                  },
                ])
              }
            >
              Add category
            </button>
          )}
          <p aria-live="polite">
            Caps plus fee ·{" "}
            {asset &&
            config.operator_fee >= 0n &&
            config.budget.every((b) => b.cap_per_seat >= 0n)
              ? money(total, d)
              : "—"}{" "}
            / {asset && config.price > 0n ? money(config.price, d) : "—"}
          </p>
          {checked && errors.length > 0 && (
            <div role="alert">
              <p>Fix these before creating the group:</p>
              <ul>
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          <button disabled={!wallet}>
            {wallet ? "Create departure" : "Connect a wallet to create"}
          </button>
        </fieldset>
      </form>
    </>
  );
}
