//! Ways a dishonest operator or pilgrim could try to beat the rules.
use super::{test::Trip, *};
use soroban_sdk::{
    testutils::{storage::*, Address as _, Events, IssuerFlags, Ledger},
    token, xdr, Event,
};

/// Fills the group with bought seats and claims departure in one call.
#[contract]
struct Sweep;
#[contractimpl]
impl Sweep {
    pub fn run(e: Env, vault: Address, bought: Vec<Address>) {
        let v = VaultClient::new(&e, &vault);
        for a in bought.iter() {
            v.deposit(&a, &100);
        }
        v.confirm();
        for a in bought.iter() {
            v.attest_departure(&a);
        }
    }
}

#[test]
fn bought_majority_only_earns_the_agreed_fee() {
    let t = Trip::new();
    let (honest, bought) = t.people[..5].split_at(2);
    for a in honest {
        t.v.deposit(a, &100);
    }
    t.e.mock_all_auths_allowing_non_root_auth();
    let sweep = SweepClient::new(&t.e, &t.e.register(Sweep, ()));
    let list = Vec::from_iter(&t.e, bought.iter().cloned());
    sweep.run(&t.v.address, &list);
    assert_eq!(t.v.summary().status, Status::Completed);
    assert_eq!(t.balance(&t.c.operator), 50);
    for a in &t.people[..5] {
        assert_eq!(t.v.claim_refund(a), 90);
        t.check();
    }
}

#[test]
fn departure_cannot_be_claimed_early() {
    let t = Trip::new();
    let mut c = t.c.clone();
    c.departs_at = 150;
    let v = VaultClient::new(&t.e, &t.e.register(Vault, (c,)));
    for a in &t.people[..2] {
        v.deposit(a, &100);
    }
    v.confirm();
    t.time(149);
    assert_eq!(
        v.try_attest_departure(&t.people[0]),
        Err(Ok(TooEarlyToAttest))
    );
    t.time(150);
    v.attest_departure(&t.people[0]);
}

#[test]
fn splitting_a_bill_does_not_split_the_objections() {
    let t = Trip::new();
    t.seat(5);
    let x = t.propose(225);
    t.v.object(&t.people[0]);
    t.v.object(&t.people[1]);
    let y = t.propose(225);
    t.v.object(&t.people[2]);
    assert_eq!(t.v.summary().status, Status::Refunding);
    t.time(30);
    for id in [x, y] {
        assert_eq!(t.v.try_execute_payment(&id), Err(Ok(NotConfirmed)));
    }
    assert_eq!(t.balance(&t.vendor), 0);
}

#[test]
fn proposing_again_does_not_reset_objections() {
    let t = Trip::new();
    t.seat(5);
    let id = t.propose(450);
    t.v.object(&t.people[0]);
    t.v.object(&t.people[1]);
    t.v.cancel_payment(&id);
    t.propose(450);
    t.v.object(&t.people[2]);
    assert_eq!(t.v.summary().status, Status::Refunding);
}

#[test]
fn spending_can_be_stopped_after_a_window_closed() {
    let t = Trip::new();
    t.seat(5);
    let id = t.propose(400);
    t.time(150);
    for a in &t.people[..3] {
        t.v.object(a);
    }
    assert_eq!(t.v.try_execute_payment(&id), Err(Ok(NotConfirmed)));
    assert_eq!(t.v.claim_refund(&t.people[4]), 100);
}

#[test]
fn a_solved_objection_can_be_withdrawn() {
    let t = Trip::new();
    let v = &t.v;
    t.seat(3);
    let a = &t.people[0];
    assert_eq!(v.try_withdraw_objection(a), Err(Ok(NotObjecting)));
    v.object(a);
    v.withdraw_objection(a);
    assert!(!v.pilgrim(a).objects);
    v.object(&t.people[1]);
    assert_eq!(v.summary().status, Status::Confirmed);
    v.object(a);
    assert_eq!(v.summary().status, Status::Refunding);
}

/// Known limit: whoever fills all seats can leave again before the deadline.
#[test]
fn seats_can_be_blocked_until_joining_closes() {
    let t = Trip::new();
    for a in &t.people[1..6] {
        t.v.deposit(a, &100);
    }
    assert_eq!(t.v.try_deposit(&t.people[0], &100), Err(Ok(Full)));
    t.time(99);
    for a in &t.people[1..6] {
        assert_eq!(t.v.withdraw(a), 100);
    }
    assert_eq!(t.v.try_confirm(), Err(Ok(TooFewSeats)));
}

#[test]
fn one_frozen_account_does_not_block_the_others() {
    let t = Trip::new();
    let sac =
        t.e.register_stellar_asset_contract_v2(Address::generate(&t.e));
    sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    let mut c = t.c.clone();
    c.token = sac.address();
    let v = VaultClient::new(&t.e, &t.e.register(Vault, (c.clone(),)));
    let asset = token::StellarAssetClient::new(&t.e, &c.token);
    for a in &t.people[..3] {
        asset.mint(a, &100);
        v.deposit(a, &100);
    }
    v.confirm();
    asset.set_authorized(&c.operator, &false);
    v.attest_departure(&t.people[0]);
    assert!(v.try_attest_departure(&t.people[1]).is_err());
    assert_eq!(v.summary().attestations, 1);
    t.time(200);
    v.trigger_refund();
    asset.set_authorized(&t.people[0], &false);
    assert!(v.try_claim_refund(&t.people[0]).is_err());
    assert_eq!(v.claim_refund(&t.people[1]), 100);
    assert_eq!(v.claim_refund(&t.people[2]), 100);
    asset.set_authorized(&t.people[0], &true);
    assert_eq!(v.claim_refund(&t.people[0]), 100);
}

#[test]
fn entries_are_kept_alive() {
    let t = Trip::new();
    let max = 3_110_400;
    t.e.ledger().set_max_entry_ttl(max);
    t.e.ledger().set_min_persistent_entry_ttl(4096);
    let v = VaultClient::new(&t.e, &t.e.register(Vault, (t.c.clone(),)));
    v.deposit(&t.people[0], &100);
    t.e.as_contract(&v.address, || {
        let person = Key::Person(t.people[0].clone());
        assert!(t.e.storage().instance().get_ttl() >= max - 1);
        assert!(t.e.storage().persistent().get_ttl(&person) >= max - 1);
    });
}

/// Known limit: half the seats can keep the others from stopping an accomplice.
#[test]
fn half_the_seats_and_an_accomplice_vendor_can_spend_the_budget() {
    let t = Trip::new();
    t.seat(4);
    let (honest, bought) = t.people[..4].split_at(2);
    let id = t.propose(360);
    for a in honest {
        t.v.object(a);
    }
    t.time(30);
    t.v.execute_payment(&id);
    for a in bought {
        t.v.attest_departure(a);
    }
    assert_eq!(t.v.summary().status, Status::Confirmed);
    assert_eq!(t.balance(&t.vendor), 360);
}

fn last_event(t: &Trip) -> Option<xdr::ContractEvent> {
    t.e.events().all().events().last().cloned()
}

#[test]
fn events_carry_the_right_numbers() {
    let t = Trip::new();
    let at = &t.v.address;
    t.seat(3);
    let id = t.propose(70);
    t.v.object(&t.people[0]);
    let objected = Objected {
        pilgrim: t.people[0].clone(),
        objections: 1,
    };
    assert_eq!(last_event(&t), Some(objected.to_xdr(&t.e, at)));
    t.time(30);
    t.v.execute_payment(&id);
    let executed = Executed {
        id,
        vendor: t.vendor.clone(),
        amount: 70,
    };
    assert_eq!(last_event(&t), Some(executed.to_xdr(&t.e, at)));
    for a in &t.people[..2] {
        t.v.attest_departure(a);
    }
    let completed = Completed {
        operator: t.c.operator.clone(),
        fee: 30,
        unspent: 200,
    };
    assert_eq!(last_event(&t), Some(completed.to_xdr(&t.e, at)));
    let pilgrim = t.people[0].clone();
    t.v.claim_refund(&pilgrim);
    let sent = Refunded {
        pilgrim,
        amount: 66,
    };
    assert_eq!(last_event(&t), Some(sent.to_xdr(&t.e, at)));
}

#[test]
fn a_stop_announces_what_is_left() {
    let t = Trip::new();
    t.seat(2);
    t.time(200);
    t.v.trigger_refund();
    let stopped = Refunding { pool: 200 };
    assert_eq!(last_event(&t), Some(stopped.to_xdr(&t.e, &t.v.address)));
}
