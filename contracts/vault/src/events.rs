use super::*;
use soroban_sdk::contractevent;
#[contractevent]
pub struct Created {
    pub operator: Address,
}
#[contractevent]
pub struct Deposited {
    #[topic]
    pub pilgrim: Address,
    pub amount: i128,
}
#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub pilgrim: Address,
    pub amount: i128,
}
#[contractevent]
pub struct Confirmed {
    pub seats: u32,
}
#[contractevent]
pub struct Proposed {
    pub payment: Payment,
}
#[contractevent]
pub struct Cancelled {
    pub id: u32,
}
#[contractevent]
pub struct Executed {
    pub id: u32,
    pub vendor: Address,
    pub amount: i128,
}
#[contractevent]
pub struct Objected {
    #[topic]
    pub pilgrim: Address,
    pub id: u32,
    pub objections: u32,
}
#[contractevent]
pub struct Attested {
    #[topic]
    pub pilgrim: Address,
    pub attestations: u32,
}
#[contractevent]
pub struct Completed {
    pub operator: Address,
    pub amount: i128,
}
#[contractevent]
pub struct Refunding {
    pub pool: i128,
}
#[contractevent]
pub struct Refunded {
    #[topic]
    pub pilgrim: Address,
    pub amount: i128,
}
