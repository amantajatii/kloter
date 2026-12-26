#![no_std]
mod error;
mod events;
mod logic;
mod payments;
mod storage;
#[cfg(test)]
mod test;
mod types;
use error::ensure;
pub use error::Error;
use events::*;
use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, BytesN, Env, Vec};
use storage::*;
pub use types::*;
use Error::*;

#[contract]
pub struct Vault;

fn send(e: &Env, c: &Config, to: &Address, amount: i128) {
    if amount > 0 {
        token::Client::new(e, &c.token).transfer(&e.current_contract_address(), to, &amount);
    }
}
fn refunding(e: &Env, s: &mut Summary) {
    s.finish(Status::Refunding);
    let i = e.storage().instance();
    i.set(&symbol_short!("claims"), &s.seats);
    if s.seats > 0 {
        i.set(&symbol_short!("share"), &(s.pool / i128::from(s.seats)));
    }
    Refunding { pool: s.pool }.publish(e);
}
fn open(e: &Env, s: &Summary, c: &Config) -> Result<(), Error> {
    s.require(Status::Open)?;
    ensure(e.ledger().timestamp() < c.join_deadline, JoinExpired)
}

#[contractimpl]
impl Vault {
    pub fn __constructor(e: Env, config: Config) -> Result<(), Error> {
        let s = logic::initial(&e, &config)?;
        e.storage()
            .instance()
            .set(&symbol_short!("config"), &config);
        save(&e, &s);
        Created {
            operator: config.operator,
        }
        .publish(&e);
        Ok(())
    }
    pub fn deposit(e: Env, pilgrim: Address, amount: i128) -> Result<(), Error> {
        pilgrim.require_auth();
        let c = config(&e)?;
        let mut s = state(&e)?;
        open(&e, &s, &c)?;
        ensure(amount > 0, InvalidAmount)?;
        let mut p = person(&e, &pilgrim, &s, &c);
        p.deposited = p.deposited.checked_add(amount).ok_or(Overflow)?;
        ensure(p.deposited <= c.price, Overpayment)?;
        if p.deposited == c.price {
            ensure(s.fully_paid < c.max_seats, Full)?;
            s.fully_paid = s.fully_paid.checked_add(1).ok_or(Overflow)?;
        }
        s.total_deposited = s.total_deposited.checked_add(amount).ok_or(Overflow)?;
        s.unseated = s.total_deposited;
        write(&e, Key::Person(pilgrim.clone()), &p);
        save(&e, &s);
        token::Client::new(&e, &c.token).transfer(&pilgrim, e.current_contract_address(), &amount);
        Deposited { pilgrim, amount }.publish(&e);
        Ok(())
    }
    pub fn withdraw(e: Env, pilgrim: Address) -> Result<i128, Error> {
        pilgrim.require_auth();
        let c = config(&e)?;
        let mut s = state(&e)?;
        let p = person(&e, &pilgrim, &s, &c);
        ensure(!p.seated, SeatLocked)?;
        let amount = p.deposited;
        ensure(amount > 0, NoDeposit)?;
        if amount == c.price {
            s.fully_paid = s.fully_paid.checked_sub(1).ok_or(Overflow)?;
        }
        s.unseated = s.unseated.checked_sub(amount).ok_or(Overflow)?;
        s.total_deposited = s.total_deposited.checked_sub(amount).ok_or(Overflow)?;
        e.storage()
            .persistent()
            .remove(&Key::Person(pilgrim.clone()));
        save(&e, &s);
        send(&e, &c, &pilgrim, amount);
        Withdrawn { pilgrim, amount }.publish(&e);
        Ok(amount)
    }
    pub fn confirm(e: Env) -> Result<(), Error> {
        let c = config(&e)?;
        c.operator.require_auth();
        let mut s = state(&e)?;
        open(&e, &s, &c)?;
        ensure(s.fully_paid >= c.min_seats, TooFewSeats)?;
        s.seats = s.fully_paid;
        s.status = Status::Confirmed;
        s.pool = c.price.checked_mul(s.seats.into()).ok_or(Overflow)?;
        s.unseated = s.total_deposited.checked_sub(s.pool).ok_or(Overflow)?;
        for (i, b) in c.budget.iter().enumerate() {
            let mut l = s.lines.get(i as u32).ok_or(MissingState)?;
            l.cap_total = b.cap_per_seat.checked_mul(s.seats.into()).ok_or(Overflow)?;
            s.lines.set(i as u32, l);
        }
        save(&e, &s);
        Confirmed { seats: s.seats }.publish(&e);
        Ok(())
    }
    pub fn attest_departure(e: Env, pilgrim: Address) -> Result<(), Error> {
        pilgrim.require_auth();
        let c = config(&e)?;
        let mut s = state(&e)?;
        s.require(Status::Confirmed)?;
        ensure(
            e.ledger().timestamp() < c.settle_deadline,
            SettlementExpired,
        )?;
        let mut p = person(&e, &pilgrim, &s, &c);
        ensure(p.seated, NoSeat)?;
        ensure(!p.attested, AlreadyAttested)?;
        p.attested = true;
        write(&e, Key::Person(pilgrim.clone()), &p);
        s.attestations = s.attestations.checked_add(1).ok_or(Overflow)?;
        Attested {
            pilgrim,
            attestations: s.attestations,
        }
        .publish(&e);
        let amount = s.pool;
        if s.attestations > s.seats / 2 {
            s.finish(Status::Completed);
            s.pay(amount)?;
        }
        save(&e, &s);
        if s.status == Status::Completed {
            send(&e, &c, &c.operator, amount);
            Completed {
                operator: c.operator,
                amount,
            }
            .publish(&e);
        }
        Ok(())
    }
    pub fn trigger_refund(e: Env) -> Result<(), Error> {
        let mut s = state(&e)?;
        let c = config(&e)?;
        let now = e.ledger().timestamp();
        ensure(
            match s.status {
                Status::Open => now >= c.join_deadline,
                Status::Confirmed => now >= c.settle_deadline,
                _ => false,
            },
            RefundUnavailable,
        )?;
        refunding(&e, &mut s);
        save(&e, &s);
        Ok(())
    }
    pub fn claim_refund(e: Env, pilgrim: Address) -> Result<i128, Error> {
        let mut s = state(&e)?;
        s.require(Status::Refunding)?;
        let c = config(&e)?;
        let mut p = person(&e, &pilgrim, &s, &c);
        ensure(p.seated, NoSeat)?;
        ensure(!p.refunded, AlreadyRefunded)?;
        let i = e.storage().instance();
        let claims: u32 = i.get(&symbol_short!("claims")).ok_or(MissingState)?;
        let amount = if claims == 1 {
            s.pool
        } else {
            i.get(&symbol_short!("share")).ok_or(MissingState)?
        };
        i.set(
            &symbol_short!("claims"),
            &claims.checked_sub(1).ok_or(Overflow)?,
        );
        p.refunded = true;
        write(&e, Key::Person(pilgrim.clone()), &p);
        s.pay(amount)?;
        save(&e, &s);
        send(&e, &c, &pilgrim, amount);
        Refunded { pilgrim, amount }.publish(&e);
        Ok(amount)
    }
    pub fn config(e: Env) -> Result<Config, Error> {
        config(&e)
    }
    pub fn summary(e: Env) -> Result<Summary, Error> {
        state(&e)
    }
    pub fn pilgrim(e: Env, address: Address) -> Result<PilgrimInfo, Error> {
        Ok(person(&e, &address, &state(&e)?, &config(&e)?))
    }
}
