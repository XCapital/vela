//! Both the CLI and the tests load the deployed build, never a native mock.
pub mod delivery {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/vela_delivery.wasm");
}

use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, Ledger},
    token, Address, Env,
};

pub const UNIT: i128 = 10_000_000;
pub const NOW: u64 = 1_798_000_000;
pub const ID: u64 = 1;
pub struct Host {
    pub e: Env,
    pub base: Address,
    pub quote: Address,
    pub writer: Address,
    pub buyer: Address,
    pub vault: Address,
    pub initial_base: i128,
    pub initial_quote: i128,
}

impl Host {
    pub fn new(qty: i128, strike: i128, premium: i128) -> Self {
        Self::with_wasm(qty, strike, premium, delivery::WASM)
    }
    pub fn with_wasm(qty: i128, strike: i128, premium: i128, wasm: &[u8]) -> Self {
        let mut e = Env::default();
        e.set_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        e.mock_all_auths();
        e.ledger().set_timestamp(NOW);
        let asset = || {
            let sac = e.register_stellar_asset_contract_v2(Address::generate(&e));
            {
                use soroban_sdk::testutils::IssuerFlags;
                sac.issuer().set_flag(IssuerFlags::RevocableFlag);
                sac.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
            }
            sac.address()
        };
        let base = asset();
        let quote = asset();
        let writer = Address::generate(&e);
        let buyer = Address::generate(&e);
        let vault = e.register(wasm, (&base, &quote));
        let initial_base = 10.max(qty);
        let initial_quote = 2000.max(strike + premium);
        let host = Self {
            e,
            base,
            quote,
            writer,
            buyer,
            vault,
            initial_base,
            initial_quote,
        };
        for who in [&host.writer, &host.buyer] {
            host.issuer(&host.base).mint(who, &(initial_base * UNIT));
            host.issuer(&host.quote).mint(who, &(initial_quote * UNIT));
        }
        host
    }
    pub fn client(&self) -> delivery::Client<'_> {
        delivery::Client::new(&self.e, &self.vault)
    }
    pub fn issuer(&self, asset: &Address) -> token::StellarAssetClient<'_> {
        token::StellarAssetClient::new(&self.e, asset)
    }
    pub fn balance(&self, asset: &Address, who: &Address) -> i128 {
        token::Client::new(&self.e, asset).balance(who)
    }
    pub fn conserved(&self) {
        let reserved = self.client().reserves();
        assert_eq!(self.balance(&self.base, &self.vault), reserved.base);
        assert_eq!(self.balance(&self.quote, &self.vault), reserved.quote);
        for (asset, initial) in [
            (&self.base, self.initial_base),
            (&self.quote, self.initial_quote),
        ] {
            let sum = self.balance(asset, &self.writer)
                + self.balance(asset, &self.buyer)
                + self.balance(asset, &self.vault);
            assert_eq!(sum, initial * UNIT * 2);
        }
    }
}

#[cfg(test)]
mod tests;

pub mod controlled {
    soroban_sdk::contractimport!(file = "../target/consent/vela_delivery.wasm");
}
#[cfg(test)]
mod consent;
