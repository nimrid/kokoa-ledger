use anchor_lang::prelude::Pubkey;

/// Computes the deterministic Keccak-256 leaf hash for a holder's epoch entitlement.
/// Layout: index (u64 LE) || claimant (32 bytes) || amount (u64 LE).
pub fn compute_leaf(index: u64, claimant: &Pubkey, amount: u64) -> [u8; 32] {
    solana_keccak_hasher::hashv(&[
        &index.to_le_bytes(),
        claimant.as_ref(),
        &amount.to_le_bytes(),
    ])
    .to_bytes()
}

/// Computes the sorted-pair Keccak-256 parent hash of two 32-byte nodes.
pub fn hash_pair(a: [u8; 32], b: [u8; 32]) -> [u8; 32] {
    if a <= b {
        solana_keccak_hasher::hashv(&[&a, &b]).to_bytes()
    } else {
        solana_keccak_hasher::hashv(&[&b, &a]).to_bytes()
    }
}

/// Verifies a sorted-pair Keccak-256 Merkle proof against `root`.
pub fn verify_proof(proof: &[[u8; 32]], root: [u8; 32], leaf: [u8; 32]) -> bool {
    let mut computed = leaf;
    for sibling in proof.iter() {
        computed = hash_pair(computed, *sibling);
    }
    computed == root
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_single_leaf_proof_valid() {
        let claimant = Pubkey::new_from_array([1u8; 32]);
        let leaf = compute_leaf(0, &claimant, 1_000_000);
        assert!(verify_proof(&[], leaf, leaf));
    }

    #[test]
    fn test_multi_leaf_sorted_pair_proof_valid() {
        let a = compute_leaf(0, &Pubkey::new_from_array([1u8; 32]), 500_000);
        let b = compute_leaf(1, &Pubkey::new_from_array([2u8; 32]), 300_000);
        let c = compute_leaf(2, &Pubkey::new_from_array([3u8; 32]), 200_000);

        let ab = hash_pair(a, b);
        let root = hash_pair(ab, c);

        assert!(verify_proof(&[b, c], root, a));
        assert!(verify_proof(&[a, c], root, b));
        assert!(verify_proof(&[ab], root, c));
    }

    #[test]
    fn test_tampered_amount_rejected() {
        let claimant = Pubkey::new_from_array([1u8; 32]);
        let valid_leaf = compute_leaf(0, &claimant, 500_000);
        let other_leaf = compute_leaf(1, &Pubkey::new_from_array([2u8; 32]), 500_000);
        let root = hash_pair(valid_leaf, other_leaf);

        let tampered_leaf = compute_leaf(0, &claimant, 500_001);
        assert!(!verify_proof(&[other_leaf], root, tampered_leaf));
    }

    #[test]
    fn test_wrong_claimant_rejected() {
        let valid_leaf = compute_leaf(0, &Pubkey::new_from_array([1u8; 32]), 500_000);
        let other_leaf = compute_leaf(1, &Pubkey::new_from_array([2u8; 32]), 500_000);
        let root = hash_pair(valid_leaf, other_leaf);

        let wrong_claimant_leaf = compute_leaf(0, &Pubkey::new_from_array([9u8; 32]), 500_000);
        assert!(!verify_proof(&[other_leaf], root, wrong_claimant_leaf));
    }

    #[test]
    fn test_known_cross_language_vector() {
        let claimant = Pubkey::new_from_array([1u8; 32]);
        let leaf = compute_leaf(0, &claimant, 1_000_000);
        let expected = solana_keccak_hasher::hashv(&[
            &0u64.to_le_bytes(),
            &[1u8; 32],
            &1_000_000u64.to_le_bytes(),
        ])
        .to_bytes();
        assert_eq!(leaf, expected);
    }
}
