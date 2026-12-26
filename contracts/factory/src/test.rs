use super::*;
use kloter_vault::VaultClient;
use soroban_sdk::{testutils::Address as _, token, vec, String};
const WASM: &[u8] = include_bytes!("../../../target/wasm32v1-none/release/kloter_vault.wasm");

#[test]
fn independent_vaults() {
    let e = Env::default();
    let hash = e.deployer().upload_contract_wasm(WASM);
    let f = FactoryClient::new(&e, &e.register(Factory, (hash.clone(),)));
    assert_eq!(f.vault_wasm_hash(), hash);
    assert_eq!(f.count(), 0);
    let token = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    let a = Address::generate(&e);
    let c = Config {
        name: String::from_str(&e, "A"),
        operator: Address::generate(&e),
        token: token.clone(),
        price: 100,
        min_seats: 1,
        max_seats: 500,
        budget: vec![
            &e,
            BudgetLine {
                category: Category::Meals,
                vendor: Address::generate(&e),
                cap_per_seat: 100,
            },
        ],
        operator_fee: 0,
        join_deadline: 100,
        objection_period: 10,
        settle_deadline: 200,
    };
    assert!(f.try_create_departure(&c).is_err());
    e.mock_all_auths();
    let mut invalid = c.clone();
    invalid.price = 0;
    assert!(f.try_create_departure(&invalid).is_err());
    assert_eq!(f.count(), 0);
    let x = VaultClient::new(&e, &f.create_departure(&c));
    assert_eq!(e.auths()[0].0, c.operator);
    let y = VaultClient::new(&e, &f.create_departure(&c));
    assert_ne!(x.address, y.address);
    assert_eq!(f.count(), 2);
    assert_eq!(
        f.departures(&0, &2),
        vec![&e, x.address.clone(), y.address.clone()]
    );
    assert_eq!(f.departures(&1, &u32::MAX), vec![&e, y.address.clone()]);
    assert!(f.departures(&2, &1).is_empty());
    assert!(f.departures(&0, &0).is_empty());
    assert_eq!(x.config(), c);
    token::StellarAssetClient::new(&e, &token).mint(&a, &200);
    let bank = token::Client::new(&e, &token);
    x.deposit(&a, &100);
    assert_eq!(bank.balance(&y.address), 0);
    y.deposit(&a, &100);
    x.confirm();
    y.confirm();
    x.attest_departure(&a);
    assert_eq!(bank.balance(&x.address), 0);
    assert_eq!(bank.balance(&y.address), 100);
    assert_eq!(y.summary().pool, 100);
    let id = y.propose_payment(&Category::Meals, &100, &hash);
    y.object(&a, &id);
    assert_eq!(y.claim_refund(&a), 100);
    assert_eq!(bank.balance(&a), 100);
    assert_eq!(bank.balance(&c.operator), 100);
}
