import type { RequestHandler } from './$types';
import { readSession, isSuperAdminEmail } from '$lib/server/identity';
import { hasActiveEntitlement, readEntitlement } from '$lib/server/entitlements';
import { USER_COOKIE, ADMIN_COOKIE, verifyAdminToken } from '$lib/server/session';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store, max-age=0' }
	});

export const GET: RequestHandler = async ({ cookies, platform }) => {
	const session = await readSession(cookies.get(USER_COOKIE));
	const adminGrant = await verifyAdminToken(cookies.get(ADMIN_COOKIE));
	const admin = adminGrant || Boolean(session && isSuperAdminEmail(session.email));

	if (!session) return json({ configured: true, user: null, admin: adminGrant }, adminGrant ? 200 : 401);

	// Server-authoritative entitlement: the super admin is unlimited by role;
	// everyone else needs an active Full Access pass (or a legacy active plan
	// recorded in the workspace snapshot).
	const unlimited = adminGrant || Boolean(session && isSuperAdminEmail(session.email)) || session.role === 'admin';
	const planActive = unlimited ? true : await hasActiveEntitlement(platform, session.id);
	const entitlement = unlimited ? null : await readEntitlement(platform, session.id);

	return json({
		configured: true,
		user: {
			id: session.id,
			email: session.email,
			name: session.name,
			avatar: session.avatar,
			role: session.role,
			provider: session.provider
		},
		admin,
		planActive,
		planExpiresAt: entitlement?.expiresAt ?? null
	});
};
