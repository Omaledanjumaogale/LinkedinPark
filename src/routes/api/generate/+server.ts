import type { RequestHandler } from './$types';
import { generateWithRouting } from '$lib/server/models';
import { aiConfigured } from '$lib/server/llm';
import { isAdminActor, resolveActor } from '$lib/server/auth';
import { hasActiveEntitlement } from '$lib/server/entitlements';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const SYSTEM_PROMPT =
	'You are LinkedinPark, the LinkedIn growth operating system. Write a publish-ready LinkedIn post ' +
	'in the requested format. Rules: direct, warm, specific voice; short sentences; mobile-first ' +
	'formatting under 1,500 characters; open with a hook in the first two lines; include one concrete ' +
	'proof point or number; close with a specific question that invites a real reply. Never use these ' +
	'words: delve, leverage, unlock, game-changer, revolutionize, synergy, dive deep. Label opinion as opinion.';

type Payload = {
	topic?: string;
	format?: string;
	tone?: string;
	audience?: string;
	pillar?: string;
	cta?: string;
	length?: string;
};

/**
 * POST /api/generate
 *
 * Generation pipeline: AGNES AI (via Convex action, then direct) when
 * configured; otherwise the caller drafts with the deterministic on-device
 * composer and this endpoint says so explicitly (`mode: local`).
 */
export const POST: RequestHandler = async ({ request, cookies, platform }) => {
	// RBAC: generation consumes paid AI tokens, so it requires a signed session
	// and, for non-super-admin accounts, an active Full Access subscription.
	// The super admin has unlimited access across every feature.
	const resolved = await resolveActor(cookies);
	if ('error' in resolved) return json({ ok: false, error: resolved.error, code: resolved.code }, resolved.status);
	const { actor } = resolved;
	if (!isAdminActor(actor) && !(await hasActiveEntitlement(platform, actor.userId))) {
		return json({ ok: false, error: 'Activate Full Access to run AI generation.', code: 'plan_required' }, 403);
	}

	let payload: Payload;
	try {
		payload = (await request.json()) as Payload;
	} catch {
		return json({ ok: false, error: 'Invalid JSON body' }, 400);
	}

	if (!payload?.topic || typeof payload.topic !== 'string') {
		return json({ ok: false, error: 'Field "topic" is required' }, 422);
	}

	if (!aiConfigured()) {
		return json({
			ok: true,
			mode: 'local',
			message: 'No LLM provider is configured on this deployment; the on-device composer drafts locally.',
			topic: payload.topic
		});
	}

	const brief = [
		`Topic: ${payload.topic}`,
		payload.format ? `Format: ${payload.format}` : 'Format: Framework',
		payload.tone ? `Tone: ${payload.tone}` : '',
		payload.audience ? `Audience: ${payload.audience}` : '',
		payload.pillar ? `Content pillar: ${payload.pillar}` : '',
		payload.cta ? `Closing question: ${payload.cta}` : '',
		payload.length ? `Length: ${payload.length}` : 'Length: Standard'
	]
		.filter(Boolean)
		.join('\n');

	// §28 — capability-aware model routing: registry selection, fallback
	// chain and a traceable decision record. The trace contains only safe
	// metadata (model ids, scores, reasons) — never prompts or credentials.
	const routed = await generateWithRouting(platform, SYSTEM_PROMPT, brief, 'post.draft');
	if (!routed.ok) {
		return json(
			{
				ok: true,
				mode: 'local-fallback',
				message: 'Configured AI providers are unreachable; the on-device composer drafts locally.',
				topic: payload.topic,
				modelDecision: routed.decision,
				attempts: routed.attempts
			},
			200
		);
	}

	return json({
		ok: true,
		mode: 'live',
		provider: routed.provider,
		model: routed.model,
		modelDecision: routed.decision,
		attempts: routed.attempts,
		topic: payload.topic,
		post: routed.content
	});
};
