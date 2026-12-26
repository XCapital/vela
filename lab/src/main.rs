//! Run a fresh in-memory Soroban host for every interactive scenario.
//! Keys and signers are simulated. The option contract is the release WASM.
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::EnvTestConfig,
    testutils::{Address as _, Ledger},
    token, Address, Env,
};

mod protocol {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/vela.wasm");
}

const SCALE: i128 = 10_000_000;
const NOW: u64 = 1_798_000_000;
const ID: u64 = 1;
struct World {
    env: Env,
    base: Address,
    quote: Address,
    writer: Address,
    buyer: Address,
    other: Address,
    vault: Address,
    start_base: i128,
    start_quote: i128,
}

impl World {
    fn new(qty: i128, strike: i128, premium: i128) -> Self {
        let mut env = Env::default();
        env.set_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.mock_all_auths();
        env.ledger().set_timestamp(NOW);
        let asset = || {
            let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
            // Exercise issuer-interruption paths in the test suite only.
            #[cfg(test)]
            {
                use soroban_sdk::testutils::IssuerFlags;
                sac.issuer().set_flag(IssuerFlags::RevocableFlag);
                sac.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
            }
            sac.address()
        };
        let base = asset();
        let quote = asset();
        let writer = Address::generate(&env);
        let buyer = Address::generate(&env);
        let other = Address::generate(&env);
        let vault = env.register(protocol::WASM, (&base, &quote));
        let start_base = 10.max(qty);
        let start_quote = 2000.max(strike + premium);
        for who in [&writer, &buyer, &other] {
            token::StellarAssetClient::new(&env, &base).mint(who, &(start_base * SCALE));
            token::StellarAssetClient::new(&env, &quote).mint(who, &(start_quote * SCALE));
        }
        Self {
            env,
            base,
            quote,
            writer,
            buyer,
            other,
            vault,
            start_base,
            start_quote,
        }
    }

    fn contract(&self) -> protocol::Client<'_> {
        protocol::Client::new(&self.env, &self.vault)
    }
    fn balance(&self, asset: &Address, who: &Address) -> i128 {
        let raw = token::Client::new(&self.env, asset).balance(who);
        assert_eq!(raw % SCALE, 0);
        raw / SCALE
    }

    fn step(&self, action: &str) -> Value {
        let mut state = json!({"action":action,"delta":{}});
        if action == "start" {
            state["status"] = json!("Empty");
            state["holder"] = Value::Null;
        } else {
            let ticket = self.contract().read(&ID);
            state["status"] = json!(format!("{:?}", ticket.status));
            state["holder"] =
                json!(ticket
                    .holder
                    .map(|a| if a == self.buyer { "buyer" } else { "other" }));
        }
        let (mut supply_base, mut supply_quote) = (0, 0);
        for (role, who) in [
            ("buyer", &self.buyer),
            ("writer", &self.writer),
            ("other", &self.other),
            ("vault", &self.vault),
        ] {
            let base = self.balance(&self.base, who);
            let vusd = self.balance(&self.quote, who);
            let (initial_base, initial_quote) = if role == "vault" {
                (0, 0)
            } else {
                (self.start_base, self.start_quote)
            };
            state[role] = json!({"base":base,"vusd":vusd});
            state["delta"][role] = json!({"base":base-initial_base,"vusd":vusd-initial_quote});
            supply_base += base;
            supply_quote += vusd;
        }
        assert_eq!(
            (supply_base, supply_quote),
            (3 * self.start_base, 3 * self.start_quote)
        );
        state
    }
}

fn scenario(side: &str, qty: i128, strike: i128, premium: i128, mode: &str, days: u64) -> Value {
    let w = World::new(qty, strike, premium);
    let c = w.contract();
    let expiry = NOW + days * 86400;
    let mut steps = vec![w.step("start")];
    c.write(
        &w.writer,
        &ID,
        &(side == "put"),
        &(qty * SCALE),
        &(strike * SCALE),
        &(premium * SCALE),
        &expiry,
    );
    steps.push(w.step("write"));
    if mode == "cancel" {
        c.cancel(&ID, &w.writer);
        steps.push(w.step("cancel"));
    } else {
        c.buy(&ID, &w.buyer, &(premium * SCALE));
        steps.push(w.step("buy"));
        match mode {
            "expire" => {
                w.env.ledger().set_timestamp(expiry);
                c.reclaim(&ID);
                steps.push(w.step("reclaim"));
            }
            "buyback" => {
                c.buyback(&ID, &w.buyer, &(premium * SCALE));
                steps.push(w.step("buyback"));
            }
            "exercise" | "transfer" => {
                let holder = if mode == "transfer" {
                    c.transfer(&ID, &w.buyer, &w.other);
                    steps.push(w.step("transfer"));
                    &w.other
                } else {
                    &w.buyer
                };
                c.exercise(&ID, holder);
                steps.push(w.step("exercise"));
            }
            _ => unreachable!(),
        }
    }
    json!({"side":side,"qty":qty,"strike":strike,"premium":premium,"mode":mode,"days":days,"steps":steps})
}

fn run(args: &[String]) -> Option<Value> {
    if !(5..=6).contains(&args.len()) {
        return None;
    }
    let side = args[0].as_str();
    let mode = args[4].as_str();
    if !matches!(side, "call" | "put")
        || !matches!(
            mode,
            "exercise" | "expire" | "cancel" | "transfer" | "buyback"
        )
    {
        return None;
    }
    let amount = |s: &str| {
        s.parse::<i128>()
            .ok()
            .filter(|n| (1..=1_000_000).contains(n))
    };
    let days = if args.len() == 6 {
        args[5].parse::<u64>().ok()?
    } else {
        7
    };
    if !(1..=30).contains(&days) {
        return None;
    }
    Some(scenario(
        side,
        amount(&args[1])?,
        amount(&args[2])?,
        amount(&args[3])?,
        mode,
        days,
    ))
}

fn main() {
    match run(&std::env::args().skip(1).collect::<Vec<_>>()) {
        Some(value) => println!("{value}"),
        None => {
            eprintln!("Usage: vela-lab call|put QTY TOTAL_STRIKE TOTAL_PREMIUM exercise|expire|cancel|transfer|buyback [DAYS]\nAmounts are whole units in 1..1000000. Duration is 1..30 days and defaults to 7.");
            std::process::exit(2)
        }
    }
}

#[cfg(test)]
mod tests;
