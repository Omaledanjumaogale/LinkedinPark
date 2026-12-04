import type { Cookies } from '@sveltejs/kit';
import { isSuperAdminEmail, readSession, type IdentityRole } from '$lib/server/identity';
import { USER_COOKIE } from '$lib/server/session';

/**
 * Resolve the acting identity for every authenticated read and write.
 *
 * The session cookie is a signed, expiring identity token verified in the
 * Worker, so auth never depends on a third-party control plane being online.
 * Demo identities were removed in the production cutover: the ways into a
 * workspace are a verified Google or GitHub account or a PBKDF2-hashed email
 * + password credential. RBAC: role 'admin' is derived only from the
 * configured SUPER_ADMIN_EMAIL, and admin-only endpoints additionally require
 * the separate short-lived lp_admin console grant.
 */

export type Actor = {
	/** Stable storage key, e.g. `user:usr_abc123`. */
	key: string;
	/** Immutable identity handed to Composio as userId. */
	userId: string;
	email: string;
	name: string;
	avatar: string | null;
	role: IdentityRole;
};

export type ActorFailure = { error: string; code: string; status: number };

export function actorSlug(actor: Actor): string {
	return actor.key.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function isAdminActor(actor: Actor): boolean {
	return actor.role === 'admin' || isSuperAdminEmail(actor.email);
}

export async function resolveActor(cookies: Cookies): Promise<{ actor: Actor } | ActorFailure> {
	const session = await readSession(cookies.get(USER_COOKIE));
	if (session) {
		return {
			actor: {
				key: `user:${session.id}`,
				userId: session.id,
				email: session.email,
				name: session.name,
				avatar: session.avatar,
				role: session.role
			}
		};
	}
	return {
		error: 'Sign in to continue.',
		code: 'sign_in_required',
		status: 401
	};
}
