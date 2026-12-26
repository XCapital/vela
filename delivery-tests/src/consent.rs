use super::{controlled::*, *};
const END: u64 = NOW + 600;

fn fixture() -> Host {
    let h = Host::with_wasm(1, 120, 4, WASM);
    Client::new(&h.e, &h.vault).write(&h.writer, &ID, &UNIT, &(120 * UNIT), &(4 * UNIT), &END);
    h
}
#[test]
fn no_admin_no_premium_and_consent_is_ticket_specific() {
    let h = fixture();
    let c = Client::new(&h.e, &h.vault);
    assert!(c.try_buy(&ID, &h.buyer, &(4 * UNIT)).is_err());
    assert!(c.set_auths(&[]).try_decide(&ID, &h.buyer, &true).is_err());
    c.mock_all_auths().decide(&ID, &h.buyer, &true);
    let other = Address::generate(&h.e);
    h.issuer(&h.quote).mint(&other, &(6 * UNIT));
    assert!(c.try_buy(&ID, &other, &(4 * UNIT)).is_err());
    c.write(&h.writer, &2, &UNIT, &(120 * UNIT), &(4 * UNIT), &END);
    assert!(c.try_buy(&2, &h.buyer, &(4 * UNIT)).is_err());
    assert_eq!(h.balance(&h.quote, &h.buyer), 2000 * UNIT);
    assert_eq!(c.reserves().quote, 240 * UNIT);
    c.buy(&ID, &h.buyer, &(4 * UNIT));
    assert!(c.try_decide(&ID, &other, &true).is_err());
    assert_eq!(c.consent(&ID).unwrap().buyer, h.buyer);
}
#[test]
fn policy_stop_before_transfer_then_approved_custody_and_fixed_claim() {
    let h = fixture();
    let c = Client::new(&h.e, &h.vault);
    let issuer = h.issuer(&h.base);
    c.decide(&ID, &h.buyer, &true);
    c.buy(&ID, &h.buyer, &(4 * UNIT));
    issuer.set_authorized(&h.writer, &false);
    c.decide(&ID, &h.buyer, &false);
    assert!(c.try_exercise_safe(&ID, &h.buyer).is_err());
    assert_eq!(c.read(&ID).status, Status::Sold);
    assert_eq!(h.balance(&h.base, &h.buyer), 10 * UNIT);
    assert_eq!(h.balance(&h.quote, &h.buyer), 1996 * UNIT);
    h.conserved();
    c.decide(&ID, &h.buyer, &true);
    issuer.set_authorized(&h.buyer, &false);
    assert!(c.try_exercise_safe(&ID, &h.buyer).is_err());
    issuer.set_authorized(&h.buyer, &true);
    h.e.ledger().set_timestamp(END - 1);
    c.exercise_safe(&ID, &h.buyer);
    assert!(c.try_decide(&ID, &h.buyer, &false).is_err());
    assert!(c.try_claim_writer(&ID).is_err());
    h.e.ledger().set_timestamp(END + 1);
    assert!(c.try_reclaim(&ID).is_err());
    assert_eq!(c.reserves().base, UNIT);
    issuer.set_authorized(&h.writer, &true);
    c.set_auths(&[]).claim_writer(&ID);
    assert!(c.try_claim_writer(&ID).is_err());
    h.conserved();
}
#[test]
fn replaced_admin_invalidates_prior_decision_and_lapse_refunds_writer() {
    let h = fixture();
    let c = Client::new(&h.e, &h.vault);
    let issuer = h.issuer(&h.base);
    c.decide(&ID, &h.buyer, &true);
    c.buy(&ID, &h.buyer, &(4 * UNIT));
    issuer.set_admin(&Address::generate(&h.e));
    assert!(c.try_exercise_safe(&ID, &h.buyer).is_err());
    h.e.ledger().set_timestamp(END);
    assert!(c.try_decide(&ID, &h.buyer, &true).is_err());
    c.reclaim(&ID);
    assert_eq!(h.balance(&h.quote, &h.buyer), 1996 * UNIT);
    assert_eq!(h.balance(&h.quote, &h.writer), 2004 * UNIT);
    h.conserved();
}
