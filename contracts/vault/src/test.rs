use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, vec, String,
};
pub struct Trip {
    pub e: Env,
    pub v: VaultClient<'static>,
    pub c: Config,
    pub people: [Address; 6],
    pub vendor: Address,
    pub h: BytesN<32>,
}
impl Trip {
    pub fn new() -> Self {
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
            objection_period: 30,
            departs_at: 0,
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
    pub fn balance(&self, a: &Address) -> i128 {
        token::Client::new(&self.e, &self.c.token).balance(a)
    }
    pub fn check(&self) {
        let s = self.v.summary();
        assert_eq!(self.balance(&self.v.address), s.pool + s.unseated);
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
                i128::from(s.seats) * 10
            } else {
                0
            }
        );
        assert_eq!(self.balance(&self.c.operator), s.operator_paid);
        assert_eq!(
            i128::from(s.seats) * 100,
            s.pool + l.paid + s.operator_paid + s.refunded
        );
        let objecting = self
            .people
            .iter()
            .filter(|a| self.v.pilgrim(a).objects)
            .count();
        assert_eq!(s.objections, objecting as u32);
        assert_eq!(
            self.people.iter().map(|a| self.balance(a)).sum::<i128>()
                + self.balance(&self.vendor)
                + self.balance(&self.c.operator)
                + self.balance(&self.v.address),
            6000
        );
    }
    pub fn seat(&self, n: usize) {
        for a in &self.people[..n] {
            self.v.deposit(a, &100);
            self.check();
        }
        self.v.confirm();
        self.check();
    }
    pub fn propose(&self, x: i128) -> u32 {
        self.v.propose_payment(&Category::Meals, &x, &self.h)
    }
    pub fn time(&self, t: u64) {
        self.e.ledger().set_timestamp(t);
    }
}

#[test]
fn rounding() {
    let t = Trip::new();
    let v = &t.v;
    t.seat(3);
    let id = t.propose(1);
    t.time(30);
    v.execute_payment(&id);
    t.check();
    let next = t.propose(269);
    v.object(&t.people[0]);
    assert_eq!(v.try_object(&t.people[0]), Err(Ok(AlreadyObjected)));
    assert_eq!(v.summary().status, Status::Confirmed);
    v.object(&t.people[1]);
    let s = v.summary();
    assert_eq!(
        (s.status, s.share, s.claims_left),
        (Status::Refunding, 99, 3)
    );
    assert_eq!(s.lines.first().unwrap().pending, 0);
    t.time(60);
    assert_eq!(v.try_execute_payment(&next), Err(Ok(NotConfirmed)));
    t.e.mock_auths(&[]);
    for (a, x) in t.people.iter().zip([99, 99, 101]) {
        assert_eq!(v.claim_refund(a), x);
        assert_eq!(t.balance(a), 900 + x);
        t.check();
        assert_eq!(v.try_claim_refund(a), Err(Ok(AlreadyRefunded)));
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
    let longest = Config {
        settle_deadline: MAX_DURATION,
        ..c.clone()
    };
    assert_eq!(validate(&longest), Ok(()));
    invalid!(settle_deadline, MAX_DURATION + 1, SettlementTooFar);
    invalid!(settle_deadline, u64::MAX, SettlementTooFar);
    invalid!(departs_at, 200, InvalidDeparture);
    invalid!(objection_period, 0, InvalidPeriod);
    invalid!(objection_period, MIN_OBJECTION_PERIOD - 1, InvalidPeriod);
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

/// Every other test starts at time zero, unlike a real ledger.
#[test]
fn limits_count_from_today() {
    let t = Trip::new();
    let now = 1_800_000_000;
    t.time(now);
    let at = |settle| {
        let c = Config {
            join_deadline: now + 100,
            departs_at: now,
            settle_deadline: now + settle,
            ..t.c.clone()
        };
        t.e.as_contract(&t.v.address, || logic::initial(&t.e, &c).map(|_| ()))
    };
    assert_eq!(at(MAX_DURATION), Ok(()));
    assert_eq!(at(MAX_DURATION + 1), Err(SettlementTooFar));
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
    assert_eq!((s.seats, s.pool, s.unseated), (5, 500, 2));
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
    v.object(a);
    v.cancel_payment(&x);
    assert_eq!(v.payment(&x).status, PaymentStatus::Cancelled);
    assert_eq!(v.try_cancel_payment(&x), Err(Ok(NotPending)));
    assert_eq!(v.try_execute_payment(&x), Err(Ok(NotPending)));
    assert!(v.pilgrim(a).objects);
    let z = t.propose(100);
    assert_eq!(
        v.payments(&1, &u32::MAX),
        vec![&t.e, v.payment(&y), v.payment(&z)]
    );
    assert!(v.payments(&3, &1).is_empty());
    assert!(v.payments(&0, &0).is_empty());
    assert_eq!(v.payment(&y).evidence_hash, t.h);
    t.time(29);
    assert_eq!(v.try_execute_payment(&y), Err(Ok(TooEarly)));
    t.time(30);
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
    t.time(169);
    let id = t.propose(180);
    t.time(170);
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
            t.time(30);
            v.execute_payment(&paid);
            let id = t.propose(30);
            assert_eq!(v.try_claim_refund(b), Err(Ok(NoSeat)));
            assert_eq!(v.try_claim_refund(&t.people[0]), Err(Ok(NothingToClaim)));
            assert_eq!(v.try_object(b), Err(Ok(NoSeat)));
            assert_eq!(v.try_attest_departure(b), Err(Ok(NoSeat)));
            for a in &t.people[..n / 2] {
                v.object(a);
                v.attest_departure(a);
                assert!(v.pilgrim(a).attested);
                assert_eq!(v.try_attest_departure(a), Err(Ok(AlreadyAttested)));
                assert_eq!(v.try_object(a), Err(Ok(AlreadyObjected)));
                assert_eq!(v.summary().status, Status::Confirmed);
                t.check();
            }
            let decisive = &t.people[n / 2];
            if complete {
                v.attest_departure(decisive);
                assert_eq!(v.summary().status, Status::Completed);
            } else {
                v.object(decisive);
                assert_eq!(v.summary().status, Status::Refunding);
            }
            t.check();
            assert_eq!(v.summary().unseated, 90);
            assert_eq!(v.summary().lines.first().unwrap().pending, 0);
            assert_eq!(v.payment(&id).status, PaymentStatus::Cancelled);
            t.time(60);
            assert_eq!(v.try_execute_payment(&id), Err(Ok(NotConfirmed)));
            assert_eq!(v.try_object(decisive), Err(Ok(NotConfirmed)));
            assert_eq!(v.try_withdraw_objection(decisive), Err(Ok(NotConfirmed)));
            assert_eq!(v.try_attest_departure(decisive), Err(Ok(NotConfirmed)));
            assert_eq!(v.withdraw(b), 90);
            for a in &t.people[..n] {
                v.claim_refund(a);
                t.check();
            }
            assert_eq!(v.summary().pool, 0);
        }
    }
}

/// Every restricted call must fail both unsigned and signed by someone else.
#[test]
fn requires_the_right_signer() {
    use soroban_sdk::{
        testutils::{MockAuth, MockAuthInvoke},
        IntoVal,
    };
    let t = Trip::new();
    let v = &t.v;
    let [a, wrong, ..] = &t.people;
    macro_rules! only {
        ($signer:expr, $method:ident, $try:ident, ($($arg:expr),*)) => {{
            let args = ($($arg.clone(),)*).into_val(&t.e);
            let invoke = MockAuthInvoke {
                contract: &v.address,
                fn_name: stringify!($method),
                args,
                sub_invokes: &[],
            };
            let forged = [MockAuth { address: wrong, invoke: &invoke }];
            assert!(v.mock_auths(&[]).$try($(&$arg),*).is_err());
            assert!(v.mock_auths(&forged).$try($(&$arg),*).is_err());
            t.e.mock_all_auths();
            v.$method($(&$arg),*);
            assert_eq!(t.e.auths()[0].0, $signer);
        }};
    }
    let boss = t.c.operator.clone();
    only!(*a, deposit, try_deposit, (a, 100i128));
    only!(*a, withdraw, try_withdraw, (a));
    v.deposit(a, &100);
    v.deposit(wrong, &100);
    v.deposit(&t.people[2], &100);
    only!(boss, confirm, try_confirm, ());
    only!(
        boss,
        propose_payment,
        try_propose_payment,
        (Category::Meals, 1i128, t.h)
    );
    only!(boss, cancel_payment, try_cancel_payment, (0u32));
    only!(*a, object, try_object, (a));
    only!(*a, withdraw_objection, try_withdraw_objection, (a));
    only!(*a, attest_departure, try_attest_departure, (a));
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
    assert_eq!(before.unseated, 0);
    for a in &t.people[..2] {
        v.deposit(a, &100);
    }
    v.confirm();
    for a in &t.people[..2] {
        v.attest_departure(a);
    }
    assert_eq!(t.balance(&v.address), 22 + 180);
    assert_eq!(t.balance(&t.c.operator), 20);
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
                if v.pilgrim(a).objects {
                    v.withdraw_objection(a);
                } else if v.summary().objections < 2 {
                    let _ = v.try_object(a);
                }
            }
            _ => {
                let _ = v.try_execute_payment(&id);
            }
        }
        t.check();
    }
    assert!(t.balance(&t.vendor) > 0);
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
        assert_eq!(v.try_claim_refund(p), Err(Ok(NothingToClaim)));
    }
    assert_eq!(v.withdraw(partial), 99);
    assert_eq!(t.balance(&v.address), 0);
}
