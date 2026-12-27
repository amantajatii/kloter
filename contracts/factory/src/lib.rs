#![no_std]
use kloter_types::keep_alive;
pub use kloter_types::{BudgetLine, Category, Config};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, symbol_short, xdr::ToXdr, Address,
    BytesN, ContractExecutable, Env, Vec,
};
#[cfg(test)]
mod test;
#[contract]
pub struct Factory;
#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    MissingHash = 101,
    IndexOverflow = 102,
    MissingDeparture = 103,
}
#[contractevent]
pub struct Initialized {
    pub hash: BytesN<32>,
}
#[contractevent]
pub struct DepartureCreated {
    #[topic]
    pub index: u32,
    #[topic]
    pub operator: Address,
    pub vault: Address,
}
#[contractimpl]
impl Factory {
    pub fn __constructor(e: Env, vault_wasm_hash: BytesN<32>) {
        e.storage()
            .instance()
            .set(&symbol_short!("hash"), &vault_wasm_hash);
        keep_alive(&e);
        Initialized {
            hash: vault_wasm_hash,
        }
        .publish(&e);
    }
    pub fn create_departure(e: Env, config: Config) -> Result<Address, Error> {
        config.operator.require_auth();
        let index = Self::count(e.clone());
        let count = index.checked_add(1).ok_or(Error::IndexOverflow)?;
        // Naming the operator keeps others from taking an address announced early.
        let salt = e
            .crypto()
            .sha256(&(index, config.operator.clone()).to_xdr(&e));
        let operator = config.operator.clone();
        let hash = Self::vault_wasm_hash(e.clone())?;
        let vault = e
            .deployer()
            .with_current_contract(salt)
            .deploy_contract(ContractExecutable::Wasm(hash), (config,));
        e.storage().instance().set(&symbol_short!("count"), &count);
        let p = e.storage().persistent();
        p.set(&index, &vault);
        let ttl = e.storage().max_ttl();
        p.extend_ttl(&index, ttl / 2, ttl);
        keep_alive(&e);
        DepartureCreated {
            index,
            operator,
            vault: vault.clone(),
        }
        .publish(&e);
        Ok(vault)
    }
    pub fn count(e: Env) -> u32 {
        e.storage()
            .instance()
            .get(&symbol_short!("count"))
            .unwrap_or_default()
    }
    pub fn departures(e: Env, start: u32, limit: u32) -> Result<Vec<Address>, Error> {
        let mut out = Vec::new(&e);
        for id in start..start.saturating_add(limit).min(Self::count(e.clone())) {
            out.push_back(
                e.storage()
                    .persistent()
                    .get(&id)
                    .ok_or(Error::MissingDeparture)?,
            );
        }
        Ok(out)
    }
    pub fn vault_wasm_hash(e: Env) -> Result<BytesN<32>, Error> {
        e.storage()
            .instance()
            .get(&symbol_short!("hash"))
            .ok_or(Error::MissingHash)
    }
}
