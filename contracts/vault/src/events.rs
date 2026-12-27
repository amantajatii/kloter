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
    #[topic]
    pub id: u32,
    pub payment: Payment,
}

#[contractevent]
pub struct Cancelled {
    #[topic]
    pub id: u32,
}

#[contractevent]
pub struct Executed {
    #[topic]
    pub id: u32,
    pub vendor: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Objected {
    #[topic]
    pub pilgrim: Address,
    pub objections: u32,
}

#[contractevent]
pub struct ObjectionWithdrawn {
    #[topic]
    pub pilgrim: Address,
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
    pub fee: i128,
    /// Unspent budget that the seats can now claim back.
    pub unspent: i128,
}

/// All spending ended early. Payments still pending are cancelled with it.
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
