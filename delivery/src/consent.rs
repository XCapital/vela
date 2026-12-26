// The consent-enabled deployment is a separate WASM. The authority is
// the current SAC admin of the underlying, never a caller-selected key.

#[contracttype]
#[derive(Clone)]
pub struct Consent {
    pub admin: Address,
    pub buyer: Address,
    pub allowed: bool,
}

#[contractevent(topics=["consent"],sparse=false)]
pub struct Decision {
    #[topic]
    pub id: u64,
    pub admin: Address,
    pub buyer: Address,
    pub writer: Address,
    pub qty: i128,
    pub strike: i128,
    pub premium: i128,
    pub expiry: u64,
    pub allowed: bool,
}

fn authority(e: &Env) -> Address {
    token::StellarAssetClient::new(e, &pair(e).base).admin()
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PolicyError {
    ConsentRequired = 12,
}

fn check_consent(e: &Env, t: &Ticket, buyer: &Address) {
    if !VelaDelivery::consent(e.clone(), t.id)
        .is_some_and(|c| c.allowed && c.buyer == *buyer && c.admin == authority(e))
    {
        soroban_sdk::panic_with_error!(e, PolicyError::ConsentRequired);
    }
}

#[contractimpl]
impl VelaDelivery {
    pub fn consent(e: Env, id: u64) -> Option<Consent> {
        e.storage()
            .persistent()
            .get(&(symbol_short!("consent"), id))
    }

    /// The ticket ID is immutable within the deployment. Bind the decision
    /// to the full terms in the admin's signature as well as in the event.
    pub fn decide(e: Env, id: u64, buyer: Address, allowed: bool) -> Result<(), Error> {
        use soroban_sdk::IntoVal;
        let t = ticket(&e, id)?;
        if t.status != Status::Open && t.status != Status::Sold {
            return Err(Error::NotOpen);
        }
        live(&e, &t)?;
        if buyer == t.writer
            || buyer == e.current_contract_address()
            || t.holder.as_ref().is_some_and(|h| *h != buyer)
        {
            return Err(Error::WrongParty);
        }
        let admin = authority(&e);
        admin.require_auth_for_args(
            (
                id,
                buyer.clone(),
                allowed,
                t.writer.clone(),
                t.qty,
                t.strike,
                t.premium,
                t.expiry,
            )
                .into_val(&e),
        );
        let key = (symbol_short!("consent"), id);
        let c = Consent {
            admin: admin.clone(),
            buyer: buyer.clone(),
            allowed,
        };
        e.storage().persistent().set(&key, &c);
        let ttl = TARGET.min(e.storage().max_ttl());
        e.storage().persistent().extend_ttl(&key, ttl / 2, ttl);
        Decision {
            id,
            admin,
            buyer,
            writer: t.writer,
            qty: t.qty,
            strike: t.strike,
            premium: t.premium,
            expiry: t.expiry,
            allowed,
        }
        .publish(&e);
        Ok(())
    }
}
