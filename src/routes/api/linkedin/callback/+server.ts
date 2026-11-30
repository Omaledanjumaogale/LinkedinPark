import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { resolveActor } from '$lib/server/auth';
import { listLinkedInAccounts } from '$lib/server/composio';
import { discoverCompanyPages, httpErrorFrom, readState, registerActor, writeState } from '$lib/server/linkedin';
import { deleteKey, getJson, putJson } from '$lib/server/r2';

type Pending = { nonce: string; userId: string; actorKey: string; createdAt: number; expiresAt: number };

function settingsUrl(message: string, tone: 'error' | 'ok' = 'error'): string {
	return `/app/settings?linkedin=${encodeURIComponent(message)}&tone=${tone}`;
}

/**
 * GET /api/linkedin/callback
 * Composio redirects here after the hosted LinkedIn OAuth flow. The signed-in
 * actor must match the pending nonce that started the flow.
 */
export const GET: RequestHandler = async ({ url, cookies, platform }) => {
	const nonce = url.searchParams.get('nonce') ?? url.searchParams.get('state') ?? '';
	if (!nonce) throw redirect(302, settingsUrl('LinkedIn sign-in was cancelled (missing state).'));

	const pending = await getJson<Pending>(platform, `linkedinpark/v1/linkedin/pending/${nonce}.json`);
	await deleteKey(platform, `linkedinpark/v1/linkedin/pending/${nonce}.json`);
	if (!pending || pending.expiresAt < Date.now()) {
		throw redirect(302, settingsUrl('This LinkedIn sign-in link has expired. Start the connection again.'));
	}

	const resolved = await resolveActor(cookies);
	if ('error' in resolved) throw redirect(302, settingsUrl(resolved.error));
	const { actor } = resolved;
	if (actor.userId !== pending.userId) {
		throw redirect(302, settingsUrl('LinkedIn sign-in belongs to a different session. Start again from Settings.'));
	}

	let accounts: Awaited<ReturnType<typeof listLinkedInAccounts>> = [];
	try {
		accounts = await listLinkedInAccounts(actor.userId);
	} catch (error) {
		throw redirect(302, settingsUrl(httpErrorFrom(error).message));
	}

	const fresh =
		accounts
			.filter((account) => account.status === 'ACTIVE')
			.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0] ?? null;
	if (!fresh) {
		throw redirect(
			302,
			settingsUrl('LinkedIn did not finish the connection. Approve access in the Composio window and try again.')
		);
	}

	const state = await readState(platform, actor);
	await writeState(platform, actor, { ...state, activeConnectionId: fresh.id, activeOrganizationId: null, organizations: [] });
	await registerActor(platform, actor);

	let pageCount = 0;
	try {
		const discovered = await discoverCompanyPages(platform, actor);
		pageCount = discovered.organizations.length;
	} catch (error) {
		throw redirect(
			302,
			settingsUrl(`LinkedIn connected, but Company Pages could not be loaded: ${httpErrorFrom(error).message}`)
		);
	}

	if (!pageCount) {
		throw redirect(
			302,
			settingsUrl(
				'LinkedIn connected, but no Company Pages were found. Confirm you are an admin and that r_organization_admin is approved for the Composio LinkedIn app.'
			)
		);
	}

	throw redirect(
		302,
		`/app/settings?linkedin=${encodeURIComponent(`LinkedIn connected — ${pageCount} Company Page(s) available.`)}&tone=ok`
	);
};
