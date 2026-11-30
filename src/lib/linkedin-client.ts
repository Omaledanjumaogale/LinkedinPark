/** Browser client for the LinkedIn integration endpoints. */

export type LinkedInQuota = {
	limit: number;
	used: number;
	remaining: number;
	windowMs?: number;
	windowEndsAt?: number | null;
};

export type LinkedInPage = {
	id: string;
	organizationUrn: string;
	name: string;
	vanityName?: string | null;
	logoUrl?: string | null;
	role?: string | null;
};

export type LinkedInPublication = {
	id: string;
	text: string;
	status: string;
	source: string;
	linkedInPostUrn: string | null;
	permalink?: string | null;
	publishedAt: number | null;
	scheduledFor: number | null;
	lastError: string | null;
	attempts: number;
};

export type LinkedInStatus = {
	ok: boolean;
	configured: boolean;
	authConfig?: boolean;
	webhook?: boolean;
	connected: boolean;
	requiresAuth?: boolean;
	code?: string;
	error?: string;
	warning?: string | null;
	connection?: { id: string; status: string } | null;
	activeOrganizationId?: string | null;
	organizations?: LinkedInPage[];
	quota: LinkedInQuota;
	publications?: LinkedInPublication[];
};

export class LinkedInApiError extends Error {
	readonly code: string;
	readonly status: number;

	constructor(message: string, code: string, status: number) {
		super(message);
		this.name = 'LinkedInApiError';
		this.code = code;
		this.status = status;
	}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await fetch(path, {
			credentials: 'same-origin',
			headers: { 'content-type': 'application/json' },
			...init
		});
	} catch {
		throw new LinkedInApiError('The network request failed. Check your connection and retry.', 'network_error', 0);
	}
	const data = (await response.json().catch(() => ({}))) as T & { ok?: boolean; error?: string; code?: string };
	if (!response.ok || data.ok === false) {
		throw new LinkedInApiError(
			data.error || `LinkedIn request failed with status ${response.status}.`,
			data.code || 'request_failed',
			response.status
		);
	}
	return data;
}

export function fetchLinkedInStatus(): Promise<LinkedInStatus> {
	// The status read also performs a small opportunistic drain of due scheduled
	// posts, so a workspace still publishes on time even if the external cron
	// runner is temporarily unavailable. The scheduled drain remains primary.
	return request<LinkedInStatus>('/api/linkedin/status?drain=1', { method: 'GET' });
}

export function startLinkedInConnect(): Promise<{ redirectUrl: string }> {
	return request<{ redirectUrl: string }>('/api/linkedin/connect', { method: 'POST', body: '{}' });
}

export function refreshLinkedInPages(): Promise<{ organizations: LinkedInPage[]; activeOrganizationId: string | null }> {
	return request('/api/linkedin/pages', { method: 'POST', body: '{}' });
}

export function selectLinkedInPage(organizationId: string): Promise<{ activeOrganizationId: string | null }> {
	return request('/api/linkedin/select', { method: 'POST', body: JSON.stringify({ organizationId }) });
}

export function disconnectLinkedIn(): Promise<{ ok: true }> {
	return request('/api/linkedin/disconnect', { method: 'POST', body: '{}' });
}

export function publishLinkedInPost(input: { text: string; postId?: string }): Promise<{
	postUrn: string | null;
	permalink: string | null;
	quota: LinkedInQuota;
	publication: LinkedInPublication;
}> {
	return request('/api/linkedin/publish', { method: 'POST', body: JSON.stringify(input) });
}

export function scheduleLinkedInPost(input: { text: string; scheduledFor: string; postId?: string }): Promise<{
	publication: LinkedInPublication;
}> {
	return request('/api/linkedin/schedule', { method: 'POST', body: JSON.stringify(input) });
}

export function cancelLinkedInPost(id: string): Promise<{ publication: LinkedInPublication }> {
	return request('/api/linkedin/cancel', { method: 'POST', body: JSON.stringify({ id }) });
}

export async function enterDemoWorkspace(): Promise<void> {
	await request('/api/auth/demo', { method: 'POST', body: '{}' });
}
