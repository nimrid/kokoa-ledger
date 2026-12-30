use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

pub mod merkle;

declare_id!("6TzRMAP9mbSCuewqJDyryNuTqfDhXQdYNLnMcpaaz2AP");

pub const MAX_SHIPMENT_REF_LEN: usize = 64;

#[program]
pub mod cocoa_receipt_distributor {
    use super::*;

    /// Initializes a new authority-scoped harvest receipt distribution epoch.
    /// The epoch's USDC vault ATA is derived for `epoch_distributor` so Meteora DFS
    /// `claimUserFee2` can route the Holder Payout Pool share directly into it.
    pub fn initialize_epoch(
        ctx: Context<InitializeEpoch>,
        epoch_index: u64,
        merkle_root: [u8; 32],
        total_amount: u64,
        snapshot_slot: u64,
        shipment_ref: String,
    ) -> Result<()> {
        require!(total_amount > 0, DistributorError::ZeroTotalAmount);
        require!(
            !shipment_ref.is_empty() && shipment_ref.len() <= MAX_SHIPMENT_REF_LEN,
            DistributorError::InvalidShipmentRef
        );

        let distributor = &mut ctx.accounts.epoch_distributor;
        distributor.authority = ctx.accounts.authority.key();
        distributor.tranche_mint = ctx.accounts.tranche_mint.key();
        distributor.usdc_mint = ctx.accounts.usdc_mint.key();
        distributor.epoch_index = epoch_index;
        distributor.merkle_root = merkle_root;
        distributor.total_amount = total_amount;
        distributor.claimed_amount = 0;
        distributor.snapshot_slot = snapshot_slot;
        distributor.bump = ctx.bumps.epoch_distributor;
        distributor.shipment_ref = shipment_ref;

        emit!(EpochInitialized {
            epoch_distributor: distributor.key(),
            authority: distributor.authority,
            tranche_mint: distributor.tranche_mint,
            usdc_mint: distributor.usdc_mint,
            epoch_index,
            merkle_root,
            total_amount,
            snapshot_slot,
        });

        Ok(())
    }

    /// Trustlessly claims a token holder's pro-rata USDC share of an export receipt epoch.
    /// Double-claims are prevented atomically by initializing the `claim_status` PDA.
    pub fn claim_receipt(
        ctx: Context<ClaimReceipt>,
        index: u64,
        amount: u64,
        proof: Vec<[u8; 32]>,
    ) -> Result<()> {
        require!(amount > 0, DistributorError::ZeroClaimAmount);

        let distributor = &mut ctx.accounts.epoch_distributor;
        let leaf = merkle::compute_leaf(index, &ctx.accounts.claimant.key(), amount);
        require!(
            merkle::verify_proof(&proof, distributor.merkle_root, leaf),
            DistributorError::InvalidProof
        );

        let new_claimed = distributor
            .claimed_amount
            .checked_add(amount)
            .ok_or(DistributorError::MathOverflow)?;
        require!(
            new_claimed <= distributor.total_amount,
            DistributorError::ExceedsEpochTotal
        );
        require!(
            ctx.accounts.vault.amount >= amount,
            DistributorError::InsufficientVaultBalance
        );

        let tranche_mint_key = distributor.tranche_mint;
        let authority_key = distributor.authority;
        let epoch_index_bytes = distributor.epoch_index.to_le_bytes();
        let bump = distributor.bump;

        let signer_seeds: &[&[&[u8]]] = &[&[
            b"epoch",
            tranche_mint_key.as_ref(),
            authority_key.as_ref(),
            &epoch_index_bytes,
            &[bump],
        ]];

        let cpi_accounts = Transfer {
            from: ctx.accounts.vault.to_account_info(),
            to: ctx.accounts.claimant_usdc_ata.to_account_info(),
            authority: distributor.to_account_info(),
        };
        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            cpi_accounts,
            signer_seeds,
        );
        token::transfer(cpi_ctx, amount)?;

        distributor.claimed_amount = new_claimed;

        let claim_status = &mut ctx.accounts.claim_status;
        claim_status.epoch_distributor = distributor.key();
        claim_status.claimant = ctx.accounts.claimant.key();
        claim_status.amount = amount;
        claim_status.claimed_at = Clock::get()?.unix_timestamp;

        emit!(ReceiptClaimed {
            epoch_distributor: distributor.key(),
            claimant: ctx.accounts.claimant.key(),
            index,
            amount,
        });

        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(epoch_index: u64)]
pub struct InitializeEpoch<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    pub tranche_mint: Account<'info, Mint>,
    pub usdc_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        space = EpochDistributor::SPACE,
        seeds = [
            b"epoch",
            tranche_mint.key().as_ref(),
            authority.key().as_ref(),
            &epoch_index.to_le_bytes(),
        ],
        bump
    )]
    pub epoch_distributor: Account<'info, EpochDistributor>,

    #[account(
        init_if_needed,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = epoch_distributor,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimReceipt<'info> {
    #[account(mut)]
    pub claimant: Signer<'info>,

    #[account(
        mut,
        seeds = [
            b"epoch",
            epoch_distributor.tranche_mint.as_ref(),
            epoch_distributor.authority.as_ref(),
            &epoch_distributor.epoch_index.to_le_bytes(),
        ],
        bump = epoch_distributor.bump,
        has_one = usdc_mint,
    )]
    pub epoch_distributor: Account<'info, EpochDistributor>,

    #[account(
        init,
        payer = claimant,
        space = ClaimStatus::SPACE,
        seeds = [b"claim", epoch_distributor.key().as_ref(), claimant.key().as_ref()],
        bump
    )]
    pub claim_status: Account<'info, ClaimStatus>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = epoch_distributor,
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = claimant,
        associated_token::mint = usdc_mint,
        associated_token::authority = claimant,
    )]
    pub claimant_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[account]
pub struct EpochDistributor {
    pub authority: Pubkey,
    pub tranche_mint: Pubkey,
    pub usdc_mint: Pubkey,
    pub epoch_index: u64,
    pub merkle_root: [u8; 32],
    pub total_amount: u64,
    pub claimed_amount: u64,
    pub snapshot_slot: u64,
    pub bump: u8,
    pub shipment_ref: String,
}

impl EpochDistributor {
    pub const SPACE: usize = 8   // discriminator
        + 32                     // authority
        + 32                     // tranche_mint
        + 32                     // usdc_mint
        + 8                      // epoch_index
        + 32                     // merkle_root
        + 8                      // total_amount
        + 8                      // claimed_amount
        + 8                      // snapshot_slot
        + 1                      // bump
        + 4 + MAX_SHIPMENT_REF_LEN; // shipment_ref
}

#[account]
pub struct ClaimStatus {
    pub epoch_distributor: Pubkey,
    pub claimant: Pubkey,
    pub amount: u64,
    pub claimed_at: i64,
}

impl ClaimStatus {
    pub const SPACE: usize = 8 + 32 + 32 + 8 + 8;
}

#[event]
pub struct EpochInitialized {
    pub epoch_distributor: Pubkey,
    pub authority: Pubkey,
    pub tranche_mint: Pubkey,
    pub usdc_mint: Pubkey,
    pub epoch_index: u64,
    pub merkle_root: [u8; 32],
    pub total_amount: u64,
    pub snapshot_slot: u64,
}

#[event]
pub struct ReceiptClaimed {
    pub epoch_distributor: Pubkey,
    pub claimant: Pubkey,
    pub index: u64,
    pub amount: u64,
}

#[error_code]
pub enum DistributorError {
    #[msg("Epoch total amount must be greater than zero.")]
    ZeroTotalAmount,
    #[msg("Claim amount must be greater than zero.")]
    ZeroClaimAmount,
    #[msg("Shipment reference must be 1 to 64 bytes.")]
    InvalidShipmentRef,
    #[msg("Merkle proof verification failed.")]
    InvalidProof,
    #[msg("Claim exceeds epoch total allocation.")]
    ExceedsEpochTotal,
    #[msg("Epoch vault has insufficient USDC balance.")]
    InsufficientVaultBalance,
    #[msg("Arithmetic overflow.")]
    MathOverflow,
}

#[cfg(test)]
mod pda_tests {
    use super::*;

    #[test]
    fn test_authority_scoped_epoch_pda_prevents_squatting() {
        let tranche_mint = Pubkey::new_from_array([7u8; 32]);
        let issuer = Pubkey::new_from_array([1u8; 32]);
        let squatter = Pubkey::new_from_array([2u8; 32]);
        let epoch_index: u64 = 0;

        let (issuer_pda, _) = Pubkey::find_program_address(
            &[
                b"epoch",
                tranche_mint.as_ref(),
                issuer.as_ref(),
                &epoch_index.to_le_bytes(),
            ],
            &ID,
        );
        let (squatter_pda, _) = Pubkey::find_program_address(
            &[
                b"epoch",
                tranche_mint.as_ref(),
                squatter.as_ref(),
                &epoch_index.to_le_bytes(),
            ],
            &ID,
        );
        assert_ne!(issuer_pda, squatter_pda);
    }
}
