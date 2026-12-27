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

#[test]
fn approval_cannot_charge_or_settle_against_a_short_cash_reserve() {
    let h = fixture();
    let c = Client::new(&h.e, &h.vault);
    let cash = h.issuer(&h.quote);
    c.decide(&ID, &h.buyer, &true);
    cash.clawback(&h.vault, &UNIT);
    assert_eq!(
        c.try_buy(&ID, &h.buyer, &(4 * UNIT)),
        Err(Ok(Error::ReserveDeficit))
    );
    assert_eq!(c.read(&ID).status, Status::Open);
    assert_eq!(h.balance(&h.quote, &h.buyer), 2000 * UNIT);
    assert_eq!(h.balance(&h.quote, &h.writer), 1880 * UNIT);
    cash.mint(&h.vault, &UNIT);
    c.buy(&ID, &h.buyer, &(4 * UNIT));

    // The failed payment must roll back the buyer's transfer into custody.
    cash.clawback(&h.vault, &UNIT);
    assert!(c.try_exercise_safe(&ID, &h.buyer).is_err());
    assert_eq!(c.read(&ID).status, Status::Sold);
    assert_eq!(h.balance(&h.base, &h.buyer), 10 * UNIT);
    assert_eq!(h.balance(&h.quote, &h.buyer), 1996 * UNIT);
    assert_eq!(h.balance(&h.base, &h.vault), 0);
    assert_eq!(h.balance(&h.quote, &h.vault), 119 * UNIT);
    assert_eq!((c.reserves().base, c.reserves().quote), (0, 120 * UNIT));
    cash.mint(&h.vault, &UNIT);
    c.exercise_safe(&ID, &h.buyer);
    c.claim_writer(&ID);
    assert_eq!(h.balance(&h.quote, &h.buyer), 2116 * UNIT);
    h.conserved();
}

#[test]
fn two_approved_writers_cannot_draw_on_each_others_lots_after_clawback() {
    let h = fixture();
    let c = Client::new(&h.e, &h.vault);
    let other = Address::generate(&h.e);
    h.issuer(&h.quote).mint(&other, &(240 * UNIT));
    c.write(&other, &2, &(2 * UNIT), &(240 * UNIT), &(8 * UNIT), &END);
    for id in [ID, 2] {
        c.decide(&id, &h.buyer, &true);
        c.buy(&id, &h.buyer, &(8 * UNIT));
        c.exercise_safe(&id, &h.buyer);
    }
    let asset = h.issuer(&h.base);
    asset.clawback(&h.vault, &UNIT);
    h.e.ledger().set_timestamp(END + 1);
    // The remaining balance could cover either claim in isolation. Paying
    // either writer would leave the other ticket underfunded.
    for id in [ID, 2] {
        assert_eq!(c.try_claim_writer(&id), Err(Ok(Error::ReserveDeficit)));
        assert_eq!(c.read(&id).status, Status::DeliveryPending);
        assert_eq!(h.balance(&h.base, &h.vault), 2 * UNIT);
        assert_eq!(c.reserves().base, 3 * UNIT);
    }
    assert_eq!(h.balance(&h.base, &h.writer), 10 * UNIT);
    assert_eq!(h.balance(&h.base, &other), 0);

    // In this fixture the issuer replaces the missing unit. Vela cannot
    // compel a real issuer to restore the balance or authorize collection.
    asset.mint(&h.vault, &UNIT);
    asset.set_authorized(&h.writer, &false);
    c.set_auths(&[]).claim_writer(&2);
    assert_eq!(h.balance(&h.base, &other), 2 * UNIT);
    assert_eq!(c.reserves().base, UNIT);
    assert!(c.try_claim_writer(&ID).is_err());
    assert_eq!(c.read(&ID).reserved_base, UNIT);
    asset.set_authorized(&h.writer, &true);
    c.set_auths(&[]).claim_writer(&ID);
    assert_eq!(h.balance(&h.base, &h.writer), 11 * UNIT);
    assert_eq!(h.balance(&h.base, &h.vault), 0);
    assert_eq!((c.reserves().base, c.reserves().quote), (0, 0));
    assert_eq!(c.try_claim_writer(&2), Err(Ok(Error::NoPendingDelivery)));
}
