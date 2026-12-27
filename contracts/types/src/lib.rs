#![no_std]
use soroban_sdk::{contracttype, Address, Env, String, Vec};
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Category {
    Transport = 0,
    Accommodation = 1,
    Meals = 2,
    Guidance = 3,
    Health = 4,
    Protection = 5,
    Documents = 6,
}
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct BudgetLine {
    pub category: Category,
    pub vendor: Address,
    pub cap_per_seat: i128,
}
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    pub name: String,
    pub operator: Address,
    pub token: Address,
    pub price: i128,
    pub min_seats: u32,
    pub max_seats: u32,
    pub budget: Vec<BudgetLine>,
    /// Per seat, and all the operator is paid.
    pub operator_fee: i128,
    pub join_deadline: u64,
    pub objection_period: u64,
    /// Pilgrims can confirm that they travelled from this time on.
    pub departs_at: u64,
    pub settle_deadline: u64,
}
pub fn keep_alive(e: &Env) {
    let ttl = e.storage().max_ttl();
    e.storage().instance().extend_ttl(ttl / 2, ttl);
}
