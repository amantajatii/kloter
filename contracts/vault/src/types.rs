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
    pub objections: u32,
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
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Summary {
    pub status: Status,
    pub seats: u32,
    pub fully_paid: u32,
    pub total_deposited: i128,
    pub pool: i128,
    pub unseated: i128,
    pub paid_out: i128,
    pub attestations: u32,
    pub payment_count: u32,
    pub lines: Vec<LineSummary>,
}
#[contracttype]
#[derive(Clone, Default, Debug, PartialEq)]
pub struct PilgrimInfo {
    pub deposited: i128,
    pub seated: bool,
    pub attested: bool,
    pub refunded: bool,
}
