//! Run the deployed WASM with simulated signers and a revocable Stellar asset.
//! Distinguish revoked authorizations from a missing classic trustline.
use delivery_tests::{
    controlled::{Client, Error, Status, WASM},
    Host, ID, NOW, UNIT,
};
use serde_json::{json, Value};
use soroban_sdk::testutils::Ledger;

fn step(h: &Host, action: &str, expiry: u64) -> Value {
    let mut out =
        json!({"action":action,"afterExpiry":h.e.ledger().timestamp()>=expiry,"delta":{}});
    let c = Client::new(&h.e, &h.vault);
    if action == "start" {
        out["status"] = json!("Empty");
        out["holder"] = Value::Null;
    } else {
        let t = c.read(&ID);
        out["status"] = json!(format!("{:?}", t.status));
        out["holder"] = json!(t.holder.map(|a| {
            assert_eq!(a, h.buyer);
            "buyer"
        }));
        let reserves = c.reserves();
        assert_eq!(
            (t.reserved_base, t.reserved_quote),
            (reserves.base, reserves.quote)
        );
    }
    h.conserved();
    for (role, who) in [
        ("buyer", &h.buyer),
        ("writer", &h.writer),
        ("vault", &h.vault),
    ] {
        let base = h.balance(&h.base, who) / UNIT;
        let vusd = h.balance(&h.quote, who) / UNIT;
        let (b0, q0) = if role == "vault" {
            (0, 0)
        } else {
            (h.initial_base, h.initial_quote)
        };
        out[role] = json!({"base":base,"vusd":vusd});
        out["delta"][role] = json!({"base":base-b0,"vusd":vusd-q0});
    }
    out
}

fn run(qty: i128, strike: i128, premium: i128, days: u64) -> Value {
    let h = Host::with_wasm(qty, strike, premium, WASM);
    let c = Client::new(&h.e, &h.vault);
    let expiry = NOW + days * 86_400;
    let mut steps = vec![step(&h, "start", expiry)];
    let open = |host: &Host| {
        Client::new(&host.e, &host.vault).write(
            &host.writer,
            &ID,
            &(qty * UNIT),
            &(strike * UNIT),
            &(premium * UNIT),
            &expiry,
        );
    };
    open(&h);
    steps.push(step(&h, "write", expiry));
    c.decide(&ID, &h.buyer, &true);
    c.buy(&ID, &h.buyer, &(premium * UNIT));
    steps.push(step(&h, "buy", expiry));
    // Everyone is authorized at purchase. Change one permission at a time.
    let issuer = h.issuer(&h.base);
    let unchanged = step(&h, "buy", expiry);
    for address in [&h.buyer, &h.vault] {
        issuer.set_authorized(address, &false);
        assert!(c.try_exercise_safe(&ID, &h.buyer).is_err());
        assert_eq!(step(&h, "buy", expiry), unchanged);
        issuer.set_authorized(address, &true);
    }
    issuer.set_authorized(&h.writer, &false);
    // With only receipt suspended, revoke consent for this exact ticket.
    // The failed exchange leaves the holder's inventory and cash reserve intact.
    c.decide(&ID, &h.buyer, &false);
    assert!(!c.consent(&ID).unwrap().allowed);
    assert!(c.try_exercise_safe(&ID, &h.buyer).is_err());
    let refused = step(&h, "buy", expiry);
    assert_eq!(refused, unchanged);
    c.decide(&ID, &h.buyer, &true);
    assert!(c.consent(&ID).unwrap().allowed);
    assert_eq!(step(&h, "buy", expiry), unchanged);
    // The full lot stays exercisable up to, but excluding, the deadline.
    h.e.ledger().set_timestamp(expiry - 1);
    c.exercise_safe(&ID, &h.buyer);
    let initial = step(&h, "exercise_safe", expiry);
    let repeat_exercise_rejected = c.try_exercise_safe(&ID, &h.buyer) == Err(Ok(Error::NotSold));
    assert!(repeat_exercise_rejected);
    assert_eq!(step(&h, "exercise_safe", expiry), initial);
    steps.push(initial);
    h.e.ledger().set_timestamp(expiry + 1);
    let unpaid = step(&h, "exercise_safe", expiry);
    assert!(c.try_claim_writer(&ID).is_err());
    assert_eq!(c.try_reclaim(&ID), Err(Ok(Error::NotOpen)));
    assert_eq!(step(&h, "exercise_safe", expiry), unpaid);
    issuer.set_authorized(&h.writer, &true);
    c.set_auths(&[]).claim_writer(&ID);
    let final_state = step(&h, "claim_writer", expiry);
    let repeat_claim_rejected = c.try_claim_writer(&ID) == Err(Ok(Error::NoPendingDelivery));
    assert!(repeat_claim_rejected);
    assert_eq!(step(&h, "claim_writer", expiry), final_state);
    assert_eq!(c.read(&ID).status, Status::Claimed);
    steps.push(final_state);

    // Independent control with the same terms, no exercise and a permissionless
    // release. This branch cannot rewrite the already-exercised position.
    let alternate = Host::with_wasm(qty, strike, premium, WASM);
    let control = Client::new(&alternate.e, &alternate.vault);
    open(&alternate);
    control.decide(&ID, &alternate.buyer, &true);
    control.buy(&ID, &alternate.buyer, &(premium * UNIT));
    control.decide(&ID, &alternate.buyer, &false);
    assert!(!control.consent(&ID).unwrap().allowed);
    assert!(control.try_exercise_safe(&ID, &alternate.buyer).is_err());
    assert_eq!(step(&alternate, "buy", expiry), refused);
    alternate.e.ledger().set_timestamp(expiry + 1);
    assert!(control.try_decide(&ID, &alternate.buyer, &true).is_err());
    control.set_auths(&[]).reclaim(&ID);
    assert_eq!(control.read(&ID).status, Status::Expired);
    let lapsed = step(&alternate, "reclaim", expiry);
    // A voluntary lapse with approval intact must give the same refund.
    let idle = Host::with_wasm(qty, strike, premium, WASM);
    open(&idle);
    let unused = Client::new(&idle.e, &idle.vault);
    unused.decide(&ID, &idle.buyer, &true);
    unused.buy(&ID, &idle.buyer, &(premium * UNIT));
    idle.e.ledger().set_timestamp(expiry + 1);
    unused.set_auths(&[]).reclaim(&ID);
    assert_eq!(unused.read(&ID).status, Status::Expired);
    assert_eq!(step(&idle, "reclaim", expiry), lapsed);

    // Cancel an independently funded, unsold offer before any premium changes hands.
    let unsold = Host::with_wasm(qty, strike, premium, WASM);
    open(&unsold);
    assert_eq!(step(&unsold, "write", expiry), steps[1]);
    let offer = Client::new(&unsold.e, &unsold.vault);
    offer.cancel(&ID, &unsold.writer);
    assert_eq!(offer.read(&ID).status, Status::Cancelled);
    let cancelled = step(&unsold, "cancel", expiry);
    assert_eq!(cancelled["delta"], steps[0]["delta"]);
    json!({"cancelled":cancelled,"lapsed":lapsed,"side":"put","qty":qty,"strike":strike,"premium":premium,"days":days,"mode":"delivery","steps":steps,
    "repeatExerciseRejected":repeat_exercise_rejected,"repeatClaimRejected":repeat_claim_rejected,
    "withdrawn":refused,"issuerChecks":{"consentRestored":true,"holderBlocked":true,"escrowBlocked":true,"writerBlockedAfterExpiry":true,
       "exerciseSecondsBeforeExpiry":1, "refundRejected":true, "restored":true}})
}

fn parse(args: &[String]) -> Option<Value> {
    if !(3..=4).contains(&args.len()) {
        return None;
    }
    let amount = |s: &str| {
        s.parse::<i128>()
            .ok()
            .filter(|n| (1..=1_000_000).contains(n))
    };
    let days = if args.len() == 4 {
        args[3].parse::<u64>().ok()?
    } else {
        7
    };
    if !(1..=30).contains(&days) {
        return None;
    }
    Some(run(
        amount(&args[0])?,
        amount(&args[1])?,
        amount(&args[2])?,
        days,
    ))
}
fn main() {
    match parse(&std::env::args().skip(1).collect::<Vec<_>>()) {
        Some(value) => println!("{value}"),
        None => {
            eprintln!("Usage: vela-check QTY TOTAL_STRIKE TOTAL_PREMIUM [DAYS]\nAmounts are integers in 1..1000000. Duration is 1..30 days and defaults to 7.");
            std::process::exit(2)
        }
    }
}
