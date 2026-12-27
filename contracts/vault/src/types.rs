pub use kloter_types::{BudgetLine, Category, Config};
use soroban_sdk::{contracttype, Address, BytesN, Vec};
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Confirmed = 1,
    Completed = 2,
    Refunding = 3,
}
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum PaymentStatus {
    Pending = 0,
    Executed = 1,
    Cancelled = 2,
}
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Payment {
    pub id: u32,
    pub category: Category,
    pub vendor: Address,
    pub amount: i128,
    pub evidence_hash: BytesN<32>,
    pub execute_after: u64,
    pub status: PaymentStatus,
}
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct LineSummary {
    pub category: Category,
    pub vendor: Address,
    pub cap_total: i128,
    pub pending: i128,
    pub paid: i128,
}
/// The vault holds at least `pool + unseated`, unless the token itself takes
/// money back or charges for transfers.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Summary {
    pub status: Status,
    /// Locked when the operator confirms; every majority is counted against it.
    pub seats: u32,
    pub fully_paid: u32,
    /// Money of the seated group that has not left the vault.
    pub pool: i128,
    /// Deposits that did not become a seat. Their owners can always withdraw.
    pub unseated: i128,
    pub operator_paid: i128,
    pub refunded: i128,
    /// Seats that currently object to all further spending.
    pub objections: u32,
    pub attestations: u32,
    pub payment_count: u32,
    /// Set once spending ends: what each seat gets back, and how many still can.
    /// The last claim also takes the rounding remainder.
    pub share: i128,
    pub claims_left: u32,
    pub lines: Vec<LineSummary>,
}

#[contracttype]
#[derive(Clone, Default, Debug, PartialEq)]
pub struct PilgrimInfo {
    pub deposited: i128,
    /// Worked out on every read: paid in full when the operator confirmed.
    pub seated: bool,
    pub objects: bool,
    pub attested: bool,
    pub refunded: bool,
}
