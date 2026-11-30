/**
 * Composio/Svix webhook signature verification.
 *
 * Kept dependency-free and browser/Worker compatible so the same code can be
 * tested under Node and executed on Cloudflare Workers.
 */

export const WEBHOOK_TOLERANCE_SECONDS = 300;

function base64Bytes(value: string): Uint8Array {
	const binary = atob(value);
	return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function keyMaterial(secret: string): Uint8Array {
	return secret.startsWith('whsec_') ? base64Bytes(secret.slice(6)) : new TextEncoder().encode(secret);
}

function constantTimeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
	return diff === 0;
}

/** The signature header may carry multiple space-separated `v1,<digest>` values. */
export function signatureCandidates(header: string): string[] {
	return header
		.split(' ')
		.map((part) => part.trim())
		.filter(Boolean)
		.map((part) => (part.includes(',') ? part.split(',')[1] : part))
		.filter(Boolean);
}

export async function expectedWebhookSignature(secret: string, id: string, timestamp: string, payload: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		keyMaterial(secret) as unknown as BufferSource,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${payload}`));
	return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export async function verifyWebhookSignature(input: {
	secret: string;
	id: string;
	timestamp: string;
	payload: string;
	signature: string;
}): Promise<boolean> {
	const expected = await expectedWebhookSignature(input.secret, input.id, input.timestamp, input.payload);
	return signatureCandidates(input.signature).some((candidate) => constantTimeEqual(candidate, expected));
}

/** Timestamp must be within the tolerance window in either direction. */
export function webhookTimestampFresh(timestamp: string, nowMs = Date.now()): boolean {
	const seconds = Number(timestamp);
	if (!Number.isFinite(seconds) || !timestamp.trim()) return false;
	return Math.abs(nowMs / 1000 - seconds) <= WEBHOOK_TOLERANCE_SECONDS;
}
