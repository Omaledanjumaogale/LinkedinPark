import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
	WEBHOOK_TOLERANCE_SECONDS,
	expectedWebhookSignature,
	signatureCandidates,
	verifyWebhookSignature,
	webhookTimestampFresh
} from '../src/lib/linkedin-webhook.ts';

const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const ID = 'msg_2b4d';
const TS = '1780000000';
const PAYLOAD = JSON.stringify({ type: 'connected_account.revoked', data: { id: 'ca_1' } });

function sign(secret, id, timestamp, payload) {
	const key = secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret);
	return 'v1,' + createHmac('sha256', key).update(`${id}.${timestamp}.${payload}`).digest('base64');
}

test('valid Svix signature is accepted', async () => {
	const signature = sign(SECRET, ID, TS, PAYLOAD);
	assert.equal(signature, 'v1,' + (await expectedWebhookSignature(SECRET, ID, TS, PAYLOAD)));
	assert.equal(await verifyWebhookSignature({ secret: SECRET, id: ID, timestamp: TS, payload: PAYLOAD, signature }), true);
});

test('tampered payload or wrong secret is rejected', async () => {
	const signature = sign(SECRET, ID, TS, PAYLOAD);
	assert.equal(
		await verifyWebhookSignature({ secret: SECRET, id: ID, timestamp: TS, payload: PAYLOAD + ' ', signature }),
		false
	);
	assert.equal(
		await verifyWebhookSignature({ secret: SECRET, id: ID, timestamp: TS, payload: PAYLOAD, signature: 'v1,AAAA' }),
		false
	);
	assert.equal(
		await verifyWebhookSignature({
			secret: 'whsec_bm90LXRoZS1zYW1lLWtleQ==',
			id: ID,
			timestamp: TS,
			payload: PAYLOAD,
			signature
		}),
		false
	);
});

test('one valid signature among several is accepted', async () => {
	const good = sign(SECRET, ID, TS, PAYLOAD);
	const header = `v1,AAAA v1,BBBB ${good}`;
	assert.deepEqual(signatureCandidates(header), ['AAAA', 'BBBB', good.slice(3)]);
	assert.equal(await verifyWebhookSignature({ secret: SECRET, id: ID, timestamp: TS, payload: PAYLOAD, signature: header }), true);
});

test('raw secrets are supported for non-Svix setups', async () => {
	const secret = 'local-development-secret';
	const signature = sign(secret, ID, TS, PAYLOAD);
	assert.equal(await verifyWebhookSignature({ secret, id: ID, timestamp: TS, payload: PAYLOAD, signature }), true);
});

test('timestamps outside the five-minute tolerance are stale', () => {
	const now = 1_780_000_000_000;
	assert.equal(webhookTimestampFresh(String(now / 1000), now), true);
	assert.equal(webhookTimestampFresh(String(now / 1000 - WEBHOOK_TOLERANCE_SECONDS), now), true);
	assert.equal(webhookTimestampFresh(String(now / 1000 - WEBHOOK_TOLERANCE_SECONDS - 1), now), false);
	assert.equal(webhookTimestampFresh(String(now / 1000 + WEBHOOK_TOLERANCE_SECONDS + 1), now), false);
	assert.equal(webhookTimestampFresh('', now), false);
	assert.equal(webhookTimestampFresh('not-a-number', now), false);
});
