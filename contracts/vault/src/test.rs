use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, vec, String,
};
struct Trip {
    e: Env,
    v: VaultClient<'static>,
    c: Config,
    people: [Address; 6],
    vendor: Address,
    h: BytesN<32>,
}
impl Trip {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        let admin = Address::generate(&e);
        let token = e.register_stellar_asset_contract_v2(admin).address();
        let vendor = Address::generate(&e);
        let c = Config {
            name: String::from_str(&e, "A"),
            operator: Address::generate(&e),
            token: token.clone(),
            price: 100,
            min_seats: 2,
            max_seats: 5,
            budget: vec![
                &e,
                BudgetLine {
                    category: Category::Meals,
                    vendor: vendor.clone(),
                    cap_per_seat: 90,
                },
            ],
            operator_fee: 10,
            join_deadline: 100,
            objection_period: 10,
            settle_deadline: 200,
        };
        let v = VaultClient::new(&e, &e.register(Vault, (c.clone(),)));
        let people = core::array::from_fn(|_| Address::generate(&e));
        for a in &people {
            token::StellarAssetClient::new(&e, &token).mint(a, &1000);
        }
        let h = BytesN::from_array(&e, &[1; 32]);
        Self {
            e,
            v,
            c,
            people,
            vendor,
            h,
        }
    }
    fn balance(&self, a: &Address) -> i128 {
        token::Client::new(&self.e, &self.c.token).balance(a)
    }
    fn check(&self) {
        let s = self.v.summary();
        assert_eq!(self.balance(&self.v.address), s.pool + s.unseated);
        assert_eq!(s.total_deposited, s.pool + s.unseated + s.paid_out);
        let unseated: i128 = self
            .people
            .iter()
            .map(|a| self.v.pilgrim(a))
            .filter(|p| !p.seated)
            .map(|p| p.deposited)
            .sum();
        assert_eq!(s.unseated, unseated);
        let l = s.lines.first().unwrap();
        assert!(l.pending >= 0 && l.paid >= 0 && l.paid + l.pending <= l.cap_total);
        assert_eq!(self.balance(&self.vendor), l.paid);
        assert_eq!(
            self.balance(&self.c.operator),
            if s.status == Status::Completed {
                s.seats as i128 * 100 - l.paid
            } else {
                0
            }
        );
        assert_eq!(
            self.people.iter().map(|a| self.balance(a)).sum::<i128>()
                + self.balance(&self.vendor)
                + self.balance(&self.c.operator)
                + self.balance(&self.v.address),
            6000
        );
    }
    fn seat(&self, n: usize) {
        for a in &self.people[..n] {
            self.v.deposit(a, &100);
            self.check();
        }
        self.v.confirm();
        self.check();
    }
    fn propose(&self, x: i128) -> u32 {
        self.v.propose_payment(&Category::Meals, &x, &self.h)
    }
    fn time(&self, t: u64) {
        self.e.ledger().set_timestamp(t);
    }
}
#[test]
fn rounding() {
    let t = Trip::new();
    let v = &t.v;
    t.seat(3);
    let id = t.propose(1);
    t.time(10);
    v.execute_payment(&id);
    t.check();
    let next = t.propose(269);
    v.object(&t.people[0], &next);
    assert!(v.try_object(&t.people[0], &next).is_err());
    assert_eq!(v.summary().status, Status::Confirmed);
    v.object(&t.people[1], &next);
    assert_eq!(v.summary().status, Status::Refunding);
    assert_eq!(v.summary().lines.first().unwrap().pending, 0);
    t.time(20);
    assert!(v.try_execute_payment(&next).is_err());
    t.e.mock_auths(&[]);
    for (a, x) in t.people.iter().zip([99, 99, 101]) {
        assert_eq!(v.claim_refund(a), x);
        assert_eq!(t.balance(a), 900 + x);
        t.check();
        assert!(v.try_claim_refund(a).is_err());
    }
    assert_eq!(v.summary().pool, 0);
}

#[test]
fn validation() {
    let t = Trip::new();
    let e = &t.e;
    let mut c = t.c.clone();
    let validate = |c: &Config| e.as_contract(&t.v.address, || logic::initial(e, c).map(|_| ()));
    macro_rules! invalid {
        ($field:ident,$value:expr,$err:expr) => {{
            let bad = Config {
                $field: $value,
                ..c.clone()
            };
            assert_eq!(validate(&bad), Err($err));
        }};
    }
    invalid!(name, String::from_str(e, ""), InvalidName);
    invalid!(name, String::from_bytes(e, &[65; 65]), InvalidName);
    invalid!(price, 0, InvalidPrice);
    invalid!(price, 99, BudgetMismatch);
    invalid!(operator_fee, -1, NegativeFee);
    invalid!(operator_fee, i128::MAX, Overflow);
    invalid!(min_seats, 0, InvalidMinimum);
    invalid!(max_seats, 1, InvalidMaximum);
    invalid!(max_seats, 501, InvalidMaximum);
    invalid!(join_deadline, 0, JoinExpired);
    invalid!(settle_deadline, 100, InvalidSettlement);
    invalid!(objection_period, 0, InvalidPeriod);
    invalid!(objection_period, 100, WindowTooLong);
    invalid!(objection_period, u64::MAX, Overflow);
    let b = c.budget.first().unwrap();
    invalid!(budget, Vec::new(e), InvalidLineCount);
    invalid!(budget, vec![e, b.clone(), b.clone()], DuplicateCategory);
    invalid!(
        budget,
        vec![
            e,
            BudgetLine {
                cap_per_seat: 0,
                ..b.clone()
            }
        ],
        InvalidCap
    );
    invalid!(
        budget,
        vec![
            e,
            BudgetLine {
                vendor: c.operator.clone(),
                ..b.clone()
            }
        ],
        OperatorVendor
    );
    invalid!(
        budget,
        vec![
            e,
            BudgetLine {
                vendor: t.v.address.clone(),
                ..b.clone()
            }
        ],
        VaultVendor
    );
    c.name = String::from_bytes(e, &[65; 64]);
    c.price = 640;
    c.max_seats = 500;
    use Category::*;
    for category in [
        Transport,
        Accommodation,
        Guidance,
        Health,
        Protection,
        Documents,
    ] {
        c.budget.push_back(BudgetLine {
            category,
            ..b.clone()
        });
    }
    assert_eq!(validate(&c), Ok(()));
    c.budget.push_back(b);
    assert_eq!(validate(&c), Err(InvalidLineCount));
}

#[test]
fn installments_capacity_and_withdrawals() {
    let t = Trip::new();
    let v = &t.v;
    let a = &t.people[0];
    let b = &t.people[5];
    assert_eq!(v.config(), t.c);
    assert_eq!(v.pilgrim(a), PilgrimInfo::default());
    assert_eq!(v.try_withdraw(a), Err(Ok(NoDeposit)));
    for x in [-1, 0] {
        assert_eq!(v.try_deposit(a, &x), Err(Ok(InvalidAmount)));
    }
    v.deposit(a, &42);
    t.check();
    assert_eq!(v.try_deposit(a, &59), Err(Ok(Overpayment)));
    v.deposit(a, &58);
    assert!(!v.pilgrim(a).seated);
    assert_eq!(v.try_confirm(), Err(Ok(TooFewSeats)));
    for p in &t.people[1..5] {
        v.deposit(p, &100);
        t.check();
    }
    v.deposit(b, &99);
    assert_eq!(v.try_deposit(b, &1), Err(Ok(Full)));
    assert_eq!(v.summary().unseated, 599);
    assert_eq!(v.withdraw(a), 100);
    assert_eq!(v.summary().fully_paid, 4);
    v.deposit(b, &1);
    v.deposit(a, &2);
    v.confirm();
    t.check();
    let s = v.summary();
    assert_eq!(
        (s.seats, s.pool, s.unseated, s.total_deposited),
        (5, 500, 2, 502)
    );
    assert!(v.pilgrim(b).seated);
    assert_eq!(v.try_withdraw(b), Err(Ok(SeatLocked)));
    assert_eq!(v.try_deposit(a, &1), Err(Ok(NotOpen)));
    assert_eq!(v.try_confirm(), Err(Ok(NotOpen)));
    assert_eq!(v.withdraw(a), 2);
    assert_eq!(v.pilgrim(a).deposited, 0);
    t.check();
}
#[test]
fn join_boundary() {
    let t = Trip::new();
    let v = &t.v;
    let [a, b, c, ..] = &t.people;
    t.time(99);
    v.deposit(a, &100);
    v.deposit(b, &100);
    v.deposit(c, &2);
    assert_eq!(v.try_trigger_refund(), Err(Ok(RefundUnavailable)));
    t.time(100);
    assert_eq!(v.try_confirm(), Err(Ok(JoinExpired)));
    assert_eq!(v.try_deposit(c, &1), Err(Ok(JoinExpired)));
    assert_eq!(v.withdraw(a), 100);
    v.trigger_refund();
    assert_eq!(v.summary().seats, 0);
    assert_eq!(v.try_claim_refund(b), Err(Ok(NoSeat)));
    assert_eq!(v.withdraw(b), 100);
    assert_eq!(v.withdraw(c), 2);
    assert_eq!(v.try_trigger_refund(), Err(Ok(RefundUnavailable)));
    t.check();
}
#[test]
fn reservations_and_execution() {
    let t = Trip::new();
    let v = &t.v;
    let a = &t.people[0];
    assert_eq!(
        v.try_propose_payment(&Category::Meals, &1, &t.h),
        Err(Ok(NotConfirmed))
    );
    t.seat(2);
    assert_eq!(v.try_payment(&0), Err(Ok(UnknownPayment)));
    assert_eq!(
        v.try_propose_payment(&Category::Health, &1, &t.h),
        Err(Ok(UnknownCategory))
    );
    assert_eq!(
        v.try_propose_payment(&Category::Meals, &0, &t.h),
        Err(Ok(InvalidAmount))
    );
    let x = t.propose(100);
    let y = t.propose(80);
    assert_eq!(
        v.try_propose_payment(&Category::Meals, &1, &t.h),
        Err(Ok(CapExceeded))
    );
    v.object(a, &x);
    v.object(a, &y);
    v.cancel_payment(&x);
    assert_eq!(v.payment(&x).status, PaymentStatus::Cancelled);
    assert_eq!(v.try_cancel_payment(&x), Err(Ok(NotPending)));
    assert_eq!(v.try_execute_payment(&x), Err(Ok(NotPending)));
    assert_eq!(v.try_object(a, &x), Err(Ok(NotPending)));
    let z = t.propose(100);
    assert_eq!(
        v.payments(&1, &u32::MAX),
        vec![&t.e, v.payment(&y), v.payment(&z)]
    );
    assert!(v.payments(&3, &1).is_empty());
    assert!(v.payments(&0, &0).is_empty());
    assert_eq!(v.payment(&y).evidence_hash, t.h);
    t.time(9);
    assert_eq!(v.try_execute_payment(&y), Err(Ok(TooEarly)));
    t.time(10);
    assert_eq!(v.try_object(&t.people[1], &y), Err(Ok(ObjectionClosed)));
    v.mock_auths(&[]).execute_payment(&y);
    t.check();
    assert_eq!(v.try_execute_payment(&y), Err(Ok(NotPending)));
    assert_eq!(
        v.try_propose_payment(&Category::Meals, &1, &t.h),
        Err(Ok(CapExceeded))
    );
    v.execute_payment(&z);
    t.check();
    assert_eq!(t.balance(&t.vendor), 180);
    assert_eq!(v.summary().pool, 20);
}

#[test]
fn settlement_boundary() {
    let t = Trip::new();
    let v = &t.v;
    let a = &t.people[0];
    let b = &t.people[5];
    v.deposit(b, &20);
    t.time(99);
    t.seat(2);
    t.time(189);
    let id = t.propose(180);
    t.time(190);
    assert_eq!(
        v.try_propose_payment(&Category::Meals, &1, &t.h),
        Err(Ok(CapExceeded))
    );
    v.cancel_payment(&id);
    assert_eq!(
        v.try_propose_payment(&Category::Meals, &1, &t.h),
        Err(Ok(TooLateToPropose))
    );
    t.time(199);
    v.attest_departure(a);
    assert_eq!(v.try_trigger_refund(), Err(Ok(RefundUnavailable)));
    t.time(200);
    assert_eq!(
        v.try_attest_departure(&t.people[1]),
        Err(Ok(SettlementExpired))
    );
    v.mock_auths(&[]).trigger_refund();
    assert_eq!(v.try_claim_refund(b), Err(Ok(NoSeat)));
    assert_eq!(v.withdraw(b), 20);
    assert_eq!(v.claim_refund(a), 100);
    assert_eq!(v.try_withdraw(a), Err(Ok(SeatLocked)));
    t.check();
}

#[test]
fn expired_pending() {
    let t = Trip::new();
    let v = &t.v;
    t.seat(2);
    let id = t.propose(180);
    t.time(200);
    assert_eq!(v.try_execute_payment(&id), Err(Ok(SettlementExpired)));
    v.trigger_refund();
    assert_eq!(v.payment(&id).status, PaymentStatus::Cancelled);
    assert_eq!(v.try_cancel_payment(&id), Err(Ok(NotConfirmed)));
    assert_eq!(v.try_execute_payment(&id), Err(Ok(NotConfirmed)));
    t.check();
}

#[test]
fn strict_majorities() {
    for n in [3, 4] {
        for complete in [false, true] {
            let t = Trip::new();
            let v = &t.v;
            let b = &t.people[5];
            v.deposit(b, &90);
            t.seat(n);
            let paid = t.propose(100);
            t.time(10);
            v.execute_payment(&paid);
            let id = t.propose(30);
            assert_eq!(v.try_claim_refund(b), Err(Ok(NotRefunding)));
            assert_eq!(v.try_object(b, &id), Err(Ok(NoSeat)));
            assert_eq!(v.try_attest_departure(b), Err(Ok(NoSeat)));
            t.time(19);
            for a in &t.people[..n / 2] {
                v.object(a, &id);
                v.attest_departure(a);
                assert!(v.pilgrim(a).attested);
                assert_eq!(v.try_attest_departure(a), Err(Ok(AlreadyAttested)));
                assert_eq!(v.try_object(a, &id), Err(Ok(AlreadyObjected)));
                assert_eq!(v.summary().status, Status::Confirmed);
                t.check();
            }
            let decisive = &t.people[n / 2];
            if complete {
                v.attest_departure(decisive);
                assert_eq!(v.summary().status, Status::Completed);
                assert_eq!(v.summary().pool, 0);
            } else {
                v.object(decisive, &id);
                assert_eq!(v.summary().status, Status::Refunding);
            }
            assert_eq!(v.summary().unseated, 90);
            assert_eq!(v.summary().lines.first().unwrap().pending, 0);
            assert_eq!(v.payment(&id).status, PaymentStatus::Cancelled);
            t.time(20);
            assert_eq!(v.try_execute_payment(&id), Err(Ok(NotConfirmed)));
            assert_eq!(v.try_object(b, &id), Err(Ok(NotConfirmed)));
            assert_eq!(v.try_attest_departure(b), Err(Ok(NotConfirmed)));
            assert_eq!(v.withdraw(b), 90);
            t.check();
        }
    }
}
#[test]
fn requires_signers() {
    use soroban_sdk::{
        testutils::{MockAuth, MockAuthInvoke},
        IntoVal,
    };
    let t = Trip::new();
    let v = &t.v;
    let a = &t.people[0];
    let wrong = Address::generate(&t.e);
    assert!(v
        .mock_auths(&[MockAuth {
            address: &wrong,
            invoke: &MockAuthInvoke {
                contract: &v.address,
                fn_name: "deposit",
                args: (a.clone(), 100i128).into_val(&t.e),
                sub_invokes: &[]
            }
        }])
        .try_deposit(a, &100)
        .is_err());
    v.deposit(a, &100);
    assert_eq!(t.e.auths()[0].0, *a);
    assert!(v.mock_auths(&[]).try_withdraw(a).is_err());
    v.deposit(&t.people[1], &100);
    assert!(v.mock_auths(&[]).try_confirm().is_err());
    v.confirm();
    assert_eq!(t.e.auths()[0].0, t.c.operator);
    assert!(v
        .mock_auths(&[])
        .try_propose_payment(&Category::Meals, &1, &t.h)
        .is_err());
    let id = t.propose(1);
    assert_eq!(t.e.auths()[0].0, t.c.operator);
    assert!(v.mock_auths(&[]).try_cancel_payment(&id).is_err());
    assert!(v.mock_auths(&[]).try_object(a, &id).is_err());
    assert!(v.mock_auths(&[]).try_attest_departure(a).is_err());
    v.object(a, &id);
    assert_eq!(t.e.auths()[0].0, *a);
    v.attest_departure(a);
    assert_eq!(t.e.auths()[0].0, *a);
    v.cancel_payment(&id);
    assert_eq!(t.e.auths()[0].0, t.c.operator);
    t.check();
}
#[test]
fn direct_transfer_and_failed_deposit() {
    let t = Trip::new();
    let v = &t.v;
    let bank = token::Client::new(&t.e, &t.c.token);
    bank.transfer(&t.people[5], &v.address, &22);
    let before = v.summary();
    let empty = Address::generate(&t.e);
    assert!(v.try_deposit(&empty, &100).is_err());
    assert_eq!(v.pilgrim(&empty).deposited, 0);
    assert_eq!(v.summary(), before);
    assert_eq!(before.total_deposited, 0);
    for a in &t.people[..2] {
        v.deposit(a, &100);
    }
    v.confirm();
    for a in &t.people[..2] {
        v.attest_departure(a);
    }
    assert_eq!(t.balance(&v.address), 22);
    assert_eq!(t.balance(&t.c.operator), 200);
}

#[test]
fn seeded_sequence() {
    let t = Trip::new();
    let v = &t.v;
    let mut seed = 92731u32;
    let mut roll = |n| {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (seed >> 8) % n
    };
    for _ in 0..40 {
        let a = &t.people[roll(6) as usize];
        if roll(3) == 0 {
            let _ = v.try_withdraw(a);
        } else {
            let _ = v.try_deposit(a, &i128::from(roll(101)));
        }
        t.check();
    }
    for a in &t.people[..5] {
        let rest = 100 - v.pilgrim(a).deposited;
        if rest > 0 {
            v.deposit(a, &rest);
        }
        t.check();
    }
    v.confirm();
    t.check();
    for now in 1..=150 {
        t.time(now);
        let id = roll(v.summary().payment_count + 1);
        let a = &t.people[roll(6) as usize];
        match roll(6) {
            0 | 1 => {
                let _ = v.try_propose_payment(&Category::Meals, &i128::from(roll(40)), &t.h);
            }
            2 => {
                let _ = v.try_cancel_payment(&id);
            }
            3 => {
                let _ = v.try_object(a, &id);
            }
            _ => {
                let _ = v.try_execute_payment(&id);
            }
        }
        t.check();
    }
    assert!(v.summary().paid_out > 0);
    t.time(200);
    v.trigger_refund();
    t.check();
    for a in &t.people[..5] {
        v.claim_refund(a);
        t.check();
    }
    assert_eq!(v.summary().pool, 0);
}

#[test]
fn independent_categories_and_zero_refunds() {
    let t = Trip::new();
    let mut c = t.c.clone();
    let second = Address::generate(&t.e);
    c.operator_fee = 0;
    c.budget.push_back(BudgetLine {
        category: Category::Health,
        vendor: second.clone(),
        cap_per_seat: 10,
    });
    let v = VaultClient::new(&t.e, &t.e.register(Vault, (c,)));
    let [a, b, partial, ..] = &t.people;
    v.deposit(partial, &99);
    for p in [a, b] {
        v.deposit(p, &100);
    }
    v.confirm();
    assert_eq!(
        v.try_propose_payment(&Category::Health, &21, &t.h),
        Err(Ok(CapExceeded))
    );
    let id = v.propose_payment(&Category::Health, &20, &t.h);
    let meals = v.propose_payment(&Category::Meals, &180, &t.h);
    t.time(199);
    v.execute_payment(&meals);
    v.execute_payment(&id);
    assert_eq!(t.balance(&second), 20);
    assert_eq!(t.balance(&t.vendor), 180);
    assert_eq!(t.balance(&v.address), 99);
    t.time(200);
    v.trigger_refund();
    for p in [a, b] {
        assert_eq!(v.claim_refund(p), 0);
        assert!(v.pilgrim(p).refunded);
        assert_eq!(v.try_claim_refund(p), Err(Ok(AlreadyRefunded)));
    }
    assert_eq!(v.withdraw(partial), 99);
    assert_eq!(t.balance(&v.address), 0);
}
