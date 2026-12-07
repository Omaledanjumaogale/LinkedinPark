import { serverEnv } from '$lib/server/env';
import { getJson, putJson } from '$lib/server/r2';

/**
 * GuruBot connector (central E-WIN agent OS).
 *
 * Two directions exist, and both are honest about their state:
 *
 *  1. Inbound — GuruBot/the central hub signs implementation instructions and
 *     posts them to /api/hub/instructions. That channel is live only when
 *     HUB_INSTRUCTION_SECRET is configured on both sides (see hub.ts).
 *  2. Outbound — this connector posts a structured handoff brief (workspace
 *     health, open blockers, requested review) to the exact HTTPS endpoint in
 *     GURUBOT_HANDOFF_URL. No endpoint is guessed: without the variable the
 *     connector reports configured:false and never pretends to be connected.
 *
 * Tokens are read from the server environment and never returned, logged or
 * written to R2. Only the outcome of the most recent handoff is persisted.
 */

const LAST_KEY = 'gurubot/last-handoff.json';

export type GurubotHandoffRecord = {
	briefId: string;
	at: number;
	ok: boolean;
	status: number | null;
	error: string | null;
	requestedBy: string;
};

export type GurubotStatus = {
	configured: boolean;
	endpointHost: string | null;
	agentId: string;
	workspaceId: string | null;
	missing: string[];
	inbound: { configured: boolean; channel: string };
	lastHandoff: GurubotHandoffRecord | null;
};

function endpointHost(): string | null {
	const raw = serverEnv.gurubotHandoffUrl;
	if (!raw) return null;
	try {
		return new URL(raw).host;
	} catch {
		return null;
	}
}

export function gurubotConfigured(): boolean {
	return Boolean(serverEnv.gurubotHandoffUrl && serverEnv.gurubotToken);
}

export function gurubotMissing(): string[] {
	const missing: string[] = [];
	if (!serverEnv.gurubotHandoffUrl) missing.push('GURUBOT_HANDOFF_URL');
	if (!serverEnv.gurubotToken) missing.push('GURUBOT_API_TOKEN');
	return missing;
}

export async function gurubotStatus(platform: App.Platform | undefined): Promise<GurubotStatus> {
	const last = await getJson<GurubotHandoffRecord>(platform, LAST_KEY);
	return {
		configured: gurubotConfigured(),
		endpointHost: endpointHost(),
		agentId: serverEnv.gurubotAgentId,
		workspaceId: serverEnv.gurubotWorkspaceId || null,
		missing: gurubotMissing(),
		inbound: { configured: Boolean(serverEnv.hubInstructionSecret), channel: '/api/hub/instructions' },
		lastHandoff: last
	};
}

export type HandoffInput = {
	brief: string;
	context?: Record<string, unknown>;
	requestedBy: string;
};

export type HandoffResult = { ok: boolean; configured: boolean; briefId: string; status: number | null; error: string | null };

/**
 * Send one handoff brief to GuruBot. The request is time-boxed so a stalled
 * central endpoint can never hold a page request open.
 */
export async function handoffToGurubot(platform: App.Platform | undefined, input: HandoffInput): Promise<HandoffResult> {
	const briefId = crypto.randomUUID();
	if (!gurubotConfigured()) {
		return { ok: false, configured: false, briefId, status: null, error: `Not configured (missing ${gurubotMissing().join(', ')})` };
	}
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 8000);
	let status: number | null = null;
	let error: string | null = null;
	try {
		const response = await fetch(serverEnv.gurubotHandoffUrl, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json',
				authorization: `Bearer ${serverEnv.gurubotToken}`
			},
			body: JSON.stringify({
				source: 'linkedinpark',
				briefId,
				agentId: serverEnv.gurubotAgentId,
				workspaceId: serverEnv.gurubotWorkspaceId || null,
				requestedBy: input.requestedBy,
				requestedAt: new Date().toISOString(),
				brief: input.brief,
				context: input.context ?? {}
			}),
			signal: controller.signal
		});
		status = response.status;
		if (!response.ok) error = `GuruBot responded ${response.status}`;
	} catch (cause) {
		error = cause instanceof Error ? cause.message.slice(0, 240) : 'GuruBot handoff failed';
	} finally {
		clearTimeout(timer);
	}
	const record: GurubotHandoffRecord = {
		briefId,
		at: Date.now(),
		ok: !error,
		status,
		error,
		requestedBy: input.requestedBy
	};
	await putJson(platform, LAST_KEY, record);
	return { ok: record.ok, configured: true, briefId, status, error };
}
