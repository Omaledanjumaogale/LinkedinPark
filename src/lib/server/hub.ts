import { serverEnv } from '$lib/server/env';
import { getJson, listKeys, putJson } from '$lib/server/r2';

type Platform = import('@sveltejs/kit').RequestEvent['platform'];

/**
 * Central-hub instruction intake (Master Prompt v2 §29.3).
 *
 * The GuruBot agent OS may send versioned implementation/upgrade instructions
 * to this platform through a signed request lifecycle:
 *
 *   received → validated → scoped → approved → executing → …
 *
 * Safe integration without external credentials: instructions are accepted
 * only when signed with HUB_INSTRUCTION_SECRET (HMAC-SHA256 over the raw body,
 * `x-hub-signature: sha256=<hex>`), deduplicated by delivery id, expiry-
 * checked and scoped to an explicit repository identity + commit SHA. Nothing
 * executes automatically — records land in a durable queue for super-admin
 * review. No secret is ever returned or logged.
 */

export type HubInstructionStatus =
	| 'received'
	| 'validated'
	| 'scoped'
	| 'approved'
	| 'executing'
	| 'tests_running'
	| 'review_required'
	| 'merged'
	| 'deployed'
	| 'verified'
	| 'rejected'
	| 'blocked'
	| 'failed'
	| 'cancelled';

export type HubInstruction = {
	requestId: string;
	deliveryId: string;
	targetPlatform: string;
	targetRepo: string;
	baseCommitSha: string;
	title: string;
	summary: string;
	scope: string[];
	outcome: string;
	expiresAt: number;
	policyVersion: string;
	status: HubInstructionStatus;
	statusHistory: { status: HubInstructionStatus; at: number }[];
	receivedAt: number;
};

const PREFIX = 'hub/instructions/';

export function hubConfigured(): boolean {
	return Boolean(serverEnv.hubInstructionSecret);
}

/** Constant-time HMAC-SHA256 signature check over the raw request body. */
export async function verifyHubSignature(rawBody: string, signatureHeader: string | null): Promise<boolean> {
	const secret = serverEnv.hubInstructionSecret;
	if (!secret) return false;
	if (!signatureHeader?.startsWith('sha256=')) return false;
	const provided = signatureHeader.slice(7).trim().toLowerCase();
	try {
		const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
		const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
		const expected = Array.from(new Uint8Array(mac))
			.map((b) => b.toString(16).padStart(2, '0'))
			.join('');
		if (expected.length !== provided.length) return false;
		let diff = 0;
		for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
		return diff === 0;
	} catch {
		return false;
	}
}

export type ValidateResult =
	| { ok: true; instruction: HubInstruction; duplicate: boolean }
	| { ok: false; error: string; code: string };

export async function validateAndStore(platform: Platform | undefined, raw: unknown): Promise<ValidateResult> {
	const body = raw as Record<string, unknown>;
	const now = Date.now();

	const requestId = String(body.requestId ?? '').trim();
	const deliveryId = String(body.deliveryId ?? '').trim();
	const targetPlatform = String(body.targetPlatform ?? '').trim();
	const targetRepo = String(body.targetRepo ?? '').trim();
	const baseCommitSha = String(body.baseCommitSha ?? '').trim();
	const expiresAt = Number(body.expiresAt ?? 0);
	const title = String(body.title ?? '').trim();
	const summary = String(body.summary ?? '').trim();

	if (!requestId || !deliveryId || !targetPlatform || !targetRepo || !baseCommitSha) {
		return { ok: false, error: 'requestId, deliveryId, targetPlatform, targetRepo and baseCommitSha are required', code: 'invalid_instruction' };
	}
	if (!/^[0-9a-f]{7,40}$/i.test(baseCommitSha)) {
		return { ok: false, error: 'baseCommitSha must be a git SHA', code: 'invalid_instruction' };
	}
	if (!expiresAt || expiresAt < now) {
		return { ok: false, error: 'Instruction is expired or missing expiresAt', code: 'expired' };
	}
	if (targetPlatform !== 'linkedinpark' || !/Omaledanjumaogale\/LinkedinPark$/i.test(targetRepo)) {
		return { ok: false, error: `Instruction targets ${targetPlatform}/${targetRepo}; this endpoint only accepts Omaledanjumaogale/LinkedinPark`, code: 'wrong_target' };
	}

	if (platform) {
		const existing = await getJson<HubInstruction>(platform, `${PREFIX}${deliveryId}`);
		if (existing) return { ok: true, instruction: existing, duplicate: true };
	}

	const instruction: HubInstruction = {
		requestId,
		deliveryId,
		targetPlatform,
		targetRepo,
		baseCommitSha,
		title: title.slice(0, 200),
		summary: summary.slice(0, 2000),
		scope: Array.isArray(body.scope) ? body.scope.map((s) => String(s).slice(0, 200)) : [],
		outcome: String(body.outcome ?? '').slice(0, 2000),
		expiresAt,
		policyVersion: String(body.policyVersion ?? 'hub-instructions-v1'),
		status: 'received',
		statusHistory: [{ status: 'received', at: now }],
		receivedAt: now
	};

	if (platform) await putJson(platform, `${PREFIX}${deliveryId}`, instruction);
	return { ok: true, instruction, duplicate: false };
}

export async function listInstructions(platform: Platform | undefined, limit = 50): Promise<HubInstruction[]> {
	if (!platform) return [];
	const keys = await listKeys(platform, PREFIX, limit);
	const out: HubInstruction[] = [];
	for (const key of keys) {
		const record = await getJson<HubInstruction>(platform, key);
		if (record) out.push(record);
	}
	return out.sort((a, b) => b.receivedAt - a.receivedAt);
}
