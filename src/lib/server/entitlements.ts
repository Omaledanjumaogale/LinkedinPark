import { getJson, putJson } from '$lib/server/r2';

/**
 * Server-authoritative Full Access entitlements (RBAC).
 *
 * The central E-WIN checkout is the only way a regular account becomes
 * entitled: a successful ₦5,000 / 14-day payment writes an entitlement record
 * here through the signed payment webhook. The super admin never needs one —
 * their access is unlimited by role.
 *
 * The record also patches the buyer's workspace snapshot when one already
 * exists, so an active plan appears everywhere at once.
 */

export const PASS_DAYS = 14;
export const PASS_PRICE_KOBO = 500_000;

export type Entitlement = {
	userId: string;
	email: string;
	status: 'active';
	paymentId: string;
	productId: string;
	startedAt: number;
	expiresAt: number;
	renewals: number;
};

function entitlementKey(userId: string): string {
	return `identity/entitlements/${userId.replace(/[^a-z0-9_]/gi, '')}.json`;
}

function workspaceKey(userId: string): string {
	return `workspace-state/users/${userId.replace(/[^a-z0-9_]/gi, '')}.json`;
}

/** Activate (or extend) Full Access for a buyer after a successful payment. */
export async function grantSubscription(
	platform: App.Platform | undefined,
	buyer: { id: string; email: string },
	paymentId: string,
	productId: string
): Promise<Entitlement> {
	const existing = await getJson<Entitlement>(platform, entitlementKey(buyer.id));
	const now = Date.now();
	// A payment during an active pass extends from the current expiry; a fresh
	// payment starts a new 14-day window.
	const base = existing && existing.expiresAt > now ? existing.expiresAt : now;
	const entitlement: Entitlement = {
		userId: buyer.id,
		email: buyer.email,
		status: 'active',
		paymentId,
		productId,
		startedAt: existing?.startedAt ?? now,
		expiresAt: base + PASS_DAYS * 86_400_000,
		renewals: (existing?.renewals ?? 0) + 1
	};
	await putJson(platform, entitlementKey(buyer.id), entitlement);

	// Mirror the activation into the workspace snapshot when one exists so the
	// shell, billing page and admin console agree without a client round-trip.
	const state = await getJson<{ workspace?: { plan?: Record<string, unknown> }; [key: string]: unknown }>(platform, workspaceKey(buyer.id));
	if (state?.workspace) {
		const plan = { ...(state.workspace.plan ?? {}), status: 'active', renewal: new Date(entitlement.expiresAt).toISOString().slice(0, 10) };
		await putJson(platform, workspaceKey(buyer.id), { ...state, workspace: { ...state.workspace, plan } });
	}
	return entitlement;
}

/**
 * Is the account entitled right now? Falls back to the workspace snapshot's
 * plan status for accounts activated before entitlement records existed.
 */
export async function hasActiveEntitlement(platform: App.Platform | undefined, userId: string): Promise<boolean> {
	const entitlement = await getJson<Entitlement>(platform, entitlementKey(userId));
	if (entitlement) return entitlement.expiresAt > Date.now();
	const state = await getJson<{ workspace?: { plan?: { status?: string } } }>(platform, workspaceKey(userId));
	return state?.workspace?.plan?.status === 'active';
}

export async function readEntitlement(platform: App.Platform | undefined, userId: string): Promise<Entitlement | null> {
	return getJson<Entitlement>(platform, entitlementKey(userId));
}
