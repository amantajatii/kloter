use super::*;
use crate::{VaultArgs, VaultClient};

/// The confirmed group's state and one of its seats.
fn seat(e: &Env, pilgrim: &Address) -> Result<(Config, Summary, PilgrimInfo), Error> {
    pilgrim.require_auth();
    let c = config(e)?;
    let s = state(e)?;
    s.require(Status::Confirmed)?;
    let p = person(e, pilgrim, &s, &c);
    ensure(p.seated, NoSeat)?;
    Ok((c, s, p))
}

#[contractimpl]
impl Vault {
    /// One standing objection per seat, against all further spending. It counts
    /// across payments, so splitting or repeating a bill cannot dodge it.
    pub fn object(e: Env, pilgrim: Address) -> Result<(), Error> {
        let (_, mut s, mut p) = seat(&e, &pilgrim)?;
        ensure(!p.objects, AlreadyObjected)?;
        p.objects = true;
        s.objections = s.objections.checked_add(1).ok_or(Overflow)?;
        write(&e, Key::Person(pilgrim.clone()), &p);
        Objected {
            pilgrim,
            objections: s.objections,
        }
        .publish(&e);
        if s.is_majority(s.objections) {
            refunding(&e, &mut s);
        }
        save(&e, &s);
        Ok(())
    }

    /// For a problem the operator has solved, for example by cancelling a bill.
    pub fn withdraw_objection(e: Env, pilgrim: Address) -> Result<(), Error> {
        let (_, mut s, mut p) = seat(&e, &pilgrim)?;
        ensure(p.objects, NotObjecting)?;
        p.objects = false;
        s.objections = s.objections.checked_sub(1).ok_or(Overflow)?;
        write(&e, Key::Person(pilgrim.clone()), &p);
        save(&e, &s);
        ObjectionWithdrawn {
            pilgrim,
            objections: s.objections,
        }
        .publish(&e);
        Ok(())
    }

    /// A majority releases the agreed fee and returns unspent budget to the seats.
    pub fn attest_departure(e: Env, pilgrim: Address) -> Result<(), Error> {
        let (c, mut s, mut p) = seat(&e, &pilgrim)?;
        let now = e.ledger().timestamp();
        ensure(now >= c.departs_at, TooEarlyToAttest)?;
        ensure(now < c.settle_deadline, SettlementExpired)?;
        ensure(!p.attested, AlreadyAttested)?;
        p.attested = true;
        s.attestations = s.attestations.checked_add(1).ok_or(Overflow)?;
        write(&e, Key::Person(pilgrim.clone()), &p);
        Attested {
            pilgrim,
            attestations: s.attestations,
        }
        .publish(&e);
        if !s.is_majority(s.attestations) {
            save(&e, &s);
            return Ok(());
        }
        // The caps never cover the fee, so the pool always still holds it.
        let fee = c.operator_fee.checked_mul(s.seats.into()).ok_or(Overflow)?;
        s.take(fee)?;
        s.operator_paid = fee;
        s.finish(Status::Completed);
        save(&e, &s);
        send(&e, &c, &c.operator, fee);
        Completed {
            operator: c.operator,
            fee,
            unspent: s.pool,
        }
        .publish(&e);
        Ok(())
    }
}
