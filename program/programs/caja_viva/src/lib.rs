use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

declare_id!("HibFUUddAfwthdEis8nrgFVCYYf6dPAuwaaRD96D4oU1");

#[cfg(not(feature = "no-entrypoint"))]
solana_security_txt::security_txt! {
    name: "Caja Viva",
    project_url: "https://caja-viva-ten.vercel.app",
    contacts: "link:https://github.com/Trejo14/caja-viva/issues",
    policy: "https://github.com/Trejo14/caja-viva/blob/main/LICENSE",
    source_code: "https://github.com/Trejo14/caja-viva"
}

pub const DAY: i64 = 86_400;
pub const MAX_NAME: usize = 32;

#[program]
pub mod caja_viva {
    use super::*;

    /// Crea la tienda del `owner`. El agente empieza sin asignar.
    pub fn init_store(ctx: Context<InitStore>, agent_daily_cap: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let store = &mut ctx.accounts.store;
        store.owner = ctx.accounts.owner.key();
        store.agent = Pubkey::default();
        store.mint = ctx.accounts.mint.key();
        store.sales_today = 0;
        store.day_start = now;
        store.total_sales = 0;
        store.fiado_outstanding = 0;
        store.agent_daily_cap = agent_daily_cap;
        store.agent_fiado_today = 0;
        store.bump = ctx.bumps.store;
        Ok(())
    }

    /// Asigna (o cambia) la llave del agente de voz y su tope diario de fiado.
    pub fn set_agent(ctx: Context<OwnerOnly>, agent: Pubkey, agent_daily_cap: u64) -> Result<()> {
        let store = &mut ctx.accounts.store;
        store.agent = agent;
        store.agent_daily_cap = agent_daily_cap;
        Ok(())
    }

    /// Venta de contado. Firma el cliente. Cualquier cuenta extra (remaining_accounts)
    /// se ignora: sirve como `reference` de Solana Pay para encontrar la transacción.
    pub fn pay_sale(ctx: Context<PaySale>, amount: u64) -> Result<()> {
        require!(amount > 0, CajaError::ZeroAmount);
        transfer_to_owner(
            &ctx.accounts.token_program,
            &ctx.accounts.payer_ata,
            &ctx.accounts.owner_ata,
            &ctx.accounts.mint,
            &ctx.accounts.payer,
            amount,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let store = &mut ctx.accounts.store;
        roll_day(store, now);
        store.sales_today = store.sales_today.checked_add(amount).ok_or(CajaError::Overflow)?;
        store.total_sales = store.total_sales.checked_add(amount).ok_or(CajaError::Overflow)?;

        emit!(SaleEvent {
            store: store.key(),
            payer: ctx.accounts.payer.key(),
            amount,
        });
        Ok(())
    }

    /// Da de alta un cliente de fiado con su límite. Crea su reputación global si no existe.
    pub fn add_customer(ctx: Context<AddCustomer>, name: String, limit: u64) -> Result<()> {
        require!(name.len() <= MAX_NAME, CajaError::NameTooLong);

        let customer = &mut ctx.accounts.customer;
        customer.store = ctx.accounts.store.key();
        customer.wallet = ctx.accounts.customer_wallet.key();
        customer.name = name;
        customer.limit = limit;
        customer.owed = 0;
        customer.due_ts = 0;
        customer.bump = ctx.bumps.customer;

        let rep = &mut ctx.accounts.reputation;
        if rep.bump == 0 {
            rep.bump = ctx.bumps.reputation;
        }
        rep.stores = rep.stores.saturating_add(1);
        Ok(())
    }

    /// Apunta fiado. Firma el dueño o el agente (con tope diario).
    pub fn add_fiado(ctx: Context<AddFiado>, amount: u64, due_days: u16) -> Result<()> {
        require!(amount > 0, CajaError::ZeroAmount);
        let signer = ctx.accounts.authority.key();
        let store = &mut ctx.accounts.store;
        let is_owner = signer == store.owner;
        let is_agent = store.agent != Pubkey::default() && signer == store.agent;
        require!(is_owner || is_agent, CajaError::Unauthorized);

        let customer = &mut ctx.accounts.customer;
        let new_owed = customer.owed.checked_add(amount).ok_or(CajaError::Overflow)?;
        require!(new_owed <= customer.limit, CajaError::OverLimit);

        let now = Clock::get()?.unix_timestamp;
        roll_day(store, now);
        if is_agent && !is_owner {
            let new_today = store
                .agent_fiado_today
                .checked_add(amount)
                .ok_or(CajaError::Overflow)?;
            require!(new_today <= store.agent_daily_cap, CajaError::OverAgentCap);
            store.agent_fiado_today = new_today;
        }

        if customer.owed == 0 {
            customer.due_ts = now + (due_days as i64) * DAY;
        }
        customer.owed = new_owed;
        store.fiado_outstanding = store
            .fiado_outstanding
            .checked_add(amount)
            .ok_or(CajaError::Overflow)?;

        emit!(FiadoEvent {
            store: store.key(),
            customer: customer.wallet,
            amount,
            owed: customer.owed,
            due_ts: customer.due_ts,
            by_agent: is_agent && !is_owner,
        });
        Ok(())
    }

    /// El cliente abona a su fiado. Al liquidar, suma a su reputación (a tiempo o tarde).
    pub fn pay_fiado(ctx: Context<PayFiado>, amount: u64) -> Result<()> {
        require!(amount > 0, CajaError::ZeroAmount);
        require!(amount <= ctx.accounts.customer.owed, CajaError::Overpay);

        transfer_to_owner(
            &ctx.accounts.token_program,
            &ctx.accounts.payer_ata,
            &ctx.accounts.owner_ata,
            &ctx.accounts.mint,
            &ctx.accounts.payer,
            amount,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let store = &mut ctx.accounts.store;
        let customer = &mut ctx.accounts.customer;
        let rep = &mut ctx.accounts.reputation;

        customer.owed -= amount;
        store.fiado_outstanding = store.fiado_outstanding.saturating_sub(amount);
        rep.total_repaid = rep.total_repaid.checked_add(amount).ok_or(CajaError::Overflow)?;

        let on_time = now <= customer.due_ts;
        // Solo la liquidación total cuenta para la reputación; los abonos parciales no.
        if customer.owed == 0 {
            if on_time {
                rep.on_time = rep.on_time.saturating_add(1);
            } else {
                rep.late = rep.late.saturating_add(1);
            }
            customer.due_ts = 0;
        }

        emit!(RepaidEvent {
            store: store.key(),
            customer: customer.wallet,
            amount,
            on_time,
        });
        Ok(())
    }
}

/// Reinicia los contadores diarios si pasaron 24 h desde `day_start`.
fn roll_day(store: &mut Store, now: i64) {
    if now - store.day_start >= DAY {
        store.sales_today = 0;
        store.agent_fiado_today = 0;
        store.day_start = now;
    }
}

fn transfer_to_owner<'info>(
    token_program: &Program<'info, Token>,
    from: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    authority: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    token::transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: authority.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )
}

// ---------------------------------------------------------------- cuentas

#[account]
#[derive(InitSpace)]
pub struct Store {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub mint: Pubkey,
    pub sales_today: u64,
    pub day_start: i64,
    pub total_sales: u64,
    pub fiado_outstanding: u64,
    pub agent_daily_cap: u64,
    pub agent_fiado_today: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Customer {
    /// Tienda a la que pertenece (permite filtrar con memcmp en offset 8).
    pub store: Pubkey,
    pub wallet: Pubkey,
    #[max_len(32)]
    pub name: String,
    pub limit: u64,
    pub owed: u64,
    pub due_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Reputation {
    pub on_time: u32,
    pub late: u32,
    pub total_repaid: u64,
    pub stores: u16,
    pub bump: u8,
}

// ---------------------------------------------------------------- contextos

#[derive(Accounts)]
pub struct InitStore<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Store::INIT_SPACE,
        seeds = [b"store", owner.key().as_ref()],
        bump
    )]
    pub store: Account<'info, Store>,
    pub mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OwnerOnly<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"store", owner.key().as_ref()],
        bump = store.bump,
        has_one = owner @ CajaError::Unauthorized
    )]
    pub store: Account<'info, Store>,
}

#[derive(Accounts)]
pub struct PaySale<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"store", store.owner.as_ref()],
        bump = store.bump,
        has_one = mint
    )]
    pub store: Account<'info, Store>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = payer
    )]
    pub payer_ata: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = store_owner
    )]
    pub owner_ata: Account<'info, TokenAccount>,
    /// CHECK: se valida contra store.owner
    #[account(address = store.owner)]
    pub store_owner: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AddCustomer<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        seeds = [b"store", owner.key().as_ref()],
        bump = store.bump,
        has_one = owner @ CajaError::Unauthorized
    )]
    pub store: Account<'info, Store>,
    /// CHECK: solo se usa su llave pública
    pub customer_wallet: UncheckedAccount<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Customer::INIT_SPACE,
        seeds = [b"customer", store.key().as_ref(), customer_wallet.key().as_ref()],
        bump
    )]
    pub customer: Account<'info, Customer>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + Reputation::INIT_SPACE,
        seeds = [b"rep", customer_wallet.key().as_ref()],
        bump
    )]
    pub reputation: Account<'info, Reputation>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AddFiado<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [b"store", store.owner.as_ref()],
        bump = store.bump
    )]
    pub store: Account<'info, Store>,
    #[account(
        mut,
        seeds = [b"customer", store.key().as_ref(), customer.wallet.as_ref()],
        bump = customer.bump
    )]
    pub customer: Account<'info, Customer>,
}

#[derive(Accounts)]
pub struct PayFiado<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"store", store.owner.as_ref()],
        bump = store.bump,
        has_one = mint
    )]
    pub store: Account<'info, Store>,
    #[account(
        mut,
        seeds = [b"customer", store.key().as_ref(), payer.key().as_ref()],
        bump = customer.bump,
        constraint = customer.wallet == payer.key() @ CajaError::Unauthorized
    )]
    pub customer: Account<'info, Customer>,
    #[account(
        mut,
        seeds = [b"rep", payer.key().as_ref()],
        bump = reputation.bump
    )]
    pub reputation: Account<'info, Reputation>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = payer
    )]
    pub payer_ata: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = store_owner
    )]
    pub owner_ata: Account<'info, TokenAccount>,
    /// CHECK: se valida contra store.owner
    #[account(address = store.owner)]
    pub store_owner: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

// ---------------------------------------------------------------- eventos

#[event]
pub struct SaleEvent {
    pub store: Pubkey,
    pub payer: Pubkey,
    pub amount: u64,
}

#[event]
pub struct FiadoEvent {
    pub store: Pubkey,
    pub customer: Pubkey,
    pub amount: u64,
    pub owed: u64,
    pub due_ts: i64,
    pub by_agent: bool,
}

#[event]
pub struct RepaidEvent {
    pub store: Pubkey,
    pub customer: Pubkey,
    pub amount: u64,
    pub on_time: bool,
}

// ---------------------------------------------------------------- errores

#[error_code]
pub enum CajaError {
    #[msg("El fiado rebasa el límite de este cliente")]
    OverLimit,
    #[msg("El agente rebasó su tope diario de fiado")]
    OverAgentCap,
    #[msg("No autorizado")]
    Unauthorized,
    #[msg("El monto debe ser mayor a cero")]
    ZeroAmount,
    #[msg("El abono es mayor que la deuda")]
    Overpay,
    #[msg("El nombre es demasiado largo (máx 32)")]
    NameTooLong,
    #[msg("Desbordamiento aritmético")]
    Overflow,
}
