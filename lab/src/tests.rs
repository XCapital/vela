use super::*;
use protocol::{Error, Status};
use soroban_sdk::{vec as list, Vec as SdkVec};

const END: u64 = NOW + 600;
const STRIKE: i128 = 120 * SCALE;
const PREMIUM: i128 = 4 * SCALE;

fn opened(put: bool) -> World {
    let w = World::new(1, 120, 4);
    w.contract()
        .write(&w.writer, &ID, &put, &SCALE, &STRIKE, &PREMIUM, &END);
    w
}

fn sold(put: bool) -> World {
    let w = opened(put);
    w.contract().buy(&ID, &w.buyer, &PREMIUM);
    w
}

#[test]
fn covered_call_settles_once_before_expiration() {
    let w = sold(false);
    let c = w.contract();
    assert_eq!(w.step("buy")["vault"], json!({"base":1,"vusd":0}));
    w.env.ledger().set_timestamp(END - 1);
    c.exercise(&ID, &w.buyer);
    let after = w.step("summary");
    assert_eq!(after["delta"]["buyer"], json!({"base":1,"vusd":-124}));
    assert_eq!(after["status"], "Exercised");
    assert_eq!(c.try_exercise(&ID, &w.buyer), Err(Ok(Error::NotSold)));
    assert_eq!(c.try_buy(&ID, &w.other, &PREMIUM), Err(Ok(Error::NotOpen)));
    w.env.ledger().set_timestamp(END);
    assert_eq!(c.try_reclaim(&ID), Err(Ok(Error::NotOpen)));
    assert_eq!(w.step("summary"), after);
}

#[test]
fn cash_secured_put_delivers_the_full_lot() {
    let w = sold(true);
    assert_eq!(w.step("buy")["vault"], json!({"base":0,"vusd":120}));
    w.contract().exercise(&ID, &w.buyer);
    let after = w.step("exercise");
    assert_eq!(after["delta"]["buyer"], json!({"base":-1,"vusd":116}));
    assert_eq!(after["delta"]["writer"], json!({"base":1,"vusd":-116}));
    assert_eq!(after["vault"], json!({"base":0,"vusd":0}));
}

#[test]
fn premium_cap_and_ineligible_parties() {
    let w = opened(false);
    let c = w.contract();
    let before = w.step("check");
    assert_eq!(
        c.try_buy(&ID, &w.buyer, &(PREMIUM - 1)),
        Err(Ok(Error::MaxPremium))
    );
    assert_eq!(
        c.try_buy(&ID, &w.writer, &PREMIUM),
        Err(Ok(Error::WrongParty))
    );
    assert_eq!(c.try_cancel(&ID, &w.buyer), Err(Ok(Error::WrongParty)));
    assert_eq!(before, w.step("check"));
    c.buy(&ID, &w.buyer, &(PREMIUM + 1));
    assert_eq!(w.balance(&w.quote, &w.buyer), w.start_quote - 4);
    assert_eq!(c.try_buy(&ID, &w.other, &PREMIUM), Err(Ok(Error::NotOpen)));
    assert_eq!(c.try_cancel(&ID, &w.writer), Err(Ok(Error::NotOpen)));
    assert_eq!(c.try_exercise(&ID, &w.other), Err(Ok(Error::WrongParty)));
}

#[test]
fn expiry_is_exclusive_and_reclaim_cannot_redirect() {
    for put in [false, true] {
        let w = sold(put);
        let c = w.contract();
        assert_eq!(c.try_reclaim(&ID), Err(Ok(Error::NotExpired)));
        w.env.ledger().set_timestamp(END);
        assert_eq!(c.try_exercise(&ID, &w.buyer), Err(Ok(Error::Expired)));
        assert_eq!(
            c.try_transfer(&ID, &w.buyer, &w.other),
            Err(Ok(Error::Expired))
        );
        assert_eq!(
            c.try_buyback(&ID, &w.buyer, &PREMIUM),
            Err(Ok(Error::Expired))
        );
        // A caller can release collateral only to the recorded writer.
        c.set_auths(&[]).reclaim(&ID);
        assert_eq!(c.read(&ID).status, Status::Expired);
        assert_eq!(
            w.step("done")["delta"]["writer"],
            json!({"base":0,"vusd":4})
        );
        assert_eq!(c.try_reclaim(&ID), Err(Ok(Error::NotOpen)));
    }
}

#[test]
fn unsold_expiry_returns_every_unit() {
    let w = opened(false);
    let c = w.contract();
    w.env.ledger().set_timestamp(END);
    assert_eq!(c.try_buy(&ID, &w.buyer, &PREMIUM), Err(Ok(Error::Expired)));
    c.reclaim(&ID);
    assert_eq!(
        w.step("done")["delta"]["writer"],
        json!({"base":0,"vusd":0})
    );
}

#[test]
fn cancel_is_terminal_and_prevents_id_reuse() {
    let w = opened(true);
    let c = w.contract();
    c.cancel(&ID, &w.writer);
    assert_eq!(
        w.step("done")["delta"]["writer"],
        json!({"base":0,"vusd":0})
    );
    assert_eq!(c.read(&ID).status, Status::Cancelled);
    assert_eq!(
        c.try_write(&w.other, &ID, &false, &SCALE, &STRIKE, &PREMIUM, &END),
        Err(Ok(Error::Duplicate))
    );
    assert_eq!(c.try_cancel(&ID, &w.writer), Err(Ok(Error::NotOpen)));
}

#[test]
fn assignment_invalidates_old_right() {
    let w = sold(false);
    let c = w.contract();
    assert_eq!(
        c.try_transfer(&ID, &w.buyer, &w.writer),
        Err(Ok(Error::WrongParty))
    );
    c.transfer(&ID, &w.buyer, &w.other);
    assert_eq!(c.try_exercise(&ID, &w.buyer), Err(Ok(Error::WrongParty)));
    c.exercise(&ID, &w.other);
    let after = w.step("done");
    assert_eq!(after["delta"]["other"], json!({"base":1,"vusd":-120}));
    assert_eq!(after["delta"]["buyer"], json!({"base":0,"vusd":-4}));
}

#[test]
fn bilateral_exit_closes_and_returns_cover() {
    let w = sold(true);
    let c = w.contract();
    assert_eq!(
        c.try_buyback(&ID, &w.buyer, &0),
        Err(Ok(Error::InvalidTerms))
    );
    c.buyback(&ID, &w.buyer, &(5 * SCALE));
    let signers = w.env.auths();
    assert!(signers.iter().any(|(a, _)| a == &w.writer));
    assert!(signers.iter().any(|(a, _)| a == &w.buyer));
    let after = w.step("buyback");
    assert_eq!(after["status"], "BoughtBack");
    assert_eq!(after["delta"]["buyer"], json!({"base":0,"vusd":1}));
    assert_eq!(after["vault"], json!({"base":0,"vusd":0}));
    assert_eq!(c.try_exercise(&ID, &w.buyer), Err(Ok(Error::NotSold)));
}

#[test]
fn malformed_terms_cannot_lock_assets() {
    let w = World::new(1, 120, 4);
    let c = w.contract();
    for (qty, strike, premium, end) in [
        (0, STRIKE, PREMIUM, END),
        (SCALE, -1, PREMIUM, END),
        (SCALE, STRIKE, 0, END),
        (SCALE, STRIKE, PREMIUM, NOW),
        (SCALE, STRIKE, PREMIUM, NOW + 30 * 86400 + 1),
    ] {
        assert_eq!(
            c.try_write(&w.writer, &ID, &false, &qty, &strike, &premium, &end),
            Err(Ok(Error::InvalidTerms))
        );
    }
    assert_eq!(c.try_read(&ID), Err(Ok(Error::Missing)));
    assert_eq!(w.balance(&w.base, &w.vault), 0);
    assert_eq!(w.balance(&w.quote, &w.vault), 0);
}

#[test]
fn failed_funding_and_premium_leave_ticket_unchanged() {
    let w = World::new(1, 120, 4);
    let c = w.contract();
    let excessive = (w.start_quote + 1) * SCALE;
    assert!(c
        .try_write(&w.writer, &ID, &true, &SCALE, &excessive, &PREMIUM, &END)
        .is_err());
    assert_eq!(c.try_read(&ID), Err(Ok(Error::Missing)));
    c.write(&w.writer, &ID, &true, &SCALE, &STRIKE, &excessive, &END);
    let before = w.step("check");
    assert!(c.try_buy(&ID, &w.buyer, &excessive).is_err());
    assert_eq!(w.step("check"), before);
}

#[test]
fn second_leg_failure_rolls_back_first_leg_and_holder_right() {
    let w = sold(false);
    let c = w.contract();
    // Simulate issuer action by clawing back the vault's test balance. The
    // strike leg may run, but must be rolled back if delivery now fails.
    let issuer = token::StellarAssetClient::new(&w.env, &w.base);
    issuer.clawback(&w.vault, &SCALE);
    let cash = w.balance(&w.quote, &w.buyer);
    let writer_cash = w.balance(&w.quote, &w.writer);
    assert!(c.try_exercise(&ID, &w.buyer).is_err());
    assert_eq!(w.balance(&w.quote, &w.buyer), cash);
    assert_eq!(w.balance(&w.quote, &w.writer), writer_cash);
    assert_eq!(c.read(&ID).status, Status::Sold);
    issuer.mint(&w.vault, &SCALE);
    c.exercise(&ID, &w.buyer);
    assert_eq!(c.read(&ID).status, Status::Exercised);
}

#[test]
fn unsigned_attempts_cannot_move_funds() {
    let w = opened(true);
    let c = w.contract();
    assert!(c.set_auths(&[]).try_buy(&ID, &w.buyer, &PREMIUM).is_err());
    assert!(c.set_auths(&[]).try_cancel(&ID, &w.writer).is_err());
    assert!(c
        .set_auths(&[])
        .try_write(&w.writer, &2, &false, &SCALE, &STRIKE, &PREMIUM, &END)
        .is_err());
    c.mock_all_auths().buy(&ID, &w.buyer, &PREMIUM);
    assert!(c.set_auths(&[]).try_exercise(&ID, &w.buyer).is_err());
    assert!(c
        .set_auths(&[])
        .try_transfer(&ID, &w.buyer, &w.other)
        .is_err());
    assert!(c
        .set_auths(&[])
        .try_buyback(&ID, &w.buyer, &PREMIUM)
        .is_err());
    assert_eq!(c.read(&ID).status, Status::Sold);
}

#[test]
fn quote_search_filters_mismatches_and_uses_stable_tiebreak() {
    let w = opened(false);
    let c = w.contract();
    let ids = list![&w.env, 7, 6, 5, 4, 3, 2, 1, 99];
    for (id, put, qty, strike, price, end) in [
        (2, true, SCALE, STRIKE, 1, END),
        (3, false, SCALE + 1, STRIKE, 1, END),
        (4, false, SCALE, STRIKE + 1, 1, END),
        (5, false, SCALE, STRIKE, 1, END + 1),
        (6, false, SCALE, STRIKE, 3 * SCALE, END),
        (7, false, SCALE, STRIKE, 3 * SCALE, END),
    ] {
        c.write(&w.writer, &id, &put, &qty, &strike, &price, &end);
    }
    let best = || c.best(&ids, &false, &SCALE, &STRIKE, &END).id;
    assert_eq!(best(), 6);
    c.cancel(&6, &w.writer);
    assert_eq!(best(), 7);
    c.buy(&7, &w.buyer, &PREMIUM);
    assert_eq!(best(), 1);
    w.env.ledger().set_timestamp(END);
    assert_eq!(
        c.try_best(&ids, &false, &SCALE, &STRIKE, &END),
        Err(Ok(Error::NoLiquidity))
    );
    let too_many = SdkVec::from_slice(&w.env, &[1u64; 17]);
    assert_eq!(
        c.try_best(&too_many, &false, &SCALE, &STRIKE, &END),
        Err(Ok(Error::TooManyQuotes))
    );
}

#[test]
fn mixed_inventory_reconciles_every_remaining_lot() {
    let w = World::new(50, 1000, 4);
    let c = w.contract();
    let (mut base, mut quote) = (0, 0);
    for id in 1..=16 {
        let put = id % 2 == 0;
        c.write(&w.writer, &id, &put, &SCALE, &STRIKE, &PREMIUM, &END);
        if put {
            quote += 120
        } else {
            base += 1
        }
        if id % 5 == 0 {
            c.cancel(&id, &w.writer);
        } else {
            c.buy(&id, &w.buyer, &PREMIUM);
            if id % 3 == 0 {
                c.exercise(&id, &w.buyer)
            } else {
                continue;
            }
        }
        if put {
            quote -= 120
        } else {
            base -= 1
        }
        assert_eq!(w.balance(&w.base, &w.vault), base);
        assert_eq!(w.balance(&w.quote, &w.vault), quote);
    }
    w.env.ledger().set_timestamp(END);
    for id in 1..=16 {
        if c.read(&id).status == Status::Sold {
            c.reclaim(&id)
        }
    }
    assert_eq!(w.balance(&w.base, &w.vault), 0);
    assert_eq!(w.balance(&w.quote, &w.vault), 0);
}

#[test]
fn cli_rejects_bad_inputs() {
    for bad in [
        "buy 1 120 4 exercise",
        "call 0 120 4 exercise",
        "call 1 120 4 erase",
        "put 1 -120 4 expire",
        "put 1 120 4 expire 31",
        "put 1 120 4 expire 0",
        "call 1 120 4 cancel 7 extra",
    ] {
        assert!(run(&bad
            .split_whitespace()
            .map(str::to_owned)
            .collect::<Vec<_>>())
        .is_none());
    }
}
