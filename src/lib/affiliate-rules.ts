/**
 * Pure affiliate arithmetic shared by the ledger, wallet UI and tests.
 * Money is always integer kobo; no floating-point naira is persisted.
 */

export const DEFAULT_COMMISSION_PERCENT = 25;

export function normalizeCommissionPercent(value: unknown): number {
	const percent = Number(value);
	if (!Number.isFinite(percent) || percent <= 0) return DEFAULT_COMMISSION_PERCENT;
	return Math.min(50, Math.max(1, percent));
}

export function commissionKoboFor(grossKobo: number, percent: number): number {
	const gross = Math.round(grossKobo);
	if (!Number.isFinite(gross) || gross <= 0) return 0;
	return Math.round((gross * normalizeCommissionPercent(percent)) / 100);
}

export function nairaToKobo(value: unknown): number {
	const amount = Number(value);
	if (!Number.isFinite(amount) || amount <= 0) return 0;
	return Math.round(amount * 100);
}

export function isValidPaymentId(value: unknown): boolean {
	return /^[a-zA-Z0-9_.:-]{6,120}$/.test(String(value ?? ''));
}
