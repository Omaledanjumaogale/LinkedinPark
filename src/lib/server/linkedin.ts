import { randomUUID } from 'node:crypto';
import { serverEnv } from '$lib/server/env';
import { deleteKey, getJson, listKeys, putJson } from '$lib/server/r2';
import { actorSlug, isAdminActor, type Actor } from '$lib/server/auth';
import { ComposioError, listLinkedInAccounts, proxyLinkedIn, revokeAccount } from '$lib/server/composio';
import {
	LINKEDIN_DAILY_LIMIT,
	LINKEDIN_WINDOW_MS,
	countInQuotaWindow,
	nextQuotaResetAt
} from '$lib/linkedin-rules';

/**
 * LinkedIn integration through Composio.
 *
 * Composio is the token vault and LinkedIn API gateway. This module owns the
 * product rules: durable per-actor state in R2, one active organisation per
 * session, fresh account lists, a 3-posts-per-24h quota, a durable outbox and
 * a DLQ for failed background publishes.
 */

export const LINKEDIN_SERVICE = 'linkedin';
export const LINKEDIN_QUOTA_LIMIT = LINKEDIN_DAILY_LIMIT;
export const LINKEDIN_QUOTA_WINDOW_MS = LINKEDIN_WINDOW_MS;
export const OUTBOX_LEASE_MS = 90_000;
export const OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_BASE_BACKOFF_MS = 30_000;
export const OUTBOX_MAX_BACKOFF_MS = 10 * 60 * 1000;

export type ConnectionRecord = {
	id: string;
	status: string;
	toolkit: string;
	createdAt?: number;
};

export type CompanyPage = {
	id: string;
	organizationUrn: string;
	name: string;
	vanityName?: string | null;
	logoUrl?: string | null;
	role?: string | null;
};

export type PublicationSource = 'direct' | 'scheduled' | 'queue';
export type PublicationStatus = 'queued' | 'processing' | 'published' | 'failed' | 'dead' | 'cancelled';

export type Publication = {
	id: string;
	userId: string;
	authorUrn: string;
	organizationId: string | null;
	text: string;
	media?: MediaInput | null;
	source: PublicationSource;
	status: PublicationStatus;
	linkedInPostUrn: string | null;
	connectedAccountId: string | null;
	scheduledFor: number | null;
	createdAt: number;
	updatedAt: number;
	publishedAt: number | null;
	lastError: string | null;
	attempts: number;
};

export type OutboxStatus = 'pending' | 'processing' | 'done' | 'dead' | 'cancelled';

export type OutboxItem = {
	id: string;
	publicationId: string;
	userId: string;
	runAt: number;
	status: OutboxStatus;
	attempts: number;
	availableAt: number;
	leaseUntil: number | null;
	lastError: string | null;
	createdAt: number;
	updatedAt: number;
};

export type DlqItem = {
	id: string;
	publicationId: string;
	userId: string;
	failedAt: number;
	reason: string;
	attempts: number;
};

export type QuotaState = {
	limit: number;
	used: number;
	remaining: number;
	/** Super-admin accounts publish without the rolling 3-post cap. */
	unlimited?: boolean;
	windowMs: number;
	windowEndsAt: number | null;
};

export type ActorState = {
	activeConnectionId: string | null;
	activeOrganizationId: string | null;
	organizations: CompanyPage[];
	updatedAt: number;
};

export class LinkedInError extends Error {
	readonly code: string;
	readonly status: number;

	constructor(message: string, code = 'linkedin_error', status = 400) {
		super(message);
		this.name = 'LinkedInError';
		this.code = code;
		this.status = status;
	}
}

export function httpErrorFrom(error: unknown): { message: string; code: string; status: number } {
	if (error instanceof LinkedInError) return { message: error.message, code: error.code, status: error.status };
	if (error instanceof ComposioError) return { message: error.message, code: error.code, status: error.status };
	return { message: error instanceof Error ? error.message : String(error), code: 'internal_error', status: 500 };
}

function root(slug: string): string {
	return `linkedinpark/v1/linkedin/${slug}`;
}

function stateKey(slug: string): string {
	return `${root(slug)}/state.json`;
}

function publicationKey(slug: string, id: string): string {
	return `${root(slug)}/publications/${id}.json`;
}

function publicationsPrefix(slug: string): string {
	return `${root(slug)}/publications/`;
}

function outboxKey(slug: string, id: string): string {
	return `${root(slug)}/outbox/${id}.json`;
}

function outboxPrefix(slug: string): string {
	return `${root(slug)}/outbox/`;
}

function dlqKey(slug: string, id: string): string {
	return `${root(slug)}/dlq/${id}.json`;
}

function dlqPrefix(slug: string): string {
	return `${root(slug)}/dlq/`;
}

function usagePrefix(slug: string): string {
	return `${root(slug)}/usage/`;
}

function usageKey(slug: string, publicationId: string): string {
	return `${usagePrefix(slug)}${publicationId}.json`;
}

export async function registerActor(platform: App.Platform | undefined, actor: Actor): Promise<void> {
	await putJson(platform, `${root('')}actors/${actorSlug(actor)}.json`, {
		key: actor.key,
		userId: actor.userId,
		email: actor.email,
		name: actor.name,
		avatar: actor.avatar,
		role: actor.role,
		updatedAt: Date.now()
	});
}

export async function listActors(platform: App.Platform | undefined): Promise<Actor[]> {
	const keys = await listKeys(platform, `${root('')}actors/`);
	const records = await Promise.all(keys.map((key) => getJson<Actor & { updatedAt: number }>(platform, key)));
	return records
		.filter((record): record is Actor & { updatedAt: number } => record !== null && Boolean(record.userId))
		.map((record) => ({
			...record,
			key: record.key || `user:${record.userId}`,
			role: record.role || (record.email && record.email === serverEnv.superAdminEmail ? 'admin' : 'user'),
			avatar: record.avatar ?? null
		}));
}

export function defaultState(): ActorState {
	return { activeConnectionId: null, activeOrganizationId: null, organizations: [], updatedAt: Date.now() };
}

export async function readState(platform: App.Platform | undefined, actor: Actor): Promise<ActorState> {
	const slug = actorSlug(actor);
	return (await getJson<ActorState>(platform, stateKey(slug))) ?? defaultState();
}

export async function writeState(platform: App.Platform | undefined, actor: Actor, state: ActorState): Promise<void> {
	await putJson(platform, stateKey(actorSlug(actor)), { ...state, updatedAt: Date.now() });
}

export async function readPublications(platform: App.Platform | undefined, actor: Actor): Promise<Publication[]> {
	const slug = actorSlug(actor);
	const keys = await listKeys(platform, publicationsPrefix(slug));
	const records = await Promise.all(keys.map((key) => getJson<Publication>(platform, key)));
	return records
		.filter((record): record is Publication => Boolean(record))
		.sort((a, b) => b.createdAt - a.createdAt);
}

export async function readPublication(
	platform: App.Platform | undefined,
	actor: Actor,
	id: string
): Promise<Publication | null> {
	return getJson<Publication>(platform, publicationKey(actorSlug(actor), id));
}

export async function writePublication(platform: App.Platform | undefined, actor: Actor, publication: Publication): Promise<void> {
	await putJson(platform, publicationKey(actorSlug(actor), publication.id), publication);
}

export async function readOutboxItem(platform: App.Platform | undefined, actor: Actor, id: string): Promise<OutboxItem | null> {
	return getJson<OutboxItem>(platform, outboxKey(actorSlug(actor), id));
}

export async function writeOutbox(platform: App.Platform | undefined, actor: Actor, item: OutboxItem): Promise<void> {
	await putJson(platform, outboxKey(actorSlug(actor), item.id), item);
}

export async function readOutbox(platform: App.Platform | undefined, actor: Actor): Promise<OutboxItem[]> {
	const slug = actorSlug(actor);
	const keys = await listKeys(platform, outboxPrefix(slug));
	const items = await Promise.all(keys.map((key) => getJson<OutboxItem>(platform, key)));
	return items.filter((item): item is OutboxItem => Boolean(item)).sort((a, b) => a.runAt - b.runAt);
}

export async function writeDlq(platform: App.Platform | undefined, actor: Actor, item: DlqItem): Promise<void> {
	await putJson(platform, dlqKey(actorSlug(actor), item.id), item);
}

export async function readDlq(platform: App.Platform | undefined, actor: Actor): Promise<DlqItem[]> {
	const slug = actorSlug(actor);
	const keys = await listKeys(platform, dlqPrefix(slug));
	const items = await Promise.all(keys.map((key) => getJson<DlqItem>(platform, key)));
	return items.filter((item): item is DlqItem => Boolean(item)).sort((a, b) => b.failedAt - a.failedAt);
}

export async function connectionStatus(platform: App.Platform | undefined, actor: Actor) {
	const state = await readState(platform, actor);
	let connections: ConnectionRecord[] = [];
	let warning: string | null = null;

	try {
		connections = await listLinkedInAccounts(actor.userId);
	} catch (error) {
		warning = error instanceof Error ? error.message : String(error);
	}

	const activeConnection =
		connections.find((connection) => connection.id === state.activeConnectionId) ??
		connections.find((connection) => connection.status === 'ACTIVE') ??
		connections[0] ??
		(warning && state.activeConnectionId
			? { id: state.activeConnectionId, status: 'UNKNOWN', toolkit: 'linkedin' }
			: null);

	const nextState: ActorState = {
		...state,
		activeConnectionId: activeConnection?.id ?? null,
		organizations: activeConnection ? state.organizations : [],
		activeOrganizationId: activeConnection ? state.activeOrganizationId : null
	};
	if (
		nextState.activeConnectionId !== state.activeConnectionId ||
		(!activeConnection && (state.organizations.length > 0 || state.activeOrganizationId))
	) {
		await writeState(platform, actor, nextState);
	}

	const quota = await getQuota(platform, actor);
	return {
		connected: Boolean(activeConnection),
		connection: activeConnection,
		connections,
		activeOrganizationId: nextState.activeOrganizationId,
		organizations: nextState.organizations,
		quota,
		warning
	};
}

type UsageRecord = { publicationId?: string; at?: number; publishedAt?: number; status?: string };

/**
 * A reservation only proves an in-flight publish while it is fresh. If a worker
 * dies after reserving and before calling LinkedIn, the stale reservation must
 * not silently consume one of the user's three daily slots for 24 hours.
 */
export const QUOTA_RESERVATION_TTL_MS = 15 * 60 * 1000;

async function usageTimestamps(platform: App.Platform | undefined, actor: Actor, now = Date.now()): Promise<number[]> {
	const keys = await listKeys(platform, usagePrefix(actorSlug(actor)));
	const timestamps: number[] = [];
	for (const key of keys) {
		const record = await getJson<UsageRecord>(platform, key);
		const at = record?.at ?? record?.publishedAt;
		if (typeof at !== 'number' || !Number.isFinite(at)) continue;
		if (record?.status === 'reserved' && at < now - QUOTA_RESERVATION_TTL_MS) continue;
		timestamps.push(at);
	}
	return timestamps;
}

export async function getQuota(platform: App.Platform | undefined, actor: Actor, now = Date.now()): Promise<QuotaState> {
	const timestamps = await usageTimestamps(platform, actor, now);
	const used = countInQuotaWindow(timestamps, now);
	const unlimited = isAdminActor(actor);
	return {
		limit: LINKEDIN_QUOTA_LIMIT,
		used,
		remaining: unlimited ? LINKEDIN_QUOTA_LIMIT : Math.max(0, LINKEDIN_QUOTA_LIMIT - used),
		unlimited,
		windowMs: LINKEDIN_QUOTA_WINDOW_MS,
		windowEndsAt: nextQuotaResetAt(timestamps, now)
	};
}

export async function recordUsage(platform: App.Platform | undefined, actor: Actor, publicationId: string, publishedAt: number): Promise<void> {
	await putJson(platform, usageKey(actorSlug(actor), publicationId), {
		publicationId,
		at: publishedAt,
		publishedAt,
		status: 'published'
	});
}

/**
 * Reserves one slot before the provider call. The reservation is a normal
 * usage record keyed by publication id, so retries of the same post reuse it
 * and cannot silently consume a second slot. If the reservation pushes the
 * rolling window over the limit it is removed and the publish is rejected.
 */
export async function reserveQuota(
	platform: App.Platform | undefined,
	actor: Actor,
	publicationId: string,
	now = Date.now()
): Promise<{ created: boolean; quota: QuotaState }> {
	// The super admin is explicitly exempt from the customer quota. Enforcement
	// is keyed to the signed role on the actor, never to UI state or email text.
	if (isAdminActor(actor)) return { created: false, quota: await getQuota(platform, actor, now) };

	const key = usageKey(actorSlug(actor), publicationId);
	const existing = await getJson<UsageRecord>(platform, key);
	if (!existing) {
		await putJson(platform, key, { publicationId, at: now, status: 'reserved' });
	}
	const timestamps = await usageTimestamps(platform, actor, now);
	const used = countInQuotaWindow(timestamps, now);
	if (used > LINKEDIN_QUOTA_LIMIT) {
		if (!existing) await deleteKey(platform, key);
		throw new LinkedInError(
			`Daily LinkedIn limit reached (${LINKEDIN_QUOTA_LIMIT} posts in 24 hours). Try again after your quota window resets.`,
			'quota_exceeded',
			429
		);
	}
	return {
		created: !existing,
		quota: {
			limit: LINKEDIN_QUOTA_LIMIT,
			used,
			remaining: Math.max(0, LINKEDIN_QUOTA_LIMIT - used),
			windowMs: LINKEDIN_QUOTA_WINDOW_MS,
			windowEndsAt: nextQuotaResetAt(timestamps, now)
		}
	};
}

export async function releaseQuota(
	platform: App.Platform | undefined,
	actor: Actor,
	publicationId: string
): Promise<void> {
	await deleteKey(platform, usageKey(actorSlug(actor), publicationId));
}

export async function disconnect(platform: App.Platform | undefined, actor: Actor): Promise<void> {
	const state = await readState(platform, actor);
	if (state.activeConnectionId) {
		try {
			await revokeAccount(state.activeConnectionId);
		} catch {
			// The local disconnect still needs to win; a stale Composio record can be
			// cleaned up from the Composio dashboard.
		}
	}
	await writeState(platform, actor, defaultState());
}

type LinkedInApiError = { message: string; status: number; type?: string; serviceErrorCode?: number };

function asObject(value: unknown): Record<string, unknown> | null {
	if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
	return null;
}

function extractLinkedInError(data: unknown): LinkedInApiError | null {
	const record = asObject(data);
	if (!record) return null;
	const message =
		(typeof record.message === 'string' && record.message) ||
		(typeof record.error === 'string' && record.error) ||
		(typeof record.error_description === 'string' && record.error_description) ||
		null;
	const status = typeof record.status === 'number' ? record.status : 0;
	const serviceErrorCode = typeof record.serviceErrorCode === 'number' ? record.serviceErrorCode : undefined;
	if (!message && !status) return null;
	return { message: message || 'LinkedIn API request failed', status, serviceErrorCode };
}

export async function linkedInProxy(
	actor: Actor,
	state: ActorState,
	request: { endpoint: string; method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'; body?: unknown; query?: Record<string, string | number> }
): Promise<unknown> {
	if (!state.activeConnectionId) {
		throw new LinkedInError('Connect LinkedIn before publishing or loading Company Pages.', 'linkedin_not_connected', 409);
	}
	const result = await proxyLinkedIn({
		connectedAccountId: state.activeConnectionId,
		userId: actor.userId,
		endpoint: request.endpoint,
		method: request.method,
		body: request.body,
		query: request.query,
		headers: { 'LinkedIn-Version': serverEnv.linkedinApiVersion, 'X-Restli-Protocol-Version': '2.0.0' }
	});

	if (result.status < 200 || result.status >= 300) {
		const detail = extractLinkedInError(result.data);
		throw new LinkedInError(
			detail?.message ? `LinkedIn API ${result.status}: ${detail.message}` : `LinkedIn API request failed with status ${result.status}.`,
			'linkedin_api_error',
			result.status === 401 || result.status === 403 ? result.status : 502
		);
	}
	return result.data;
}

function pickString(...values: unknown[]): string | null {
	for (const value of values) {
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return null;
}

function logoFromOrganization(record: Record<string, unknown>): string | null {
	const logo = asObject(record.logoV2);
	const original = asObject(logo?.original);
	const cropped = asObject(logo?.cropped);
	const image = asObject(logo?.image);
	return pickString(original?.url, cropped?.url, image?.url, record.logoUrl, record.logo);
}

function normalizeOrganization(raw: unknown): CompanyPage | null {
	const record = asObject(raw);
	if (!record) return null;
	const organization = asObject(record.organization);
	const id = pickString(
		record.organization,
		organization?.id,
		record.id,
		record['organizationalTarget'],
		record.organizationalTarget
	)?.replace(/^urn:li:organization:/, '');
	if (!id) return null;
	const localized = asObject(record.localizedName) ?? asObject(record.name);
	const name =
		pickString(
			record.localizedName,
			record.name,
			localized?.localized,
			localized?.en_US,
			organization?.localizedName,
			organization?.name
		) ?? `Organization ${id}`;
	const role = pickString(record.role, record.roleAssignee, record.state, record.organizationalTargetRole);
	return {
		id,
		organizationUrn: `urn:li:organization:${id}`,
		name,
		vanityName: pickString(record.vanityName, organization?.vanityName),
		logoUrl: logoFromOrganization(record),
		role
	};
}

function extractOrganizationRecords(data: unknown): unknown[] {
	if (Array.isArray(data)) return data;
	const record = asObject(data);
	if (!record) return [];
	const elements = record.elements;
	if (Array.isArray(elements)) return elements;
	const results = record.results;
	if (Array.isArray(results)) return results;
	const items = record.items;
	if (Array.isArray(items)) return items;
	return [];
}

function organizationIdFromAcl(record: Record<string, unknown>): string | null {
	const direct = pickString(record.organization, record.organizationalTarget);
	if (direct) {
		const match = direct.match(/urn:li:organization:(\d+)/);
		if (match) return match[1];
		if (/^\d+$/.test(direct)) return direct;
	}
	return null;
}

async function fetchOrganizationDetails(actor: Actor, state: ActorState, ids: string[]): Promise<Map<string, CompanyPage>> {
	const map = new Map<string, CompanyPage>();
	const unique = Array.from(new Set(ids)).filter(Boolean).slice(0, 50);
	await Promise.all(
		unique.map(async (id) => {
			try {
				const data = await linkedInProxy(actor, state, {
					endpoint: `/v2/organizations/${encodeURIComponent(id)}`,
					method: 'GET',
					query: { projection: '(id,localizedName,vanityName,logoV2(original~:playableStreams))' }
				});
				const page = normalizeOrganization(data);
				if (page) map.set(id, page);
			} catch {
				// Some organisations are visible in ACLs but not readable in detail with
				// the current product permissions; the ACL-derived fallback keeps them
				// selectable instead of hiding an administered page.
			}
		})
	);
	return map;
}

export async function discoverCompanyPages(platform: App.Platform | undefined, actor: Actor): Promise<ActorState> {
	const state = await readState(platform, actor);
	if (!state.activeConnectionId) {
		throw new LinkedInError('Connect LinkedIn before discovering Company Pages.', 'linkedin_not_connected', 409);
	}

	const data = await linkedInProxy(actor, state, {
		endpoint: '/v2/organizationAcls',
		method: 'GET',
		query: {
			q: 'roleAssignee',
			role: 'ADMINISTRATOR',
			projection:
				'(elements*(organization~(id,localizedName,vanityName,logoV2(original~:playableStreams)),role,state,organizationalTarget))'
		}
	});

	const records = extractOrganizationRecords(data);
	const detailsNeeded: string[] = [];
	const pages: CompanyPage[] = [];
	for (const raw of records) {
		const record = asObject(raw);
		if (!record) continue;
		const aclState = pickString(record.state)?.toUpperCase();
		if (aclState && aclState !== 'APPROVED') continue;
		const projected = asObject(record['organization~']);
		const merged = projected ? { ...projected, ...record } : record;
		const normalized = normalizeOrganization(merged);
		const hasName = Boolean(
			pickString(merged.localizedName, merged.name, asObject(merged.localizedName)?.localized, asObject(merged.localizedName)?.en_US)
		);
		if (normalized && hasName) {
			pages.push(normalized);
			continue;
		}
		const id = normalized?.id ?? organizationIdFromAcl(record);
		if (id) detailsNeeded.push(id);
	}
	if (!records.length && detailsNeeded.length === 0) {
		// No ACL projection at all: fall back to the ACL list without a projection.
		const basic = await linkedInProxy(actor, state, {
			endpoint: '/v2/organizationAcls',
			method: 'GET',
			query: { q: 'roleAssignee', role: 'ADMINISTRATOR', state: 'APPROVED' }
		});
		for (const raw of extractOrganizationRecords(basic)) {
			const record = asObject(raw);
			if (!record) continue;
			const aclState = pickString(record.state)?.toUpperCase();
			if (aclState && aclState !== 'APPROVED') continue;
			const id = organizationIdFromAcl(record);
			if (id) detailsNeeded.push(id);
		}
	}
	if (detailsNeeded.length) {
		const details = await fetchOrganizationDetails(actor, state, detailsNeeded);
		for (const id of detailsNeeded) {
			const detail = details.get(id);
			if (detail) pages.push(detail);
			else pages.push({ id, organizationUrn: `urn:li:organization:${id}`, name: `Organization ${id}`, role: 'ADMINISTRATOR' });
		}
	}

	const deduped = Array.from(new Map(pages.map((page) => [page.id, page])).values()).sort((a, b) =>
		a.name.localeCompare(b.name)
	);
	const activeOrganizationId =
		deduped.find((page) => page.id === state.activeOrganizationId)?.id ?? deduped[0]?.id ?? null;
	const nextState: ActorState = { ...state, organizations: deduped, activeOrganizationId };
	await writeState(platform, actor, nextState);
	return nextState;
}

export async function selectCompanyPage(platform: App.Platform | undefined, actor: Actor, organizationId: string): Promise<ActorState> {
	const state = await readState(platform, actor);
	const selected = state.organizations.find((page) => page.id === organizationId);
	if (!selected) {
		throw new LinkedInError('Select a Company Page that was discovered for this LinkedIn connection.', 'organization_not_found', 404);
	}
	const nextState = { ...state, activeOrganizationId: organizationId };
	await writeState(platform, actor, nextState);
	return nextState;
}

export function normalizePostText(text: string): string {
	const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim();
	if (!normalized) throw new LinkedInError('Post text is required.', 'text_required', 400);
	if (normalized.length > 3000) {
		throw new LinkedInError('LinkedIn posts are limited to 3,000 characters.', 'text_too_long', 400);
	}
	return normalized;
}

function authorUrn(organizationId: string): string {
	return `urn:li:organization:${organizationId}`;
}

/**
 * A client may name an organisation explicitly, but only one returned by the
 * connected administrator's own Company Page discovery is publishable.
 */
function requireManagedOrganization(state: ActorState, organizationId: string): string {
	const allowed =
		/^\d{1,30}$/.test(organizationId) && state.organizations.some((page) => page.id === organizationId);
	if (!allowed) {
		throw new LinkedInError(
			'That Company Page is not available to this LinkedIn connection. Refresh pages and select one you administer.',
			'organization_not_allowed',
			403
		);
	}
	return organizationId;
}

export type MediaInput = { url: string; altText?: string | null };

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function isPrivateImageHost(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
	if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
		return true;
	}
	if (host === '::1' || host === '::' || host.startsWith('::ffff:') || /^(fc|fd|fe8|fe9|fea|feb)[0-9a-f]*:/.test(host)) {
		return true;
	}
	const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (!v4) return false;
	const octets = v4.slice(1).map(Number);
	if (octets.some((octet) => octet > 255)) return true;
	const [a, b, c] = octets;
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		a >= 224 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 192 && b === 0 && c === 0) ||
		(a === 198 && (b === 18 || b === 19))
	);
}

function assertFetchableImageUrl(raw: string): URL {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new LinkedInError('media.url must be an absolute HTTPS URL.', 'invalid_media_url', 400);
	}
	if (url.protocol !== 'https:') throw new LinkedInError('media.url must use HTTPS.', 'invalid_media_url', 400);
	if (url.port && url.port !== '443') {
		throw new LinkedInError('media.url must use the standard HTTPS port.', 'invalid_media_url', 400);
	}
	if (isPrivateImageHost(url.hostname)) {
		throw new LinkedInError('media.url must be publicly reachable.', 'invalid_media_url', 400);
	}
	return url;
}

/** Follows a small number of redirects, re-validating every hop against SSRF rules. */
async function fetchPublicImage(initial: URL): Promise<Response> {
	let current = initial;
	for (let hop = 0; hop <= 3; hop += 1) {
		let response: Response;
		try {
			response = await fetch(current, {
				headers: { accept: 'image/jpeg,image/png,image/gif' },
				redirect: 'manual',
				signal: AbortSignal.timeout(20_000)
			});
		} catch (error) {
			throw new LinkedInError(
				`Could not download the image: ${error instanceof Error ? error.message : String(error)}`,
				'media_download_failed',
				502
			);
		}
		if (![301, 302, 303, 307, 308].includes(response.status)) return response;
		const location = response.headers.get('location');
		if (!location) throw new LinkedInError('Image redirect had no destination.', 'media_download_failed', 502);
		current = assertFetchableImageUrl(new URL(location, current).toString());
	}
	throw new LinkedInError('Image URL redirected too many times.', 'media_download_failed', 502);
}

async function readImageBytes(source: Response): Promise<ArrayBuffer> {
	const declared = Number(source.headers.get('content-length') ?? 0);
	if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) {
		await source.body?.cancel();
		throw new LinkedInError('Images must be 8 MB or smaller.', 'media_too_large', 400);
	}
	if (!source.body) {
		const bytes = new Uint8Array(await source.arrayBuffer());
		if (bytes.byteLength > MAX_IMAGE_BYTES) throw new LinkedInError('Images must be 8 MB or smaller.', 'media_too_large', 400);
		return bytes.buffer as ArrayBuffer;
	}
	const reader = source.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		if (!value) continue;
		total += value.byteLength;
		if (total > MAX_IMAGE_BYTES) {
			await reader.cancel();
			throw new LinkedInError('Images must be 8 MB or smaller.', 'media_too_large', 400);
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes.buffer as ArrayBuffer;
}

/**
 * Uploads at most one image through the LinkedIn Images API. LinkedIn accepts
 * one image per post via content.media, so multiple images are rejected rather
 * than silently ignored. A failed upload fails the publish (and consumes no
 * quota) instead of publishing without the requested media.
 */
export async function uploadImage(
	actor: Actor,
	state: ActorState,
	ownerUrn: string,
	media: MediaInput
): Promise<{ imageUrn: string; altText: string | null }> {
	const url = assertFetchableImageUrl(media.url);
	const source = await fetchPublicImage(url);
	if (!source.ok) throw new LinkedInError(`Image download failed with status ${source.status}.`, 'media_download_failed', 502);
	const contentType = (source.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	if (!['image/jpeg', 'image/png', 'image/gif'].includes(contentType)) {
		await source.body?.cancel();
		throw new LinkedInError('LinkedIn accepts JPEG, PNG or GIF images.', 'unsupported_media_type', 400);
	}
	const bytes = await readImageBytes(source);

	const initialized = await linkedInProxy(actor, state, {
		endpoint: '/rest/images?action=initializeUpload',
		method: 'POST',
		body: { initializeUploadRequest: { owner: ownerUrn } }
	});
	const value = asObject(asObject(initialized)?.value);
	const uploadUrl = pickString(value?.uploadUrl);
	const imageUrn = pickString(value?.image);
	if (!uploadUrl || !imageUrn) {
		throw new LinkedInError('LinkedIn did not return an image upload URL.', 'media_initialize_failed', 502);
	}

	let uploaded: Response;
	try {
		uploaded = await fetch(uploadUrl, {
			method: 'PUT',
			headers: { 'content-type': contentType },
			body: bytes,
			signal: AbortSignal.timeout(60_000)
		});
	} catch (error) {
		throw new LinkedInError(`Image upload failed: ${error instanceof Error ? error.message : String(error)}`, 'media_upload_failed', 502);
	}
	if (!uploaded.ok) throw new LinkedInError(`Image upload failed with status ${uploaded.status}.`, 'media_upload_failed', 502);

	const altText = typeof media.altText === 'string' ? media.altText.trim().slice(0, 300) : '';
	return { imageUrn, altText: altText || null };
}



function postUrnFromResponse(result: unknown, headers: Record<string, string>): string | null {
	const headerId = headers['x-restli-id'] || headers['x-linkedin-id'];
	if (typeof headerId === 'string' && headerId.startsWith('urn:li:')) return headerId;
	const record = asObject(result);
	const id = pickString(record?.id, record?.postUrn, record?.urn);
	if (id?.startsWith('urn:li:')) return id;
	return null;
}

export async function publishTextPost(
	platform: App.Platform | undefined,
	actor: Actor,
	input: { text: string; organizationId?: string | null; source: PublicationSource; publicationId?: string; media?: MediaInput | null }
): Promise<{ publication: Publication; postUrn: string | null; raw: unknown; quota: QuotaState }> {
	const state = await readState(platform, actor);
	if (!state.activeConnectionId) {
		throw new LinkedInError('Connect LinkedIn before publishing.', 'linkedin_not_connected', 409);
	}
	const requestedOrganization = input.organizationId ?? state.activeOrganizationId;
	if (!requestedOrganization) {
		throw new LinkedInError('Select a Company Page before publishing.', 'organization_required', 409);
	}
	const organizationId = requireManagedOrganization(state, requestedOrganization);

	const text = normalizePostText(input.text);
	const existing = input.publicationId ? await readPublication(platform, actor, input.publicationId) : null;
	if (existing?.status === 'published' && existing.linkedInPostUrn) {
		return { publication: existing, postUrn: existing.linkedInPostUrn, raw: null, quota: await getQuota(platform, actor) };
	}
	const publicationId = input.publicationId ?? randomUUID();
	await reserveQuota(platform, actor, publicationId);
	let published = false;

	try {
	const uploaded = input.media?.url ? await uploadImage(actor, state, authorUrn(organizationId), input.media) : null;

	const now = Date.now();
	const publication: Publication = {
		id: publicationId,
		userId: actor.userId,
		authorUrn: authorUrn(organizationId),
		organizationId,
		text,
		media: input.media ?? existing?.media ?? null,
		source: input.source,
		status: 'processing',
		linkedInPostUrn: existing?.linkedInPostUrn ?? null,
		connectedAccountId: state.activeConnectionId,
		scheduledFor: existing?.scheduledFor ?? null,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now,
		publishedAt: existing?.publishedAt ?? null,
		lastError: null,
		attempts: (existing?.attempts ?? 0) + 1
	};
	await writePublication(platform, actor, publication);

	const author = authorUrn(organizationId);
	const body: Record<string, unknown> = {
		author,
		commentary: text,
		visibility: 'PUBLIC',
		distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
		lifecycleState: 'PUBLISHED',
		isReshareDisabledByAuthor: false
	};
	if (uploaded) {
		body.content = { media: { id: uploaded.imageUrn, ...(uploaded.altText ? { altText: uploaded.altText } : {}) } };
	}

	const result = await proxyLinkedIn({
		connectedAccountId: state.activeConnectionId,
		userId: actor.userId,
		endpoint: '/rest/posts',
		method: 'POST',
		body,
		headers: { 'LinkedIn-Version': serverEnv.linkedinApiVersion, 'X-Restli-Protocol-Version': '2.0.0' }
	});

	if (result.status < 200 || result.status >= 300) {
		const detail = extractLinkedInError(result.data);
		const message = detail?.message
			? `LinkedIn API ${result.status}: ${detail.message}`
			: `LinkedIn API request failed with status ${result.status}.`;
		const failed: Publication = { ...publication, status: 'failed', lastError: message, updatedAt: Date.now() };
		await writePublication(platform, actor, failed);
		throw new LinkedInError(message, 'linkedin_api_error', result.status === 401 || result.status === 403 ? result.status : 502);
	}

	const publishedAt = Date.now();
	const postUrn = postUrnFromResponse(result.data, result.headers);
	const completed: Publication = {
		...publication,
		status: 'published',
		linkedInPostUrn: postUrn,
		publishedAt,
		updatedAt: publishedAt,
		lastError: null
	};
	await writePublication(platform, actor, completed);
	published = true;
	await recordUsage(platform, actor, completed.id, publishedAt);
	const nextQuota = await getQuota(platform, actor, publishedAt);
	return { publication: completed, postUrn, raw: result.data, quota: nextQuota };
	} catch (error) {
		// A failed provider call, media upload or state write must not consume a
		// quota slot: only a completed publication keeps its reservation.
		if (!published) await releaseQuota(platform, actor, publicationId);
		throw error;
	}
}

export async function enqueuePublication(
	platform: App.Platform | undefined,
	actor: Actor,
	input: {
		text: string;
		organizationId?: string | null;
		source: PublicationSource;
		scheduledFor: number | null;
		id?: string;
		media?: MediaInput | null;
	}
): Promise<{ publication: Publication; outbox: OutboxItem }> {
	const state = await readState(platform, actor);
	if (!state.activeConnectionId) throw new LinkedInError('Connect LinkedIn before scheduling.', 'linkedin_not_connected', 409);
	const requestedOrganization = input.organizationId ?? state.activeOrganizationId;
	if (!requestedOrganization) {
		throw new LinkedInError('Select a Company Page before scheduling.', 'organization_required', 409);
	}
	const organizationId = requireManagedOrganization(state, requestedOrganization);

	const text = normalizePostText(input.text);
	const now = Date.now();
	const runAt = input.scheduledFor && input.scheduledFor > now ? input.scheduledFor : now;
	const publicationId = input.id ?? randomUUID();
	const publication: Publication = {
		id: publicationId,
		userId: actor.userId,
		authorUrn: authorUrn(organizationId),
		organizationId,
		text,
		media: input.media ?? null,
		source: input.source,
		status: 'queued',
		linkedInPostUrn: null,
		connectedAccountId: state.activeConnectionId,
		scheduledFor: runAt,
		createdAt: now,
		updatedAt: now,
		publishedAt: null,
		lastError: null,
		attempts: 0
	};
	const outbox: OutboxItem = {
		id: publicationId,
		publicationId,
		userId: actor.userId,
		runAt,
		status: 'pending',
		attempts: 0,
		availableAt: runAt,
		leaseUntil: null,
		lastError: null,
		createdAt: now,
		updatedAt: now
	};
	await writePublication(platform, actor, publication);
	await writeOutbox(platform, actor, outbox);
	await registerActor(platform, actor);
	return { publication, outbox };
}

function backoffMs(attempts: number): number {
	const exp = Math.min(OUTBOX_MAX_BACKOFF_MS, OUTBOX_BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1));
	const jitter = Math.floor(Math.random() * 5_000);
	return Math.min(OUTBOX_MAX_BACKOFF_MS, exp + jitter);
}

export async function runOutbox(platform: App.Platform | undefined, actor: Actor, limit = 10): Promise<{ processed: number; published: number; failed: number; dead: number }> {
	const now = Date.now();
	const due = (await readOutbox(platform, actor))
		.filter((item) => item.status === 'pending' && item.runAt <= now && item.availableAt <= now && (!item.leaseUntil || item.leaseUntil < now))
		.slice(0, limit);

	let processed = 0;
	let published = 0;
	let failed = 0;
	let dead = 0;

	for (const item of due) {
		const lease: OutboxItem = { ...item, status: 'processing', leaseUntil: Date.now() + OUTBOX_LEASE_MS, updatedAt: Date.now() };
		await writeOutbox(platform, actor, lease);
		processed += 1;

		try {
			const queued = await readPublication(platform, actor, item.publicationId);
			await publishTextPost(platform, actor, {
				text: queued?.text ?? '',
				organizationId: queued?.organizationId ?? null,
				media: queued?.media ?? null,
				source: 'queue',
				publicationId: item.publicationId
			});
			await writeOutbox(platform, actor, {
				...lease,
				status: 'done',
				leaseUntil: null,
				lastError: null,
				updatedAt: Date.now()
			});
			published += 1;
		} catch (error) {
			const info = httpErrorFrom(error);
			const attempts = item.attempts + 1;
			const publication = await readPublication(platform, actor, item.publicationId);
			if (publication) {
				await writePublication(platform, actor, {
					...publication,
					status: attempts >= OUTBOX_MAX_ATTEMPTS ? 'dead' : 'failed',
					lastError: info.message,
					attempts,
					updatedAt: Date.now()
				});
			}
			if (attempts >= OUTBOX_MAX_ATTEMPTS) {
				await writeOutbox(platform, actor, {
					...lease,
					status: 'dead',
					attempts,
					leaseUntil: null,
					lastError: info.message,
					updatedAt: Date.now()
				});
				await writeDlq(platform, actor, {
					id: item.id,
					publicationId: item.publicationId,
					userId: actor.userId,
					failedAt: Date.now(),
					reason: info.message,
					attempts
				});
				dead += 1;
			} else {
				await writeOutbox(platform, actor, {
					...lease,
					status: 'pending',
					attempts,
					availableAt: Date.now() + backoffMs(attempts),
					leaseUntil: null,
					lastError: info.message,
					updatedAt: Date.now()
				});
				failed += 1;
			}
		}
	}

	return { processed, published, failed, dead };
}

export async function statusPayload(platform: App.Platform | undefined, actor: Actor) {
	const connection = await connectionStatus(platform, actor);
	const publications = await readPublications(platform, actor);
	return {
		...connection,
		publications: publications.slice(0, 20)
	};
}
