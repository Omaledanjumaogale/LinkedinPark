import { serverEnv } from '$lib/server/env';
import { findUserByEmail, getUserById, type StoredUser } from '$lib/server/identity';
import { ensureAffiliateProfile, getAffiliateProfile, recordSubscriptionPayment, walletFor } from '$lib/server/referral';
import { grantSubscription } from '$lib/server/entitlements';
import { isValidPaymentId, nairaToKobo } from '$lib/affiliate-rules';

/**
 * Shared handler for the subscription payment webhook (§22).
 *
 * The central E-WIN checkout posts a signed server-to-server event whenever a
 * referred account pays for LinkedinPark Full Access (₦5,000 / 14 days). Every
 * successful payment — the initial pass and every renewal — credits the
 * buyer's direct sponsor with 25% for life. There are no e-books in this
 * product; the legacy /api/payments/ebook route is kept only as a signed
 * compatibility alias for senders configured before the rename.
 *
 * Signature: HMAC-SHA256(secret, [timestamp + "."] + rawBody) in
 * x-ewin-signature; timestamp in x-ewin-timestamp (optional, 5-minute window).
 */

const enc = new TextEncoder();

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function constantTimeEqual(left: string, right: string): boolean {
	if (left.length !== right.length) return false;
	let diff = 0;
	for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
	return diff === 0;
}

async function hmacHex(secret: string, value: string): Promise<string> {
	const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const signature = await crypto.subtle.sign('HMAC', key, enc.encode(value));
	return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifySignature(secret: string, request: Request, raw: string): Promise<boolean> {
	const header = request.headers.get('x-ewin-signature') ?? '';
	if (!header) return false;
	const timestamp = request.headers.get('x-ewin-timestamp') ?? '';
	if (timestamp) {
		const age = Math.abs(Date.now() - Number(timestamp));
		if (!Number.isFinite(age) || age > 5 * 60_000) return false;
	}
	const signed = timestamp ? timestamp + '.' + raw : raw;
	const expected = await hmacHex(secret, signed);
	const provided = header.replace(/^sha256=/i, '').trim().toLowerCase();
	if (constantTimeEqual(provided, expected)) return true;
	// Some senders use base64. Convert the expected digest for comparison.
	try {
		const bytes = new Uint8Array(expected.match(/.{2}/g)?.map((pair) => parseInt(pair, 16)) ?? []);
		return constantTimeEqual(provided, btoa(String.fromCharCode(...bytes)));
	} catch {
		return false;
	}
}

type Body = {
	paymentId?: string;
	eventId?: string;
	buyerEmail?: string;
	buyerEwinUserId?: string;
	buyerName?: string;
	amountKobo?: number;
	amountNaira?: number;
	currency?: string;
	/** Canonical product field — a LinkedinPark Full Access subscription pass. */
	productId?: string;
	/** Legacy field name from the pre-rename integration; treated as productId. */
	ebookId?: string;
	source?: string;
	status?: string;
};

export async function handleSubscriptionPaymentWebhook(request: Request, platform: App.Platform | undefined): Promise<Response> {
	const secret = serverEnv.paymentWebhookSecret;
	if (!secret) return json({ ok: false, error: 'Payment webhook is not configured.', code: 'webhook_not_configured' }, 503);

	const raw = await request.text();
	if (!(await verifySignature(secret, request, raw))) {
		return json({ ok: false, error: 'Invalid signature.', code: 'invalid_signature' }, 401);
	}

	let body: Body;
	try {
		body = JSON.parse(raw) as Body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON.' }, 400);
	}

	const paymentId = String(body.paymentId || body.eventId || '').trim();
	if (!isValidPaymentId(paymentId)) {
		return json({ ok: false, error: 'paymentId is required and must be 6–120 safe characters.' }, 400);
	}
	const status = String(body.status ?? '').toLowerCase();
	if (status && !['success', 'successful', 'paid', 'completed'].includes(status)) {
		return json({ ok: true, ignored: true, reason: 'non_success_status' });
	}
	if (body.currency && String(body.currency).toUpperCase() !== 'NGN') {
		return json({ ok: false, error: 'Only NGN payments are supported.' }, 422);
	}
	const suppliedKobo = Number(body.amountKobo);
	const amountKobo = body.amountKobo !== undefined && Number.isFinite(suppliedKobo)
		? Math.round(suppliedKobo)
		: nairaToKobo(body.amountNaira);
	if (amountKobo <= 0) return json({ ok: false, error: 'A positive amountKobo or amountNaira is required.' }, 400);

	let buyer: StoredUser | null = null;
	if (body.buyerEmail) buyer = await findUserByEmail(platform, body.buyerEmail);
	let buyerProfile = body.buyerEwinUserId ? await getAffiliateProfile(platform, body.buyerEwinUserId) : null;
	if (!buyer && buyerProfile) buyer = await getUserById(platform, buyerProfile.userId);
	if (!buyer && buyerProfile) {
		buyer = {
			id: buyerProfile.userId,
			email: buyerProfile.email,
			name: buyerProfile.name,
			avatar: null,
			provider: 'email',
			role: 'user',
			ewinUserId: buyerProfile.ewinUserId,
			referralCode: buyerProfile.code,
			ewinIdentitySource: buyerProfile.identitySource,
			referredByEwinUserId: buyerProfile.sponsorEwinUserId,
			referredByCode: buyerProfile.sponsorCode,
			createdAt: buyerProfile.createdAt,
			lastLoginAt: buyerProfile.createdAt
		};
	}
	if (!buyer) {
		return json({ ok: false, error: 'Buyer account not found. Attribution requires a registered LinkedinPark account.', code: 'buyer_not_found' }, 404);
	}

	const profile = await ensureAffiliateProfile(platform, buyer);
	// A successful Full Access payment activates (or extends) the buyer's own
	// plan — the pass and every renewal — server-side and RBAC-authoritatively.
	const entitlement = await grantSubscription(platform, { id: buyer.id, email: buyer.email }, paymentId, String(body.productId || body.ebookId || 'full-access-14d').slice(0, 120));
	const record = await recordSubscriptionPayment(platform, {
		paymentId,
		buyer,
		amountKobo,
		productId: String(body.productId || body.ebookId || 'full-access-14d').slice(0, 120),
		source: String(body.source || 'ewin-subscription').slice(0, 80)
	});

	const wallet = record.sponsorEwinUserId ? await walletFor(platform, record.sponsorEwinUserId) : null;
	return json({
		ok: true,
		duplicate: record.status === 'duplicate',
		payment: record,
		entitlement: { status: entitlement.status, expiresAt: entitlement.expiresAt, renewals: entitlement.renewals },
		partner: { ewinUserId: profile.ewinUserId, code: profile.code },
		sponsorWallet: wallet
			? { availableKobo: wallet.availableKobo, lifetimeKobo: wallet.lifetimeKobo, pendingKobo: wallet.pendingKobo }
			: null
	});
}
