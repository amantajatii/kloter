use super::*;
pub fn initial(e: &Env, c: &Config) -> Result<Summary, Error> {
    ensure((1..=64).contains(&c.name.len()), InvalidName)?;
    ensure(c.price > 0, InvalidPrice)?;
    ensure(c.operator_fee >= 0, NegativeFee)?;
    ensure((1..=7).contains(&c.budget.len()), InvalidLineCount)?;
    ensure(c.min_seats >= 1, InvalidMinimum)?;
    ensure((c.min_seats..=500).contains(&c.max_seats), InvalidMaximum)?;
    ensure(e.ledger().timestamp() < c.join_deadline, JoinExpired)?;
    ensure(c.join_deadline < c.settle_deadline, InvalidSettlement)?;
    ensure(c.objection_period > 0, InvalidPeriod)?;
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
        total_deposited: 0,
        pool: 0,
        unseated: 0,
        paid_out: 0,
        attestations: 0,
        payment_count: 0,
        lines,
    })
}
impl Summary {
    pub fn require(&self, status: Status) -> Result<(), Error> {
        let err = match status {
            Status::Open => NotOpen,
            Status::Refunding => NotRefunding,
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
    pub fn finish(&mut self, status: Status) {
        self.status = status;
        for i in 0..self.lines.len() {
            if let Some(mut l) = self.lines.get(i) {
                l.pending = 0;
                self.lines.set(i, l);
            }
        }
    }
    pub fn pay(&mut self, amount: i128) -> Result<(), Error> {
        self.pool = self.pool.checked_sub(amount).ok_or(Overflow)?;
        self.paid_out = self.paid_out.checked_add(amount).ok_or(Overflow)?;
        Ok(())
    }
}
