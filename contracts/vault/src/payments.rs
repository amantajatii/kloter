use super::*;
use crate::{VaultArgs, VaultClient};

#[contractimpl]
impl Vault {
    /// Reserves part of a cap. Money moves only after the objection period.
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
            status: PaymentStatus::Pending,
        };
        s.lines.set(i, l);
        write(&e, Key::Payment(id), &payment);
        save(&e, &s);
        Proposed { id, payment }.publish(&e);
        Ok(id)
    }

    pub fn cancel_payment(e: Env, payment_id: u32) -> Result<(), Error> {
        config(&e)?.operator.require_auth();
        let mut s = state(&e)?;
        let mut p = pending(&e, payment_id, &s)?;
        let (i, mut l) = s.line(p.category)?;
        l.pending = l.pending.checked_sub(p.amount).ok_or(Overflow)?;
        s.lines.set(i, l);
        p.status = PaymentStatus::Cancelled;
        write(&e, Key::Payment(payment_id), &p);
        save(&e, &s);
        Cancelled { id: payment_id }.publish(&e);
        Ok(())
    }

    /// Open to anyone, because amount and vendor are already fixed.
    pub fn execute_payment(e: Env, payment_id: u32) -> Result<(), Error> {
        let c = config(&e)?;
        let mut s = state(&e)?;
        let mut p = pending(&e, payment_id, &s)?;
        let now = e.ledger().timestamp();
        ensure(now >= p.execute_after, TooEarly)?;
        ensure(now < c.settle_deadline, SettlementExpired)?;
        let (i, mut l) = s.line(p.category)?;
        l.pending = l.pending.checked_sub(p.amount).ok_or(Overflow)?;
        l.paid = l.paid.checked_add(p.amount).ok_or(Overflow)?;
        s.lines.set(i, l);
        s.take(p.amount)?;
        p.status = PaymentStatus::Executed;
        write(&e, Key::Payment(payment_id), &p);
        save(&e, &s);
        send(&e, &c, &p.vendor, p.amount);
        Executed {
            id: payment_id,
            vendor: p.vendor,
            amount: p.amount,
        }
        .publish(&e);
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
