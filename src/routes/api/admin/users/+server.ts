import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { verifyAdminRequest } from '$lib/server/session';
import { listUsers, recordAudit } from '$lib/server/identity';
import { readEntitlement } from '$lib/server/entitlements';
import { deleteKey, getJson, listKeys, putJson } from '$lib/server/r2';

/**
 * Super-admin user-state management (§26/§29 RBAC).
 *
 * GET   — every account with its live entitlement, provider, referral chain
 *         and workspace plan snapshot.
 * PATCH — console controls over account state:
 *           grant  { days }          → activate/extend Full Access (14d default)
 *           revoke                    → end the pass immediately
 *           resetWorkspace            → clear the account's stored workspace snapshot
 * Every action is audit-logged and scoped to an exact user id. Only the
 * super admin may call this.
 */

const jsonHeaders = { 'content-type': 'application/json', 'cache-control': 'no-store' };

function workspaceKey(userId: string): string {
	return `workspace-state/users/${userId.replace(/[^a-z0-9_]/gi, '')}.json`;
}

export const GET: RequestHandler = async ({ cookies, platform }) => {
	if (!(await verifyAdminRequest(cookies))) {
		return json({ ok: false, error: 'Super-admin console session required.', code: 'admin_required' }, 401);
	}

	const users = await listUsers(platform);
	const rows = await Promise.all(
		users.map(async (user) => {
			const entitlement = await readEntitlement(platform, user.id);
			const state = await getJson<{ workspace?: { name?: string; plan?: { status?: string } } }>(platform, workspaceKey(user.id));
			return {
				id: user.id,
				email: user.email,
				name: user.name,
				role: user.role,
				provider: user.provider,
				referralCode: user.referralCode,
				referredByCode: user.referredByCode,
				createdAt: user.createdAt,
				lastLoginAt: user.lastLoginAt,
				entitlement: entitlement
					? { status: 'active', expiresAt: entitlement.expiresAt, renewals: entitlement.renewals, paymentId: entitlement.paymentId }
					: null,
				planStatus: entitlement?.expiresAt && entitlement.expiresAt > Date.now() ? 'active' : (state?.workspace?.plan?.status ?? 'none'),
				workspaceName: state?.workspace?.name ?? null,
				hasWorkspaceState: Boolean(state)
			};
		})
	);

	return json({ ok: true, users: rows.sort((a, b) => b.lastLoginAt - a.lastLoginAt) });
};

export const PATCH: RequestHandler = async ({ cookies, request, platform }) => {
	if (!(await verifyAdminRequest(cookies))) {
		return json({ ok: false, error: 'Super-admin console session required.', code: 'admin_required' }, 401);
	}

	let body: { userId?: string; action?: string; days?: number };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON.' }, 400);
	}

	const userId = String(body.userId ?? '').trim();
	const action = String(body.action ?? '').trim();
	if (!/^usr_[a-z0-9]{6,40}$/i.test(userId)) {
		return json({ ok: false, error: 'A valid userId is required.' }, 400);
	}

	const users = await listUsers(platform);
	const user = users.find((entry) => entry.id === userId);
	if (!user) return json({ ok: false, error: 'Account not found.' }, 404);

	const now = Date.now();

	if (action === 'grant' || action === 'extend') {
		const days = Math.min(180, Math.max(1, Math.round(Number(body.days) || 14)));
		const existing = await readEntitlement(platform, userId);
		const base = existing && existing.expiresAt > now ? existing.expiresAt : now;
		const entitlement = {
			userId,
			email: user.email,
			status: 'active' as const,
			paymentId: `admin-grant-${now}`,
			productId: 'full-access-14d',
			startedAt: existing?.startedAt ?? now,
			expiresAt: base + days * 86_400_000,
			renewals: (existing?.renewals ?? 0) + 1
		};
		await putJson(platform, `identity/entitlements/${userId.replace(/[^a-z0-9_]/gi, '')}.json`, entitlement);
		const state = await getJson<{ workspace?: { plan?: Record<string, unknown> }; [key: string]: unknown }>(platform, workspaceKey(userId));
		if (state?.workspace) {
			const plan = { ...(state.workspace.plan ?? {}), status: 'active', renewal: new Date(entitlement.expiresAt).toISOString().slice(0, 10) };
			await putJson(platform, workspaceKey(userId), { ...state, workspace: { ...state.workspace, plan } });
		}
		await recordAudit(platform, 'super-admin', 'user.grant', `${user.email} · Full Access +${days}d`);
		return json({ ok: true, action, entitlement });
	}

	if (action === 'revoke') {
		await deleteKey(platform, `identity/entitlements/${userId.replace(/[^a-z0-9_]/gi, '')}.json`);
		const state = await getJson<{ workspace?: { plan?: Record<string, unknown> }; [key: string]: unknown }>(platform, workspaceKey(userId));
		if (state?.workspace) {
			const plan = { ...(state.workspace.plan ?? {}), status: 'locked' };
			await putJson(platform, workspaceKey(userId), { ...state, workspace: { ...state.workspace, plan } });
		}
		await recordAudit(platform, 'super-admin', 'user.revoke', `${user.email} · Full Access revoked`);
		return json({ ok: true, action });
	}

	if (action === 'resetWorkspace') {
		const keys = await listKeys(platform, `workspace-state/users/`, 500);
		const match = keys.find((key) => key.includes(userId.replace(/[^a-z0-9_]/gi, '')));
		if (match) await deleteKey(platform, match);
		await recordAudit(platform, 'super-admin', 'user.reset_workspace', `${user.email} · workspace snapshot cleared`);
		return json({ ok: true, action });
	}

	return json({ ok: false, error: 'Unknown action. Use grant, extend, revoke or resetWorkspace.' }, 400);
};
