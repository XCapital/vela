#![no_std]
//! Physically delivered options on an immutable pair of Stellar assets.
//! Each id is a single indivisible lot. Money values are *totals* in base units.
//! Every debit and state change is in one Soroban invocation.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, symbol_short, token,
    Address, Env, Vec,
};

const MAX_TERM: u64 = 30 * 86400;
const TARGET_TTL: u32 = 1_200_000;
const BOOK_LIMIT: u32 = 16;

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
    NoLiquidity = 10,
    TooManyQuotes = 11,
}

#[contracttype]
#[derive(Clone)]
pub struct Pair {
    pub base: Address,
    pub quote: Address,
}

#[contracttype]
#[derive(Clone, Copy, Eq, PartialEq)]
pub enum Status {
    Open,
    Sold,
    Exercised,
    Expired,
    Cancelled,
    BoughtBack,
}

#[contracttype]
#[derive(Clone)]
pub struct Ticket {
    pub writer: Address,
    pub id: u64,
    pub put: bool,
    pub qty: i128,
    pub strike: i128,
    pub premium: i128,
    pub expiry: u64,
    /// Last holder is retained for audit after a position is closed.
    pub holder: Option<Address>,
    pub status: Status,
}

#[contractevent(topics=["ticket"],sparse=false)]
pub struct Changed {
    #[topic]
    pub id: u64,
    #[topic]
    pub status: Status,
    pub writer: Address,
    pub holder: Option<Address>,
    pub put: bool,
    pub qty: i128,
    pub strike: i128,
    pub premium: i128,
    pub expiry: u64,
}

fn pair(e: &Env) -> Pair {
    e.storage()
        .instance()
        .get(&symbol_short!("assets"))
        .unwrap()
}

fn get(e: &Env, id: u64) -> Result<Ticket, Error> {
    e.storage().persistent().get(&id).ok_or(Error::Missing)
}

fn save(e: &Env, t: Ticket) {
    let store = e.storage().persistent();
    store.set(&t.id, &t);
    if t.status == Status::Open {
        // TTL is measured in ledgers while expiry is Unix time. Refresh the
        // instance and the new ticket. Archived keys need network restoration.
        let target = TARGET_TTL.min(e.storage().max_ttl());
        e.storage().instance().extend_ttl(target / 2, target);
        store.extend_ttl(&t.id, target / 2, target);
    }
    Changed {
        id: t.id,
        status: t.status,
        writer: t.writer,
        holder: t.holder,
        put: t.put,
        qty: t.qty,
        strike: t.strike,
        premium: t.premium,
        expiry: t.expiry,
    }
    .publish(e);
}

fn send(e: &Env, asset: &Address, from: &Address, to: &Address, amount: i128) {
    token::Client::new(e, asset).transfer(from, to, &amount)
}

fn reserve(e: &Env, t: &Ticket, from: &Address, to: &Address) {
    let p = pair(e);
    if t.put {
        send(e, &p.quote, from, to, t.strike)
    } else {
        send(e, &p.base, from, to, t.qty)
    }
}

fn live(e: &Env, t: &Ticket) -> Result<(), Error> {
    if e.ledger().timestamp() >= t.expiry {
        return Err(Error::Expired);
    }
    Ok(())
}

fn held(e: &Env, id: u64, holder: &Address) -> Result<Ticket, Error> {
    holder.require_auth();
    let t = get(e, id)?;
    if t.status != Status::Sold {
        return Err(Error::NotSold);
    }
    if t.holder.as_ref() != Some(holder) {
        return Err(Error::WrongParty);
    }
    live(e, &t)?;
    Ok(t)
}

#[contract]
pub struct Vela;

#[contractimpl]
impl Vela {
    pub fn __constructor(e: Env, base: Address, quote: Address) -> Result<(), Error> {
        if base == quote {
            return Err(Error::InvalidTerms);
        }
        e.storage()
            .instance()
            .set(&symbol_short!("assets"), &Pair { base, quote });
        Ok(())
    }

    pub fn assets(e: Env) -> Pair {
        pair(&e)
    }
    pub fn read(e: Env, id: u64) -> Result<Ticket, Error> {
        get(&e, id)
    }

    /// The writer locks the entire delivery leg before the ask can be bought.
    #[allow(clippy::too_many_arguments)]
    pub fn write(
        e: Env,
        writer: Address,
        id: u64,
        put: bool,
        qty: i128,
        strike: i128,
        premium: i128,
        expiry: u64,
    ) -> Result<(), Error> {
        writer.require_auth();
        let now = e.ledger().timestamp();
        if writer == e.current_contract_address()
            || qty <= 0
            || strike <= 0
            || premium <= 0
            || expiry <= now
            || expiry - now > MAX_TERM
        {
            return Err(Error::InvalidTerms);
        }
        if e.storage().persistent().has(&id) {
            return Err(Error::Duplicate);
        }
        let t = Ticket {
            writer,
            id,
            put,
            qty,
            strike,
            premium,
            expiry,
            holder: None,
            status: Status::Open,
        };
        reserve(&e, &t, &t.writer, &e.current_contract_address());
        save(&e, t);
        Ok(())
    }

    /// Find a single best matching lot in a caller-supplied shortlist.
    /// No assumption is made that the list represents the entire market.
    pub fn best(
        e: Env,
        ids: Vec<u64>,
        put: bool,
        qty: i128,
        strike: i128,
        expiry: u64,
    ) -> Result<Ticket, Error> {
        if ids.len() > BOOK_LIMIT {
            return Err(Error::TooManyQuotes);
        }
        let mut found: Option<Ticket> = None;
        for id in ids {
            let Ok(t) = get(&e, id) else { continue };
            if t.status != Status::Open
                || t.put != put
                || t.qty != qty
                || t.strike != strike
                || t.expiry != expiry
                || live(&e, &t).is_err()
            {
                continue;
            }
            if found
                .as_ref()
                .is_none_or(|x| (t.premium, t.id) < (x.premium, x.id))
            {
                found = Some(t)
            }
        }
        found.ok_or(Error::NoLiquidity)
    }

    /// An id is never reusable. Confirm the full immutable ticket before signing.
    pub fn buy(e: Env, id: u64, buyer: Address, max_premium: i128) -> Result<(), Error> {
        buyer.require_auth();
        let mut t = get(&e, id)?;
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
        send(&e, &pair(&e).quote, &buyer, &t.writer, t.premium);
        t.holder = Some(buyer);
        t.status = Status::Sold;
        save(&e, t);
        Ok(())
    }

    /// Holder may deliver at any time strictly before expiry. No reference price
    /// feeds, payout formulas or rounding are involved in either direction.
    pub fn exercise(e: Env, id: u64, holder: Address) -> Result<(), Error> {
        let mut t = held(&e, id, &holder)?;
        let p = pair(&e);
        if t.put {
            send(&e, &p.base, &holder, &t.writer, t.qty)
        } else {
            send(&e, &p.quote, &holder, &t.writer, t.strike)
        }
        reserve(&e, &t, &e.current_contract_address(), &holder);
        t.status = Status::Exercised;
        save(&e, t);
        Ok(())
    }

    /// Assignment transfers the entire right, leaving the backing untouched.
    pub fn transfer(e: Env, id: u64, holder: Address, to: Address) -> Result<(), Error> {
        let mut t = held(&e, id, &holder)?;
        if to == holder || to == t.writer || to == e.current_contract_address() {
            return Err(Error::WrongParty);
        }
        t.holder = Some(to);
        save(&e, t);
        Ok(())
    }

    /// Exact bilateral exit. The writer and current owner must both sign
    /// the same price. There is no standing bid or guaranteed exit.
    pub fn buyback(e: Env, id: u64, holder: Address, price: i128) -> Result<(), Error> {
        let mut t = held(&e, id, &holder)?;
        t.writer.require_auth();
        if price <= 0 {
            return Err(Error::InvalidTerms);
        }
        send(&e, &pair(&e).quote, &t.writer, &holder, price);
        reserve(&e, &t, &e.current_contract_address(), &t.writer);
        t.status = Status::BoughtBack;
        save(&e, t);
        Ok(())
    }

    pub fn cancel(e: Env, id: u64, writer: Address) -> Result<(), Error> {
        writer.require_auth();
        let mut t = get(&e, id)?;
        if t.writer != writer {
            return Err(Error::WrongParty);
        }
        if t.status != Status::Open {
            return Err(Error::NotOpen);
        }
        live(&e, &t)?;
        reserve(&e, &t, &e.current_contract_address(), &t.writer);
        t.status = Status::Cancelled;
        save(&e, t);
        Ok(())
    }

    /// Anyone may release expired collateral, always to its original writer.
    pub fn reclaim(e: Env, id: u64) -> Result<(), Error> {
        let mut t = get(&e, id)?;
        if t.status != Status::Open && t.status != Status::Sold {
            return Err(Error::NotOpen);
        }
        if e.ledger().timestamp() < t.expiry {
            return Err(Error::NotExpired);
        }
        reserve(&e, &t, &e.current_contract_address(), &t.writer);
        t.status = Status::Expired;
        save(&e, t);
        Ok(())
    }
}
