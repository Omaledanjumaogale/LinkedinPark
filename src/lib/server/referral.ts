import { serverEnv } from '$lib/server/env';
import { deleteKey, getJson, listKeys, putJson, putJsonIfAbsent } from '$lib/server/r2';
import type { StoredUser } from '$lib/server/identity';
import { commissionKoboFor } from '$lib/affiliate-rules';

/**
 * Lifetime subscription affiliate ledger.
 *
 * Business rule: the direct sponsor of a paying account receives 25% of every
 * successful Full Access subscription payment (₦5,000 per 14-day pass, every
 * renewal) made by that referred account, forever. There are no e-books in
 * this product — commissions come from subscription payments only. Amounts
 * are integer kobo so money is never rounded through floating point. A
 * payment id is idempotent: replaying the same webhook can never credit twice.
 *
 * R2 is the ledger of record. The central E-WIN wallet is mirrored through a
 * durable outbox and retried by the cron dispatcher when the central service is
 * unavailable.
 */

export type AffiliateProfile = {
	ewinUserId: string;
	userId: string;
	email: string;
	name: string;
	code: string;
	sponsorEwinUserId: string | null;
	sponsorCode: string | null;
	identitySource: 'central' | 'local';
	createdAt: number;
	updatedAt: number;
};

export type CommissionStatus = 'credited' | 'retry' | 'local';

export type CommissionEntry = {
	id: string;
	paymentId: string;
	ewinUserId: string;
	sponsorUserId: string;
	sponsorEmail: string;
	buyerEwinUserId: string;
	buyerEmail: string;
	grossKobo: number;
	commissionKobo: number;
	percent: number;
	currency: 'NGN';
	/** Product the buyer paid for — always a LinkedinPark Full Access subscription. */
	productId: string;
	source: string;
	status: CommissionStatus;
	createdAt: number;
	syncedAt: number | null;
	lastError?: string;
};

export type WalletSummary = {
	ewinUserId: string;
	currency: 'NGN';
	availableKobo: number;
	lifetimeKobo: number;
	pendingKobo: number;
	withdrawnKobo: number;
	commissionPercent: number;
	centralWalletConfigured: boolean;
	entries: CommissionEntry[];
};

export type PaymentRecord = {
	paymentId: string;
	buyerEwinUserId: string | null;
	buyerEmail: string | null;
	grossKobo: number;
	currency: 'NGN';
	productId: string;
	status: 'processing' | 'credited' | 'unattributed' | 'duplicate';
	sponsorEwinUserId: string | null;
	sponsorUserId: string | null;
	sponsorEmail: string | null;
	commissionKobo: number;
	percent: number;
	source: string;
	createdAt: number;
};

const enc = new TextEncoder();

async function digestHex(value: string): Promise<string> {
	const result = await crypto.subtle.digest('SHA-256', enc.encode(value));
	return Array.from(new Uint8Array(result)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function safe(value: string): string {
	return value.replace(/[^a-z0-9_-]/gi, '').slice(0, 120);
}

function profileKey(ewinUserId: string): string {
	return `affiliate/profiles/${safe(ewinUserId)}.json`;
}

function codeKey(code: string): string {
	return `affiliate/codes/${safe(code.toUpperCase())}.json`;
}

function paymentKey(paymentId: string): string {
	return `affiliate/payments/${safe(paymentId)}.json`;
}

function ledgerPrefix(ewinUserId: string): string {
	return `affiliate/ledger/${safe(ewinUserId)}/`;
}

function outboxKey(id: string): string {
	return `affiliate/outbox/${safe(id)}.json`;
}

/** Stable local id when the central resolver is not configured. */
export async function fallbackEwinUserId(email: string): Promise<string> {
	const hash = await digestHex(email.trim().toLowerCase());
	return `EWIN-${hash.slice(0, 10).toUpperCase()}`;
}

/**
 * Deterministic, permanent share code (§21 format: CB-XXXXXXXX — eight hex
 * characters). Derived from the central E-WIN user id so it never changes.
 * Legacy LP-prefixed codes remain valid: lookups resolve the stored value.
 */
export async function referralCodeFor(ewinUserId: string): Promise<string> {
	const hash = await digestHex(ewinUserId);
	return `CB-${hash.slice(0, 8).toUpperCase()}`;
}

/**
 * Resolve the platform-wide identity. The central endpoint is authoritative
 * when configured. A network failure degrades to a deterministic local id so
 * sign-in never fails; the source is stored on the profile for reconciliation.
 */
export async function resolveEwinIdentity(
	platform: App.Platform | undefined,
	email: string,
	name: string
): Promise<{ ewinUserId: string; source: 'central' | 'local' }> {
	const url = serverEnv.ewinIdentityUrl;
	if (!url) return { ewinUserId: await fallbackEwinUserId(email), source: 'local' };

	try {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 4500);
		const response = await fetch(url, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json',
				...(serverEnv.ewinServiceToken ? { authorization: `Bearer ${serverEnv.ewinServiceToken}` } : {})
			},
			body: JSON.stringify({ email: email.trim().toLowerCase(), name, app: 'linkedinpark' }),
			signal: controller.signal
		}).finally(() => clearTimeout(timer));
		const data = (await response.json().catch(() => ({}))) as { ok?: boolean; userId?: string; ewinUserId?: string; id?: string };
		const centralId = data.ewinUserId || data.userId || data.id;
		if (response.ok && centralId) return { ewinUserId: String(centralId), source: 'central' };
	} catch {
		// fall through to the deterministic id
	}
	return { ewinUserId: await fallbackEwinUserId(email), source: 'local' };
}

export async function resolveReferralCode(
	platform: App.Platform | undefined,
	code: string
): Promise<{ ewinUserId: string; userId: string; email: string } | null> {
	const clean = code.trim().toUpperCase();
	if (!/^[A-Z0-9_-]{4,40}$/.test(clean)) return null;
	return getJson(platform, codeKey(clean));
}

export async function ensureAffiliateProfile(
	platform: App.Platform | undefined,
	user: Pick<StoredUser, 'id' | 'email' | 'name' | 'ewinUserId' | 'referralCode' | 'referredByEwinUserId' | 'referredByCode' | 'ewinIdentitySource'>
): Promise<AffiliateProfile> {
	const ewinUserId = user.ewinUserId || (await fallbackEwinUserId(user.email));
	const existing = await getJson<AffiliateProfile>(platform, profileKey(ewinUserId));
	const code = existing?.code || user.referralCode || (await referralCodeFor(ewinUserId));
	const now = Date.now();
	const profile: AffiliateProfile = {
		ewinUserId,
		userId: user.id,
		email: user.email,
		name: user.name,
		code,
		sponsorEwinUserId: existing?.sponsorEwinUserId ?? user.referredByEwinUserId ?? null,
		sponsorCode: existing?.sponsorCode ?? user.referredByCode ?? null,
		identitySource: existing?.identitySource ?? user.ewinIdentitySource ?? 'local',
		createdAt: existing?.createdAt ?? now,
		updatedAt: now
	};
	await putJson(platform, profileKey(ewinUserId), profile);
	await putJson(platform, codeKey(code), { ewinUserId, userId: user.id, email: user.email });
	return profile;
}

export async function getAffiliateProfile(platform: App.Platform | undefined, ewinUserId: string): Promise<AffiliateProfile | null> {
	return getJson(platform, profileKey(ewinUserId));
}

export async function listAffiliateProfiles(platform: App.Platform | undefined): Promise<AffiliateProfile[]> {
	const keys = await listKeys(platform, 'affiliate/profiles/', 1000);
	const rows = await Promise.all(keys.map((key) => getJson<AffiliateProfile>(platform, key)));
	return rows.filter((row): row is AffiliateProfile => Boolean(row?.ewinUserId && row.code));
}

export async function listCommissionEntries(platform: App.Platform | undefined, ewinUserId: string): Promise<CommissionEntry[]> {
	const keys = await listKeys(platform, ledgerPrefix(ewinUserId), 1000);
	const rows = await Promise.all(keys.map((key) => getJson<CommissionEntry>(platform, key)));
	return rows
		.filter((row): row is CommissionEntry => Boolean(row?.id && row.paymentId))
		.sort((a, b) => b.createdAt - a.createdAt);
}

export async function walletFor(platform: App.Platform | undefined, ewinUserId: string): Promise<WalletSummary> {
	const entries = await listCommissionEntries(platform, ewinUserId);
	return {
		ewinUserId,
		currency: 'NGN',
		availableKobo: entries.filter((entry) => entry.status === 'credited').reduce((sum, entry) => sum + entry.commissionKobo, 0),
		lifetimeKobo: entries.reduce((sum, entry) => sum + entry.commissionKobo, 0),
		pendingKobo: entries.filter((entry) => entry.status !== 'credited').reduce((sum, entry) => sum + entry.commissionKobo, 0),
		withdrawnKobo: 0,
		commissionPercent: serverEnv.affiliateCommissionPercent,
		centralWalletConfigured: Boolean(serverEnv.ewinWalletCreditUrl),
		entries
	};
}

export async function listAllCommissions(platform: App.Platform | undefined, limit = 1000): Promise<CommissionEntry[]> {
	const keys = await listKeys(platform, 'affiliate/ledger/', limit);
	const rows = await Promise.all(keys.map((key) => getJson<CommissionEntry>(platform, key)));
	return rows
		.filter((row): row is CommissionEntry => Boolean(row?.id && row.paymentId))
		.sort((a, b) => b.createdAt - a.createdAt);
}

export async function affiliateTotals(platform: App.Platform | undefined): Promise<{
	partners: number;
	attributed: number;
	payments: number;
	commissionKobo: number;
	pendingKobo: number;
}> {
	const [profiles, entries] = await Promise.all([listAffiliateProfiles(platform), listAllCommissions(platform)]);
	return {
		partners: profiles.filter((profile) => Boolean(profile.sponsorEwinUserId)).length,
		attributed: entries.length,
		payments: new Set(entries.map((entry) => entry.paymentId)).size,
		commissionKobo: entries.reduce((sum, entry) => sum + entry.commissionKobo, 0),
		pendingKobo: entries.filter((entry) => entry.status !== 'credited').reduce((sum, entry) => sum + entry.commissionKobo, 0)
	};
}

export async function downlineFor(platform: App.Platform | undefined, ewinUserId: string): Promise<AffiliateProfile[]> {
	const profiles = await listAffiliateProfiles(platform);
	return profiles.filter((profile) => profile.sponsorEwinUserId === ewinUserId);
}

async function creditCentralWallet(entry: CommissionEntry): Promise<{ ok: boolean; error?: string }> {
	const url = serverEnv.ewinWalletCreditUrl;
	if (!url) return { ok: false, error: 'central_wallet_not_configured' };
	try {
		const response = await fetch(url, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json',
				'idempotency-key': `LP-COMM-${entry.paymentId}`,
				...(serverEnv.ewinWalletToken ? { authorization: `Bearer ${serverEnv.ewinWalletToken}` } : {})
			},
			body: JSON.stringify({
				ewinUserId: entry.ewinUserId,
				amountKobo: entry.commissionKobo,
				currency: 'NGN',
				direction: 'credit',
				reference: `LP-COMM-${entry.paymentId}`,
				description: `LinkedinPark subscription affiliate commission (${entry.percent}%) · ${entry.productId}`,
				metadata: { paymentId: entry.paymentId, buyerEwinUserId: entry.buyerEwinUserId, productId: entry.productId }
			}),
			signal: AbortSignal.timeout(5_000)
		});
		if (!response.ok) return { ok: false, error: `central_wallet_http_${response.status}` };
		const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
		if (data.ok === false) return { ok: false, error: data.error || 'central_wallet_rejected' };
		return { ok: true };
	} catch (error) {
		return { ok: false, error: String(error).slice(0, 160) };
	}
}

async function markEntry(platform: App.Platform | undefined, entry: CommissionEntry, status: CommissionStatus, error?: string): Promise<CommissionEntry> {
	const updated: CommissionEntry = { ...entry, status, syncedAt: status === 'credited' ? Date.now() : entry.syncedAt, lastError: error };
	await putJson(platform, `${ledgerPrefix(entry.ewinUserId)}${String(entry.createdAt).padStart(13, '0')}-${safe(entry.paymentId)}.json`, updated);
	return updated;
}

/** Push one commission to the central wallet and update its durable status. */
export async function syncCommission(platform: App.Platform | undefined, entry: CommissionEntry): Promise<CommissionEntry> {
	const result = await creditCentralWallet(entry);
	if (result.ok) {
		const updated = await markEntry(platform, entry, 'credited');
		await deleteKey(platform, outboxKey(entry.paymentId));
		return updated;
	}
	const status: CommissionStatus = serverEnv.ewinWalletCreditUrl ? 'retry' : 'local';
	const updated = await markEntry(platform, entry, status, result.error);
	if (serverEnv.ewinWalletCreditUrl) {
		await putJson(platform, outboxKey(entry.paymentId), {
			paymentId: entry.paymentId,
			ewinUserId: entry.ewinUserId,
			ledgerKey: `${ledgerPrefix(entry.ewinUserId)}${String(entry.createdAt).padStart(13, '0')}-${safe(entry.paymentId)}.json`,
			attempts: 1,
			nextAttemptAt: Date.now() + 15 * 60_000,
			lastError: result.error
		});
	}
	return updated;
}

export type PaymentInput = {
	paymentId: string;
	buyer: Pick<StoredUser, 'id' | 'email' | 'name' | 'ewinUserId' | 'referralCode' | 'referredByEwinUserId' | 'referredByCode' | 'ewinIdentitySource'>;
	amountKobo: number;
	/** Paid product id — a Full Access subscription pass. */
	productId: string;
	source?: string;
};

/**
 * Credit the buyer's direct sponsor with the configured lifetime share.
 * Idempotent on paymentId; a payment without a sponsor is recorded but pays
 * nobody. The local ledger is always credited even while the central wallet is
 * unreachable.
 */
async function finalizePayment(platform: App.Platform | undefined, record: PaymentRecord): Promise<PaymentRecord> {
	if (!record.sponsorEwinUserId || !record.sponsorUserId || record.commissionKobo <= 0) {
		const unattributed: PaymentRecord = { ...record, status: 'unattributed' };
		await putJson(platform, paymentKey(record.paymentId), unattributed);
		return unattributed;
	}
	const entry: CommissionEntry = {
		id: `com_${record.paymentId}`,
		paymentId: record.paymentId,
		ewinUserId: record.sponsorEwinUserId,
		sponsorUserId: record.sponsorUserId,
		sponsorEmail: record.sponsorEmail || '',
		buyerEwinUserId: record.buyerEwinUserId || '',
		buyerEmail: record.buyerEmail || '',
		grossKobo: record.grossKobo,
		commissionKobo: record.commissionKobo,
		percent: record.percent,
		currency: 'NGN',
		productId: record.productId,
		source: record.source,
		status: 'local',
		createdAt: record.createdAt,
		syncedAt: null
	};
	await putJson(platform, `${ledgerPrefix(entry.ewinUserId)}${String(entry.createdAt).padStart(13, '0')}-${safe(entry.paymentId)}.json`, entry);
	await syncCommission(platform, entry);
	const credited: PaymentRecord = { ...record, status: 'credited' };
	await putJson(platform, paymentKey(record.paymentId), credited);
	return credited;
}

export async function recordSubscriptionPayment(platform: App.Platform | undefined, input: PaymentInput): Promise<PaymentRecord> {
	const existing = await getJson<PaymentRecord>(platform, paymentKey(input.paymentId));
	if (existing) {
		// A crash between claiming the payment and writing the ledger leaves a
		// processing record. Resume it rather than silently losing the credit.
		if (existing.status === 'processing' && Date.now() - existing.createdAt > 15_000) {
			return { ...(await finalizePayment(platform, existing)), status: 'duplicate' };
		}
		return { ...existing, status: 'duplicate' };
	}

	const amountKobo = Math.round(input.amountKobo);
	if (!Number.isFinite(amountKobo) || amountKobo <= 0) throw new Error('amountKobo must be a positive integer');

	const now = Date.now();
	const buyerProfile = await ensureAffiliateProfile(platform, input.buyer);
	const sponsorId = buyerProfile.sponsorEwinUserId;
	const percent = serverEnv.affiliateCommissionPercent;
	const commissionKobo = sponsorId && sponsorId !== buyerProfile.ewinUserId ? commissionKoboFor(amountKobo, percent) : 0;
	const sponsor = sponsorId ? await getAffiliateProfile(platform, sponsorId) : null;

	const record: PaymentRecord = {
		paymentId: input.paymentId,
		buyerEwinUserId: buyerProfile.ewinUserId,
		buyerEmail: input.buyer.email,
		grossKobo: amountKobo,
		currency: 'NGN',
		productId: input.productId,
		status: 'processing',
		sponsorEwinUserId: sponsor?.ewinUserId ?? null,
		sponsorUserId: sponsor?.userId ?? null,
		sponsorEmail: sponsor?.email ?? null,
		commissionKobo,
		percent,
		source: input.source || 'subscription',
		createdAt: now
	};

	const claimed = await putJsonIfAbsent(platform, paymentKey(input.paymentId), record);
	if (!claimed) {
		const raced = await getJson<PaymentRecord>(platform, paymentKey(input.paymentId));
		return { ...(raced ?? record), status: 'duplicate' };
	}
	return finalizePayment(platform, record);
}

export async function drainAffiliateOutbox(platform: App.Platform | undefined, limit = 10): Promise<{ processed: number; credited: number; retried: number }> {
	const totals = { processed: 0, credited: 0, retried: 0 };
	if (!serverEnv.ewinWalletCreditUrl) return totals;

	const keys = await listKeys(platform, 'affiliate/outbox/', 100);
	const handled = new Set<string>();
	for (const key of keys.slice(0, limit)) {
		const item = await getJson<{ paymentId?: string; ledgerKey: string; nextAttemptAt?: number }>(platform, key);
		if (!item?.ledgerKey) continue;
		if (item.paymentId) handled.add(item.paymentId);
		if ((item.nextAttemptAt ?? 0) > Date.now()) continue;
		const entry = await getJson<CommissionEntry>(platform, item.ledgerKey);
		if (!entry) {
			await deleteKey(platform, key);
			continue;
		}
		totals.processed += 1;
		const updated = await syncCommission(platform, entry);
		if (updated.status === 'credited') totals.credited += 1;
		else totals.retried += 1;
	}

	// Commissions credited before the central wallet was configured have no
	// outbox row yet. Pick them up automatically once the endpoint exists.
	if (totals.processed < limit) {
		const ledgerKeys = await listKeys(platform, 'affiliate/ledger/', 200);
		for (const key of ledgerKeys) {
			if (totals.processed >= limit) break;
			const entry = await getJson<CommissionEntry>(platform, key);
			if (!entry || entry.status === 'credited' || handled.has(entry.paymentId)) continue;
			totals.processed += 1;
			const updated = await syncCommission(platform, entry);
			if (updated.status === 'credited') totals.credited += 1;
			else totals.retried += 1;
		}
	}
	return totals;
}
