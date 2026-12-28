// admin-recovery-constants — R584: edge-safe konstante, ki jih instrumentation.ts
// potrebuje ob zagonu strežnika (Edge Runtime ne podpira node:crypto).
// Vir resnice za vrednosti ostaja admin-recovery.ts (re-export).

export const RECOVERY_ENV = 'ADMIN_RECOVERY_TOKEN'
export const RECOVERY_MIN_DOLZINA = 24
