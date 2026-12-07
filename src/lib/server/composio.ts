import { Composio } from '@composio/core';
import { serverEnv } from '$lib/server/env';

/**
 * Server-only Composio client.
 *
 * Composio owns the LinkedIn OAuth application and stores the provider tokens;
 * this application never receives or persists a LinkedIn access token. Every
 * call is scoped to an immutable userId (the Convex users._id in production,
 * the signed local user id in development).
 */

export type ComposioState = {
	configured: boolean;
	authConfig: boolean;
	webhook: boolean;
};

export function composioState(): ComposioState {
	return {
		configured: Boolean(serverEnv.composioApiKey),
		authConfig: Boolean(serverEnv.composioAuthConfigId),
		webhook: Boolean(serverEnv.composioWebhookSecret)
	};
}

export class ComposioError extends Error {
	readonly code: string;
	readonly status: number;

	constructor(message: string, code = 'composio_error', status = 502) {
		super(message);
		this.name = 'ComposioError';
		this.code = code;
		this.status = status;
	}
}

let client: Composio | null = null;

export function composio(): Composio {
	if (!serverEnv.composioApiKey) {
		throw new ComposioError(
			'COMPOSIO_API_KEY is not configured on this deployment.',
			'composio_not_configured',
			503
		);
	}
	if (!client) client = new Composio({ apiKey: serverEnv.composioApiKey });
	return client;
}

export function requireAuthConfig(): string {
	if (!serverEnv.composioAuthConfigId) {
		throw new ComposioError(
			'COMPOSIO_LINKEDIN_AUTH_CONFIG_ID is not configured. Create a LinkedIn auth config in Composio and set its id.',
			'composio_auth_config_missing',
			503
		);
	}
	return serverEnv.composioAuthConfigId;
}

export type ConnectedAccount = {
	id: string;
	status: string;
	toolkit: string;
	createdAt?: number;
};

function accountStatus(value: unknown): string {
	return typeof value === 'string' ? value.toUpperCase() : 'UNKNOWN';
}

export async function listLinkedInAccounts(userId: string): Promise<ConnectedAccount[]> {
	const response = (await composio().connectedAccounts.list({
		userIds: [userId],
		toolkitSlugs: ['linkedin']
	})) as unknown as {
		items?: Array<{
			id?: string;
			status?: string;
			createdAt?: string | number;
			toolkit?: { slug?: string };
			toolkitSlug?: string;
		}>;
	};
	const items = response.items ?? [];
	return items
		.filter((item) => {
			const slug = item.toolkit?.slug ?? item.toolkitSlug;
			return !slug || slug === 'linkedin';
		})
		.map((item) => ({
			id: String(item.id ?? ''),
			status: accountStatus(item.status),
			toolkit: item.toolkit?.slug ?? item.toolkitSlug ?? 'linkedin',
			createdAt: typeof item.createdAt === 'string' ? Date.parse(item.createdAt) : item.createdAt
		}))
		.filter((item) => item.id)
		.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export type LinkResult = { id: string; redirectUrl: string | null; status: string };

export async function createConnectionLink(userId: string, callbackUrl: string): Promise<LinkResult> {
	const request = (await composio().connectedAccounts.link(userId, requireAuthConfig(), {
		callbackUrl
	})) as { id?: string; redirectUrl?: string | null; status?: string };
	return {
		id: String(request.id ?? ''),
		redirectUrl: request.redirectUrl ?? null,
		status: accountStatus(request.status)
	};
}

export async function revokeAccount(connectedAccountId: string): Promise<void> {
	await composio().connectedAccounts.revoke(connectedAccountId);
}

export async function refreshAccount(connectedAccountId: string): Promise<void> {
	await composio().connectedAccounts.refresh(connectedAccountId);
}

export type ProxyRequest = {
	connectedAccountId: string;
	userId: string;
	endpoint: string;
	method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
	body?: unknown;
	headers?: Record<string, string>;
	query?: Record<string, string | number>;
};

export type ProxyResult = { status: number; data: unknown; headers: Record<string, string> };

export async function proxyLinkedIn(request: ProxyRequest): Promise<ProxyResult> {
	const parameters: Array<{ in: 'query' | 'header'; name: string; value: string | number }> = [];
	for (const [name, value] of Object.entries(request.headers ?? {})) parameters.push({ in: 'header', name, value });
	for (const [name, value] of Object.entries(request.query ?? {})) parameters.push({ in: 'query', name, value });

	let response: { status?: number; data?: unknown; headers?: Record<string, string> };
	try {
		response = (await composio().tools.proxyExecute({
			endpoint: request.endpoint,
			method: request.method,
			connectedAccountId: request.connectedAccountId,
			userId: request.userId,
			body: request.body,
			parameters: parameters.length ? parameters : undefined
		})) as typeof response;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new ComposioError(`Composio proxy request failed: ${message}`, 'composio_proxy_failed', 502);
	}

	return {
		status: Number(response.status ?? 0),
		data: response.data ?? null,
		headers: response.headers ?? {}
	};
}
