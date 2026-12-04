import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { serverEnv } from '$lib/server/env';
import { isSuperAdminEmail, listAudit, listUsers, normalizeEmail, readSession, recordAudit, safeEqual, type StoredUser } from '$lib/server/identity';
import { getJson, listKeys } from '$lib/server/r2';
import { affiliateTotals, listAllCommissions } from '$lib/server/referral';
import { ADMIN_COOKIE, clearAdminCookie, clearUserCookie, newAdminToken, setAdminCookie, USER_COOKIE, verifyAdminToken } from '$lib/server/session';

// The admin console must never be prerendered: it reads sessions per request.
export const prerender = false;

type WorkspaceRow = {
	id: string;
	name: string;
	ownerEmail: string;
	plan: string;
	planStatus: string;
	posts: number;
	published: number;
	onboarded: boolean;
	lastSeen: number;
};

export const load: PageServerLoad = async ({ cookies, platform }) => {
	const configured = Boolean(serverEnv.superAdminEmail && serverEnv.superAdminPassword);
	const session = await readSession(cookies.get(USER_COOKIE));
	const adminSession = await verifyAdminToken(cookies.get(ADMIN_COOKIE));
	const authed = adminSession || Boolean(session && isSuperAdminEmail(session.email));

	if (!authed) {
		return {
			authed: false,
			configured,
			adminEmail: serverEnv.superAdminEmail,
			adminName: serverEnv.superAdminName,
			adminTitle: serverEnv.superAdminTitle,
			stats: null,
			workspaces: [],
			audits: [],
			commissions: [],
			sessionEmail: null
		};
	}

	const users = await listUsers(platform);
	const workspaceKeys = await listKeys(platform, 'workspace-state/users/');
	const workspaces: WorkspaceRow[] = [];
	const limit = workspaceKeys.slice(0, 100);
	for (const key of limit) {
		const state = await getJson<{
			workspace?: { name?: string; plan?: { plan?: string; status?: string } };
			posts?: { status?: string }[];
			onboarded?: boolean;
		}>(platform, key);
		if (!state) continue;
		const owner = users.find((user) => key.includes(user.id));
		const posts = Array.isArray(state.posts) ? state.posts : [];
		workspaces.push({
			id: owner?.id ?? key.split('/').pop()?.replace('.json', '') ?? key,
			name: state.workspace?.name || 'Untitled workspace',
			ownerEmail: owner?.email ?? '—',
			plan: state.workspace?.plan?.plan ?? 'Full Access',
			planStatus: state.workspace?.plan?.status ?? 'active',
			posts: posts.length,
			published: posts.filter((post) => post.status === 'Published').length,
			onboarded: Boolean(state.onboarded),
			lastSeen: owner?.lastLoginAt ?? 0
		});
	}
	workspaces.sort((a, b) => b.lastSeen - a.lastSeen);

	const [audits, affiliate, commissions] = await Promise.all([
		listAudit(platform, 25),
		affiliateTotals(platform),
		listAllCommissions(platform, 20)
	]);
	const stats: Record<string, number> = {
		accounts: users.length,
		admins: users.filter((user: StoredUser) => user.role === 'admin').length,
		workspaces: workspaces.length,
		onboarded: workspaces.filter((workspace) => workspace.onboarded).length,
		posts: workspaces.reduce((sum, workspace) => sum + workspace.posts, 0),
		published: workspaces.reduce((sum, workspace) => sum + workspace.published, 0),
		partners: affiliate.partners,
		attributed: affiliate.attributed,
		commissionNaira: Math.round(affiliate.commissionKobo / 100),
		commissionPendingNaira: Math.round(affiliate.pendingKobo / 100)
	};

	return {
		authed: true,
		configured,
		adminEmail: serverEnv.superAdminEmail,
		adminName: serverEnv.superAdminName,
			adminTitle: serverEnv.superAdminTitle,
		stats,
		users: users.map((user) => ({
			email: user.email,
			name: user.name,
			role: user.role,
			provider: user.provider,
			referralCode: user.referralCode,
			referredByCode: user.referredByCode,
			planStatus: workspaces.find((workspace) => workspace.ownerEmail === user.email)?.planStatus ?? 'unknown',
			lastLoginAt: user.lastLoginAt,
			createdAt: user.createdAt
		})),
		workspaces,
		audits,
		commissions,
		sessionEmail: session?.email ?? null
	};
};

export const actions: Actions = {
	signin: async ({ cookies, request, platform }) => {
		const form = await request.formData();
		const email = normalizeEmail(String(form.get('email') ?? ''));
		const password = String(form.get('password') ?? '');

		if (!serverEnv.superAdminEmail || !serverEnv.superAdminPassword) {
			return fail(501, { message: 'Super-admin console is not configured on this deployment' });
		}
		if (email !== serverEnv.superAdminEmail || !safeEqual(password, serverEnv.superAdminPassword)) {
			await recordAudit(platform, email || 'unknown', 'admin.login_failed', 'Invalid super-admin credentials');
			return fail(401, { message: 'Invalid credentials' });
		}

		setAdminCookie(cookies, await newAdminToken(email));
		await recordAudit(platform, email, 'admin.signin', 'Super-admin console session created');
		return { success: true };
	},
	signout: async ({ cookies, platform }) => {
		const session = await readSession(cookies.get(USER_COOKIE));
		if (session) await recordAudit(platform, session.email, 'admin.signout', 'Super-admin console session ended');
		clearAdminCookie(cookies);
		clearUserCookie(cookies);
		return { success: true };
	}
};
