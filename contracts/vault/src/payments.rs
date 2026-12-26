use super::*;
use crate::{VaultArgs, VaultClient};
#[contractimpl]
impl Vault {
    pub fn propose_payment(
        e: Env,
        category: Category,
        amount: i128,
        evidence_hash: BytesN<32>,
    ) -> Result<u32, Error> {
        let c = config(&e)?;
        c.operator.require_auth();
        let mut s = state(&e)?;
        s.require(Status::Confirmed)?;
        ensure(amount > 0, InvalidAmount)?;
        let (i, mut l) = s.line(category)?;
        l.pending = l.pending.checked_add(amount).ok_or(Overflow)?;
        ensure(
            l.pending.checked_add(l.paid).ok_or(Overflow)? <= l.cap_total,
            CapExceeded,
        )?;
        let execute_after = e
            .ledger()
            .timestamp()
            .checked_add(c.objection_period)
            .ok_or(Overflow)?;
        ensure(execute_after < c.settle_deadline, TooLateToPropose)?;
        let id = s.payment_count;
        s.payment_count = id.checked_add(1).ok_or(Overflow)?;
        let payment = Payment {
            id,
            category,
            vendor: l.vendor.clone(),
            amount,
            evidence_hash,
            execute_after,
            objections: 0,
            status: PaymentStatus::Pending,
        };
        s.lines.set(i, l);
        write(&e, Key::Payment(id), &payment);
        save(&e, &s);
        Proposed { payment }.publish(&e);
        Ok(id)
    }
    pub fn cancel_payment(e: Env, payment_id: u32) -> Result<(), Error> {
        config(&e)?.operator.require_auth();
        resolve(&e, payment_id, false)
    }
    pub fn execute_payment(e: Env, payment_id: u32) -> Result<(), Error> {
        resolve(&e, payment_id, true)
    }
    pub fn object(e: Env, pilgrim: Address, payment_id: u32) -> Result<(), Error> {
        pilgrim.require_auth();
        let mut s = state(&e)?;
        let mut p = pending(&e, payment_id, &s)?;
        ensure(person(&e, &pilgrim, &s, &config(&e)?).seated, NoSeat)?;
        ensure(e.ledger().timestamp() < p.execute_after, ObjectionClosed)?;
        let k = Key::Vote(payment_id, pilgrim.clone());
        ensure(!e.storage().persistent().has(&k), AlreadyObjected)?;
        write(&e, k, &true);
        p.objections = p.objections.checked_add(1).ok_or(Overflow)?;
        write(&e, Key::Payment(payment_id), &p);
        Objected {
            pilgrim,
            id: payment_id,
            objections: p.objections,
        }
        .publish(&e);
        if p.objections > s.seats / 2 {
            refunding(&e, &mut s);
        }
        save(&e, &s);
        Ok(())
    }
    pub fn payment(e: Env, id: u32) -> Result<Payment, Error> {
        payment(&e, id, &state(&e)?)
    }
    pub fn payments(e: Env, start: u32, limit: u32) -> Result<Vec<Payment>, Error> {
        let mut out = Vec::new(&e);
        let s = state(&e)?;
        for id in start..start.saturating_add(limit).min(s.payment_count) {
            out.push_back(payment(&e, id, &s)?);
        }
        Ok(out)
    }
}
fn resolve(e: &Env, id: u32, execute: bool) -> Result<(), Error> {
    let mut s = state(e)?;
    let mut p = pending(e, id, &s)?;
    let (i, mut l) = s.line(p.category)?;
    l.pending = l.pending.checked_sub(p.amount).ok_or(Overflow)?;
    let c = config(e)?;
    if execute {
        let now = e.ledger().timestamp();
        ensure(now >= p.execute_after, TooEarly)?;
        ensure(now < c.settle_deadline, SettlementExpired)?;
        l.paid = l.paid.checked_add(p.amount).ok_or(Overflow)?;
        s.pay(p.amount)?;
        p.status = PaymentStatus::Executed;
    } else {
        p.status = PaymentStatus::Cancelled;
    }
    s.lines.set(i, l);
    write(e, Key::Payment(id), &p);
    save(e, &s);
    if execute {
        send(e, &c, &p.vendor, p.amount);
        Executed {
            id,
            vendor: p.vendor,
            amount: p.amount,
        }
        .publish(e);
    } else {
        Cancelled { id }.publish(e);
    }
    Ok(())
}
