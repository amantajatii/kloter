use super::*;
use soroban_sdk::{contracttype, symbol_short, IntoVal, Val};
#[contracttype]
pub enum Key {
    Person(Address),
    Payment(u32),
}

/// Entries live for months, so a pilgrim can come back long after the trip.
pub fn write<T: IntoVal<Env, Val>>(e: &Env, k: Key, v: &T) {
    let p = e.storage().persistent();
    p.set(&k, v);
    let ttl = e.storage().max_ttl();
    p.extend_ttl(&k, ttl / 2, ttl);
}

pub fn save(e: &Env, s: &Summary) {
    e.storage().instance().set(&symbol_short!("summary"), s);
    kloter_types::keep_alive(e);
}

pub fn state(e: &Env) -> Result<Summary, Error> {
    e.storage()
        .instance()
        .get(&symbol_short!("summary"))
        .ok_or(Error::MissingState)
}

pub fn config(e: &Env) -> Result<Config, Error> {
    e.storage()
        .instance()
        .get(&symbol_short!("config"))
        .ok_or(Error::MissingState)
}

pub fn person(e: &Env, a: &Address, s: &Summary, c: &Config) -> PilgrimInfo {
    let mut p: PilgrimInfo = e
        .storage()
        .persistent()
        .get(&Key::Person(a.clone()))
        .unwrap_or_default();
    p.seated = s.seats > 0 && p.deposited == c.price;
    p
}

/// Ending all spending cancels what was pending without rewriting each payment.
pub fn payment(e: &Env, id: u32, s: &Summary) -> Result<Payment, Error> {
    let mut p: Payment = e
        .storage()
        .persistent()
        .get(&Key::Payment(id))
        .ok_or(Error::UnknownPayment)?;
    if s.status != Status::Confirmed && p.status == PaymentStatus::Pending {
        p.status = PaymentStatus::Cancelled;
    }
    Ok(p)
}

pub fn pending(e: &Env, id: u32, s: &Summary) -> Result<Payment, Error> {
    s.require(Status::Confirmed)?;
    let p = payment(e, id, s)?;
    ensure(p.status == PaymentStatus::Pending, Error::NotPending)?;
    Ok(p)
}
