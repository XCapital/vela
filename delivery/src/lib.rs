#![no_std]
//! A cash-secured put. Exercise always deposits the lot for the writer.
//! The holder's settlement does not depend on the writer being able to receive
//! the underlying. The subsequent release has no expiry or arbitrary recipient.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, symbol_short, token,
    Address, Env,
};

const TERM: u64 = 30 * 86_400;
const TARGET: u32 = 1_200_000;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidTerms = 1,
    Duplicate = 2,
    Missing = 3,
    NotOpen = 4,
    NotSold = 5,
    Expired = 6,
    NotExpired = 7,
    MaxPremium = 8,
    WrongParty = 9,
    NoPendingDelivery = 10,
    ReserveDeficit = 11,
}

#[contracttype]
#[derive(Clone)]
pub struct Pair {
    pub base: Address,
    pub quote: Address,
}

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Open,
    Sold,
    DeliveryPending,
    Claimed,
    Expired,
    Cancelled,
}

#[contracttype]
#[derive(Clone)]
pub struct Ticket {
    pub id: u64,
    pub writer: Address,
    pub holder: Option<Address>,
    pub qty: i128,
    pub strike: i128,
    pub premium: i128,
    pub expiry: u64,
    pub status: Status,
    pub reserved_base: i128,
    pub reserved_quote: i128,
}

#[contracttype]
#[derive(Clone)]
pub struct Reserves {
    pub base: i128,
    pub quote: i128,
}

#[contractevent(topics=["delivery"],sparse=false)]
pub struct Delivery {
    #[topic]
    pub id: u64,
    #[topic]
    pub status: Status,
    pub writer: Address,
    pub holder: Option<Address>,
    pub qty: i128,
    pub strike: i128,
    pub premium: i128,
    pub expiry: u64,
    pub reserved_base: i128,
    pub reserved_quote: i128,
}

fn pair(e: &Env) -> Pair {
    e.storage()
        .instance()
        .get(&symbol_short!("assets"))
        .unwrap()
}
fn totals(e: &Env) -> Reserves {
    e.storage()
        .instance()
        .get(&symbol_short!("totals"))
        .unwrap()
}
fn ticket(e: &Env, id: u64) -> Result<Ticket, Error> {
    e.storage().persistent().get(&id).ok_or(Error::Missing)
}
fn live(e: &Env, t: &Ticket) -> Result<(), Error> {
    if e.ledger().timestamp() >= t.expiry {
        return Err(Error::Expired);
    }
    Ok(())
}
fn send(e: &Env, asset: &Address, from: &Address, to: &Address, amount: i128) {
    token::Client::new(e, asset).transfer(from, to, &amount)
}

fn refresh(e: &Env, id: u64) {
    // Ledger TTL and Unix expiry are independent. Refreshing a record does
    // not extend the exercise window. Archived data needs network restoration.
    let ttl = TARGET.min(e.storage().max_ttl());
    e.storage().instance().extend_ttl(ttl / 2, ttl);
    e.storage().persistent().extend_ttl(&id, ttl / 2, ttl);
}

fn save(e: &Env, t: Ticket) {
    let id = t.id;
    e.storage().persistent().set(&id, &t);
    if t.status == Status::Open || t.status == Status::DeliveryPending {
        refresh(e, id)
    }
    Delivery {
        id,
        status: t.status,
        writer: t.writer,
        holder: t.holder,
        qty: t.qty,
        strike: t.strike,
        premium: t.premium,
        expiry: t.expiry,
        reserved_base: t.reserved_base,
        reserved_quote: t.reserved_quote,
    }
    .publish(e);
}

// Aggregate liabilities survive the archival of individual tickets. A transfer
// is never allowed to leave another lot partially funded. A deficit in one asset
// does not block unrelated operations in the other asset.
fn change_reserve(e: &Env, base: bool, change: i128) -> Result<(), Error> {
    let mut r = totals(e);
    let p = pair(e);
    let (due, asset) = if base {
        (&mut r.base, p.base)
    } else {
        (&mut r.quote, p.quote)
    };
    *due = due.checked_add(change).ok_or(Error::ReserveDeficit)?;
    if *due < 0 || token::Client::new(e, &asset).balance(&e.current_contract_address()) < *due {
        return Err(Error::ReserveDeficit);
    }
    e.storage().instance().set(&symbol_short!("totals"), &r);
    Ok(())
}

fn refund(e: &Env, mut t: Ticket, state: Status) -> Result<(), Error> {
    send(
        e,
        &pair(e).quote,
        &e.current_contract_address(),
        &t.writer,
        t.reserved_quote,
    );
    change_reserve(e, false, -t.reserved_quote)?;
    t.reserved_quote = 0;
    t.status = state;
    save(e, t);
    Ok(())
}

#[contract]
pub struct VelaDelivery;

#[contractimpl]
impl VelaDelivery {
    pub fn __constructor(e: Env, base: Address, quote: Address) -> Result<(), Error> {
        if base == quote {
            return Err(Error::InvalidTerms);
        }
        let store = e.storage().instance();
        store.set(&symbol_short!("assets"), &Pair { base, quote });
        store.set(&symbol_short!("totals"), &Reserves { base: 0, quote: 0 });
        Ok(())
    }

    pub fn assets(e: Env) -> Pair {
        pair(&e)
    }
    pub fn reserves(e: Env) -> Reserves {
        totals(&e)
    }
    pub fn read(e: Env, id: u64) -> Result<Ticket, Error> {
        ticket(&e, id)
    }
    pub fn keep_alive(e: Env, id: u64) -> Result<(), Error> {
        ticket(&e, id)?;
        refresh(&e, id);
        Ok(())
    }

    /// The strike and premium are total amounts in seven-decimal base units.
    pub fn write(
        e: Env,
        writer: Address,
        id: u64,
        qty: i128,
        strike: i128,
        premium: i128,
        expiry: u64,
    ) -> Result<(), Error> {
        writer.require_auth();
        let now = e.ledger().timestamp();
        let vault = e.current_contract_address();
        if writer == vault
            || qty <= 0
            || strike <= 0
            || premium <= 0
            || expiry <= now
            || expiry - now > TERM
        {
            return Err(Error::InvalidTerms);
        }
        if e.storage().persistent().has(&id) {
            return Err(Error::Duplicate);
        }
        send(&e, &pair(&e).quote, &writer, &vault, strike);
        change_reserve(&e, false, strike)?;
        save(
            &e,
            Ticket {
                id,
                writer,
                holder: None,
                qty,
                strike,
                premium,
                expiry,
                status: Status::Open,
                reserved_base: 0,
                reserved_quote: strike,
            },
        );
        Ok(())
    }

    pub fn buy(e: Env, id: u64, buyer: Address, max_premium: i128) -> Result<(), Error> {
        buyer.require_auth();
        let mut t = ticket(&e, id)?;
        if t.status != Status::Open {
            return Err(Error::NotOpen);
        }
        live(&e, &t)?;
        if buyer == t.writer || buyer == e.current_contract_address() {
            return Err(Error::WrongParty);
        }
        if t.premium > max_premium {
            return Err(Error::MaxPremium);
        }
        #[cfg(feature = "consent")]
        check_consent(&e, &t, &buyer);
        // A deficit at purchase time must not charge the buyer a premium.
        change_reserve(&e, false, 0)?;
        send(&e, &pair(&e).quote, &buyer, &t.writer, t.premium);
        t.holder = Some(buyer);
        t.status = Status::Sold;
        save(&e, t);
        Ok(())
    }

    /// Atomically take delivery for the writer and pay the holder in full.
    /// No transfer to the writer, spot-price read, or exercise fee occurs here.
    pub fn exercise_safe(e: Env, id: u64, holder: Address) -> Result<(), Error> {
        holder.require_auth();
        let mut t = ticket(&e, id)?;
        if t.status != Status::Sold {
            return Err(Error::NotSold);
        }
        if t.holder.as_ref() != Some(&holder) {
            return Err(Error::WrongParty);
        }
        live(&e, &t)?;
        #[cfg(feature = "consent")]
        check_consent(&e, &t, &holder);
        let p = pair(&e);
        let vault = e.current_contract_address();
        send(&e, &p.base, &holder, &vault, t.qty);
        change_reserve(&e, true, t.qty)?;
        send(&e, &p.quote, &vault, &holder, t.strike);
        change_reserve(&e, false, -t.strike)?;
        t.reserved_base = t.qty;
        t.reserved_quote = 0;
        t.status = Status::DeliveryPending;
        save(&e, t);
        Ok(())
    }

    /// Anyone may relay the claim. A failed transfer preserves the claim.
    pub fn claim_writer(e: Env, id: u64) -> Result<(), Error> {
        let mut t = ticket(&e, id)?;
        if t.status != Status::DeliveryPending {
            return Err(Error::NoPendingDelivery);
        }
        send(
            &e,
            &pair(&e).base,
            &e.current_contract_address(),
            &t.writer,
            t.reserved_base,
        );
        change_reserve(&e, true, -t.reserved_base)?;
        t.reserved_base = 0;
        t.status = Status::Claimed;
        save(&e, t);
        Ok(())
    }

    pub fn cancel(e: Env, id: u64, writer: Address) -> Result<(), Error> {
        writer.require_auth();
        let t = ticket(&e, id)?;
        if t.writer != writer {
            return Err(Error::WrongParty);
        }
        if t.status != Status::Open {
            return Err(Error::NotOpen);
        }
        live(&e, &t)?;
        refund(&e, t, Status::Cancelled)
    }

    pub fn reclaim(e: Env, id: u64) -> Result<(), Error> {
        let t = ticket(&e, id)?;
        if t.status != Status::Open && t.status != Status::Sold {
            return Err(Error::NotOpen);
        }
        if e.ledger().timestamp() < t.expiry {
            return Err(Error::NotExpired);
        }
        refund(&e, t, Status::Expired)
    }
}

#[cfg(feature = "consent")]
include!("consent.rs");
