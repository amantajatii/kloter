use super::*;

const MAX_NAME_BYTES: u32 = 64;
const MAX_SEATS: u32 = 500;
const MAX_LINES: u32 = 7;
/// Long enough for pilgrims to reach a later ledger than the proposal.
/// Real trips should allow days; the web app warns below one day.
pub const MIN_OBJECTION_PERIOD: u64 = 30;
/// Without this limit a silent operator could lock confirmed seats forever.
pub const MAX_DURATION: u64 = 2 * 365 * 24 * 60 * 60;

pub fn initial(e: &Env, c: &Config) -> Result<Summary, Error> {
    ensure((1..=MAX_NAME_BYTES).contains(&c.name.len()), InvalidName)?;
    ensure(c.price > 0, InvalidPrice)?;
    ensure(c.operator_fee >= 0, NegativeFee)?;
    ensure((1..=MAX_LINES).contains(&c.budget.len()), InvalidLineCount)?;
    ensure(c.min_seats >= 1, InvalidMinimum)?;
    ensure(
        (c.min_seats..=MAX_SEATS).contains(&c.max_seats),
        InvalidMaximum,
    )?;
    let now = e.ledger().timestamp();
    ensure(now < c.join_deadline, JoinExpired)?;
    ensure(c.join_deadline < c.settle_deadline, InvalidSettlement)?;
    ensure(c.settle_deadline - now <= MAX_DURATION, SettlementTooFar)?;
    ensure(c.departs_at < c.settle_deadline, InvalidDeparture)?;
    ensure(c.objection_period >= MIN_OBJECTION_PERIOD, InvalidPeriod)?;
    ensure(
        c.join_deadline
            .checked_add(c.objection_period)
            .ok_or(Overflow)?
            < c.settle_deadline,
        WindowTooLong,
    )?;
    let mut lines = Vec::new(e);
    let mut sum = c.operator_fee;
    let mut seen = 0;
    for b in c.budget.iter() {
        ensure(b.cap_per_seat > 0, InvalidCap)?;
        ensure(b.vendor != c.operator, OperatorVendor)?;
        ensure(b.vendor != e.current_contract_address(), VaultVendor)?;
        let bit = 1 << b.category as u32;
        ensure(seen & bit == 0, DuplicateCategory)?;
        seen |= bit;
        sum = sum.checked_add(b.cap_per_seat).ok_or(Overflow)?;
        lines.push_back(LineSummary {
            category: b.category,
            vendor: b.vendor,
            cap_total: 0,
            pending: 0,
            paid: 0,
        });
    }
    ensure(sum == c.price, BudgetMismatch)?;
    Ok(Summary {
        status: Status::Open,
        seats: 0,
        fully_paid: 0,
        pool: 0,
        unseated: 0,
        operator_paid: 0,
        refunded: 0,
        objections: 0,
        attestations: 0,
        payment_count: 0,
        share: 0,
        claims_left: 0,
        lines,
    })
}

impl Summary {
    pub fn require(&self, status: Status) -> Result<(), Error> {
        let err = match status {
            Status::Open => NotOpen,
            _ => NotConfirmed,
        };
        ensure(self.status == status, err)
    }

    pub fn line(&self, category: Category) -> Result<(u32, LineSummary), Error> {
        self.lines
            .iter()
            .enumerate()
            .find(|(_, l)| l.category == category)
            .map(|(i, l)| (i as u32, l))
            .ok_or(UnknownCategory)
    }

    pub fn is_majority(&self, votes: u32) -> bool {
        votes > self.seats / 2
    }

    /// Ends all spending and divides what is left between the seats.
    pub fn finish(&mut self, status: Status) {
        self.status = status;
        self.claims_left = self.seats;
        if self.seats > 0 {
            self.share = self.pool / i128::from(self.seats);
        }
        for i in 0..self.lines.len() {
            if let Some(mut l) = self.lines.get(i) {
                l.pending = 0;
                self.lines.set(i, l);
            }
        }
    }

    /// Takes one seat's share. The last seat also gets the rounding remainder.
    pub fn claim(&mut self) -> Result<i128, Error> {
        let amount = if self.claims_left == 1 {
            self.pool
        } else {
            self.share
        };
        self.claims_left = self.claims_left.checked_sub(1).ok_or(Overflow)?;
        self.take(amount)?;
        self.refunded = self.refunded.checked_add(amount).ok_or(Overflow)?;
        Ok(amount)
    }

    pub fn take(&mut self, amount: i128) -> Result<(), Error> {
        self.pool = self.pool.checked_sub(amount).ok_or(Overflow)?;
        Ok(())
    }
}
