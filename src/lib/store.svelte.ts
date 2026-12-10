import { browser } from '$app/environment';
import { goto } from '$app/navigation';
import { createInitialState, planById, STATE_VERSION } from '$lib/data/seed';
import { createWorkspace } from '$lib/data/workspace';
import { generatePost, recomputeProfile, scoreLead, uid } from '$lib/engine';
import { pullWorkspaceState, pushWorkspaceState, registerEcosystemInstance, stateFingerprint, syncConfigured } from '$lib/sync';
import type {
	AgentRun,
	AppState,
	Automation,
	DraftSettings,
	Idea,
	Lead,
	Post,
	PostFormat,
	Source,
	VoiceProfile
} from '$lib/types';

const KEY_PREFIX = 'linkedinpark.workspace.v3:';
const LEGACY_KEY = 'linkedinpark.workspace.v1';

type SessionUser = {
	id: string;
	email: string;
	name: string;
	avatar?: string | null;
	role: 'admin' | 'user';
	provider: 'google' | 'github';
};

function clone<T>(value: T): T {
	return structuredClone(value);
}

function stateKey(userId: string): string {
	return `${KEY_PREFIX}${userId}`;
}

function loadFor(user: SessionUser): AppState | null {
	try {
		const raw = localStorage.getItem(stateKey(user.id));
		if (!raw) return null;
		const parsed = JSON.parse(raw) as AppState;
		if (!parsed || parsed.version !== STATE_VERSION) return null;
		if (parsed.workspace?.ownerId && parsed.workspace.ownerId !== user.id) return null;
		return { ...createWorkspace(user), ...parsed, workspace: { ...createWorkspace(user).workspace, ...parsed.workspace } };
	} catch {
		return null;
	}
}

export const app = $state<AppState>(clone(createInitialState()));

export const ui = $state({
	commandOpen: false,
	sidebarOpen: false,
	ready: false,
	authenticated: false,
	user: null as SessionUser | null,
	admin: false,
	planActive: false,
	planExpiresAt: null as number | null,
	toast: null as { message: string; tone: 'mint' | 'rose' | 'amber' | 'blue' } | null,
	studioSeed: null as null | { topic: string; format?: PostFormat }
});

export const studio = $state<{
	settings: DraftSettings;
	result: ReturnType<typeof generatePost> | null;
	lastRun: AgentRun | null;
}>({
	settings: {
		topic: 'Why customer research keeps dying in a slide deck',
		format: 'Framework',
		tone: 'Direct, warm, specific',
		pillar: 'Customer truth',
		audience: 'B2B SaaS founders and product leaders',
		length: 'Standard',
		useVoice: true,
		useEvidence: true,
		useTrends: true,
		cta: 'Which question has earned a permanent place in your interview script?'
	},
	result: null,
	lastRun: null
});

let hydrated = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
// Fingerprint of the last snapshot accepted by R2. A failed write leaves the
// gate open, so a transient error can never suppress later real changes.
let lastPushedFingerprint = '';

async function readSession(): Promise<SessionUser | null> {
	try {
		const response = await fetch('/api/auth/session', {
			headers: { accept: 'application/json' },
			credentials: 'same-origin'
		});
		if (!response.ok) return null;
		const data = (await response.json()) as { user?: SessionUser | null; admin?: boolean; planActive?: boolean; planExpiresAt?: number | null };
		ui.admin = Boolean(data.admin);
		// The server's entitlement verdict is authoritative for gating. It is
		// applied after the workspace state is loaded in hydrate().
		if (data.planActive !== undefined) ui.planActive = data.planActive;
		if (data.planExpiresAt) ui.planExpiresAt = data.planExpiresAt;
		return data.user ?? null;
	} catch {
		return null;
	}
}

export async function hydrate(): Promise<void> {
	if (!browser || hydrated) return;
	hydrated = true;
	const path = location.pathname;
	try {
		const user = await readSession();
		if (!user) {
			ui.ready = true;
			// /admin renders its own server-rendered super-admin sign-in form, so it
			// must not be hijacked to /login — the console's form is the way in.
			if (path.startsWith('/app') || path.startsWith('/onboarding')) {
				goto('/login?next=' + encodeURIComponent(path), { replaceState: true });
			}
			return;
		}

		ui.authenticated = true;
		ui.user = user;
		app.user = {
			...app.user,
			name: user.name,
			email: user.email,
			role: user.role === 'admin' ? 'Super admin' : 'Owner',
			initials: user.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join(''),
			hue: user.email.split('').reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 360, 0)
		};

		const local = loadFor(user);
		Object.assign(app, local ?? createWorkspace(user));
		localStorage.removeItem(LEGACY_KEY);

		const remote = await pullWorkspaceState();
		if (remote.available && remote.state && typeof remote.state === 'object') {
			const remoteState = remote.state as AppState;
			if (remoteState.version === STATE_VERSION) {
				Object.assign(app, remoteState);
				lastPushedFingerprint = stateFingerprint(remoteState);
			}
		}

		// The session is authoritative even if an old snapshot carried a
		// different owner (for example after a browser cache migration).
		app.user = {
			...app.user,
			name: user.name,
			email: user.email,
			role: user.role === 'admin' ? 'Super admin' : app.user.role || 'Owner'
		};
		app.workspace.ownerId = user.id;

		// RBAC: the super admin and entitled accounts run everything; a fresh
		// account stays plan-locked until E-WIN confirms the ₦5,000 pass.
		if (ui.admin || ui.planActive) {
			if (app.workspace.plan.status !== 'active') {
				app.workspace.plan.status = 'active';
				if (ui.planExpiresAt) app.workspace.plan.renewal = new Date(ui.planExpiresAt).toISOString().slice(0, 10);
			}
		}

		if (!app.onboarded && path.startsWith('/app')) {
			ui.ready = true;
			goto('/onboarding', { replaceState: true });
			return;
		}
		ui.ready = true;
		void registerEcosystemInstance(location.origin, '1.0.0');
	} catch (error) {
		ui.ready = true;
		console.warn('[session] hydration failed', String(error).slice(0, 120));
	}
}

export function persist(): void {
	if (!browser || !ui.user) return;
	try {
		const snapshot = $state.snapshot(app);
		const json = JSON.stringify(snapshot);
		localStorage.setItem(stateKey(ui.user.id), json);
		if (syncConfigured()) {
			const fingerprint = stateFingerprint(snapshot);
			if (fingerprint === lastPushedFingerprint) return;
			if (pushTimer) clearTimeout(pushTimer);
			pushTimer = setTimeout(async () => {
				if (await pushWorkspaceState(app, app.user.email)) {
					lastPushedFingerprint = stateFingerprint(app);
				}
			}, 900);
		}
	} catch {
		// Storage can be unavailable in private mode; the session still works.
	}
}

export function notify(message: string, tone: 'mint' | 'rose' | 'amber' | 'blue' = 'mint'): void {
	ui.toast = { message, tone };
	if (browser) {
		window.setTimeout(() => {
			if (ui.toast?.message === message) ui.toast = null;
		}, 3600);
	}
}

export function resetWorkspace(): void {
	if (!ui.user) return;
	Object.assign(app, createWorkspace(ui.user));
	app.onboarded = false;
	persist();
	notify('Workspace reset — reconfigure your framework', 'blue');
	void goto('/onboarding');
}

export function activatePlan(planId: string = 'full'): void {
	const chosen = planById(planId);
	app.workspace.plan.plan = chosen.name;
	app.workspace.plan.price = chosen.price;
	app.workspace.plan.currency = chosen.currency;
	app.workspace.plan.interval = chosen.interval;
	app.workspace.plan.status = 'active';
	app.workspace.plan.seats = chosen.seats;
	app.workspace.seats = chosen.seats;
	app.workspace.plan.renewal = new Date(Date.now() + chosen.days * 86400_000).toISOString().slice(0, 10);
	const posts = app.workspace.plan.usage.find((entry) => entry.label === 'LinkedIn posts today');
	if (posts) posts.limit = chosen.postsPerDay;
	persist();
	notify(`${chosen.name} active — every module unlocked for 14 days`);
}

export function lockPlan(): void {
	app.workspace.plan.status = 'locked';
	persist();
	notify('Plan locked — activate Full Access to continue', 'amber');
}

export function runPipeline(): AgentRun {
	const generated = generatePost(studio.settings, app.voice, app.sources);
	const run: AgentRun = {
		id: uid('run'),
		topic: studio.settings.topic,
		format: studio.settings.format,
		status: 'complete',
		score: generated.score,
		startedAt: new Date().toISOString(),
		tokens: 14000 + Math.round(generated.body.length * 2.4),
		cost: 0.18 + generated.body.length / 12000,
		iterations: generated.iterations,
		output: generated.hook,
		steps: generated.steps.map((step) => ({
			agent: step.agent,
			label: step.label,
			detail: step.detail,
			status: step.agent === 'Rewrite' ? 'revised' : 'done',
			duration: step.duration
		}))
	};
	studio.result = generated;
	studio.lastRun = run;
	app.runs = [run, ...app.runs].slice(0, 30);
	persist();
	return run;
}

export function saveDraftFromStudio(): Post {
	const generated = studio.result ?? generatePost(studio.settings, app.voice, app.sources);
	const run = studio.lastRun;
	const post: Post = {
		id: uid('post'),
		title: studio.settings.topic.slice(0, 72),
		body: generated.body,
		format: studio.settings.format,
		status: 'Draft',
		score: generated.score,
		scores: generated.scores,
		hooks: generated.hooks,
		hashtags: generated.hashtags,
		pillar: studio.settings.pillar,
		campaign: 'Studio draft',
		createdAt: new Date().toISOString(),
		scheduledAt: null,
		publishedAt: null,
		author: app.user.name,
		media: 'none',
		sourceIds: app.sources.filter((source) => source.status === 'Indexed').slice(0, 2).map((source) => source.id),
		stats: { impressions: 0, reactions: 0, comments: 0, reposts: 0, leads: 0 },
		agentRunId: run?.id
	};
	app.posts = [post, ...app.posts];
	persist();
	notify('Draft saved to your library');
	return post;
}

export function updatePost(id: string, patch: Partial<Post>): void {
	const index = app.posts.findIndex((post) => post.id === id);
	if (index === -1) return;
	app.posts[index] = { ...app.posts[index], ...patch };
	persist();
}

export function deletePost(id: string): void {
	app.posts = app.posts.filter((post) => post.id !== id);
	persist();
	notify('Post removed', 'rose');
}

export type LinkedInPushResult = {
	ok: boolean;
	error?: string;
	code?: string;
	needsConnect?: boolean;
	permalink?: string | null;
	postUrn?: string | null;
	quota?: { used: number; limit: number; remaining: number; unlimited?: boolean };
};

/** Publish to the selected LinkedIn Company Page through Composio. */
export async function pushToLinkedIn(
	text: string,
	postId?: string,
	media?: { url: string; altText?: string } | null
): Promise<LinkedInPushResult> {
	try {
		const response = await fetch('/api/linkedin/publish', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			credentials: 'same-origin',
			body: JSON.stringify({
				text,
				postId,
				mediaUrl: media?.url,
				mediaAltText: media?.altText
			})
		});
		const data = (await response.json()) as LinkedInPushResult;
		if (!response.ok || data.ok === false) {
			return {
				...data,
				ok: false,
				needsConnect: ['sign_in_required', 'linkedin_not_connected', 'organization_required'].includes(data.code ?? '')
			};
		}
		return data;
	} catch (error) {
		return { ok: false, error: String(error) };
	}
}

/** Check the workspace LinkedIn connection state. */
export async function linkedinStatus(): Promise<{ configured: boolean; connected: boolean; account?: { name?: string; email?: string | null } | null }> {
	try {
		const response = await fetch('/api/linkedin/status');
		return (await response.json()) as { configured: boolean; connected: boolean; account?: { name?: string; email?: string | null } | null };
	} catch {
		return { configured: false, connected: false };
	}
}

/** Manual push: copy the text and open the LinkedIn composer. */
export async function manualLinkedInPush(text: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		notify('Post copied — paste it into the LinkedIn composer');
	} catch {
		notify('Copy failed — select the text manually', 'amber');
	}
	window.open('https://www.linkedin.com/feed/?share=true', '_blank', 'noopener');
}

/** Publish a post inside LinkedinPark and push it to LinkedIn in one step. */
export async function publishAndPush(id: string, body: string): Promise<LinkedInPushResult> {
	updatePost(id, { body });
	const result = await pushToLinkedIn(body, id);
	if (result.ok) {
		publishPost(id, result.permalink ?? null);
		notify('Published to your LinkedIn Company Page');
	} else if (result.needsConnect) {
		notify(result.error ?? 'Connect LinkedIn and select a Company Page first', 'amber');
	} else {
		notify(result.error ?? 'LinkedIn publish failed', 'rose');
	}
	return result;
}

export function publishPost(id: string, url?: string | null): void {
	const post = app.posts.find((item) => item.id === id);
	if (!post) return;
	updatePost(id, {
		status: 'Published',
		publishedAt: new Date().toISOString(),
		url: url ?? post.url ?? null,
		stats: { impressions: 0, reactions: 0, comments: 0, reposts: 0, leads: 0 }
	});
	notify(url ? 'Published — view it on LinkedIn' : 'Post marked as published');
}

export async function schedulePost(id: string, iso: string): Promise<{ ok: boolean; error?: string }> {
	const post = app.posts.find((item) => item.id === id);
	if (!post) return { ok: false, error: 'Post not found' };
	updatePost(id, { status: 'Scheduled', scheduledAt: iso });
	const when = new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
	try {
		const response = await fetch('/api/linkedin/schedule', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			credentials: 'same-origin',
			body: JSON.stringify({ text: post.body, scheduledFor: iso, postId: id })
		});
		const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
		if (!response.ok || data.ok === false) {
			const message = data.error ?? 'The LinkedIn queue rejected this schedule.';
			notify(`${when} kept in your local calendar — ${message}`, 'amber');
			return { ok: false, error: message };
		}
		notify(`Scheduled for ${when} — queued for your LinkedIn Company Page`, 'mint');
		return { ok: true };
	} catch {
		notify(`${when} kept in your local calendar — the queue is unreachable.`, 'amber');
		return { ok: false, error: 'network_error' };
	}
}

export function planWeek(): number {
	const plan: { topic: string; format: PostFormat; pillar: string; offset: number }[] = [
		{ topic: 'The customer language bank: turning calls into copy', format: 'Framework', pillar: 'Customer truth', offset: 2 },
		{ topic: 'The 11pm researcher is your real ICP', format: 'Story', pillar: 'Positioning', offset: 4 },
		{ topic: 'Why your demo should start with the mess', format: 'Hot take', pillar: 'Revenue craft', offset: 6 }
	];
	let created = 0;
	for (const item of plan) {
		const settings: DraftSettings = {
			...studio.settings,
			topic: item.topic,
			format: item.format,
			pillar: item.pillar
		};
		const generated = generatePost(settings, app.voice, app.sources);
		const when = new Date();
		when.setDate(when.getDate() + item.offset);
		when.setHours(8, 15, 0, 0);
		const post: Post = {
			id: uid('post'),
			title: item.topic.slice(0, 72),
			body: generated.body,
			format: item.format,
			status: 'Scheduled',
			score: generated.score,
			scores: generated.scores,
			hooks: generated.hooks,
			hashtags: generated.hashtags,
			pillar: item.pillar,
			campaign: 'Weekly autopilot',
			createdAt: new Date().toISOString(),
			scheduledAt: when.toISOString(),
			publishedAt: null,
			author: app.user.name,
			media: 'none',
			sourceIds: app.sources.filter((source) => source.status === 'Indexed').slice(0, 2).map((source) => source.id),
			stats: { impressions: 0, reactions: 0, comments: 0, reposts: 0, leads: 0 }
		};
		app.posts = [post, ...app.posts];
		created += 1;
	}
	persist();
	notify(`${created} posts planned for next week`, 'blue');
	return created;
}

export function createIdea(idea: Partial<Idea>): void {
	const next: Idea = {
		id: uid('idea'),
		title: idea.title ?? 'Untitled idea',
		angle: idea.angle ?? '',
		keywords: idea.keywords ?? [],
		source: idea.source ?? 'Manual',
		format: idea.format ?? 'Insight',
		score: idea.score ?? 75,
		status: 'New',
		createdAt: new Date().toISOString(),
		evidence: idea.evidence ?? ''
	};
	app.ideas = [next, ...app.ideas];
	persist();
	notify('Idea added to the radar');
}

export function updateIdea(id: string, patch: Partial<Idea>): void {
	app.ideas = app.ideas.map((idea) => (idea.id === id ? { ...idea, ...patch } : idea));
	persist();
}

export function sendIdeaToStudio(id: string): void {
	const idea = app.ideas.find((item) => item.id === id);
	if (!idea) return;
	updateIdea(id, { status: 'In studio' });
	studio.settings = { ...studio.settings, topic: idea.title, format: idea.format };
	ui.studioSeed = { topic: idea.title, format: idea.format };
	persist();
}

export function addSource(source: Partial<Source>): void {
	const next: Source = {
		id: uid('src'),
		title: source.title ?? 'New source',
		type: source.type ?? 'Note',
		url: source.url ?? '',
		excerpt: source.excerpt ?? '',
		tags: source.tags ?? [],
		addedAt: new Date().toISOString().slice(0, 10),
		status: 'Processing',
		chunks: 0,
		relevance: 60
	};
	app.sources = [next, ...app.sources];
	persist();
	notify('Source queued for indexing', 'blue');
	if (browser) {
		window.setTimeout(() => {
			const item = app.sources.find((entry) => entry.id === next.id);
			if (!item) return;
			item.status = 'Indexed';
			item.chunks = 8 + Math.round(item.excerpt.length / 90);
			item.relevance = 82;
			persist();
			notify('Source indexed and ready for retrieval');
		}, 1800);
	}
}

export function removeSource(id: string): void {
	app.sources = app.sources.filter((source) => source.id !== id);
	persist();
	notify('Source removed', 'rose');
}

export function addLead(lead: Partial<Lead>): void {
	const scores = lead.scores ?? { roleFit: 1, companyFit: 1, buyingSignal: 1, timing: 1, engagement: 1 };
	const { score, tier } = scoreLead({ scores });
	const next: Lead = {
		id: uid('lead'),
		name: lead.name ?? 'New lead',
		role: lead.role ?? '',
		company: lead.company ?? '',
		companySize: lead.companySize ?? '',
		stage: lead.stage ?? '',
		location: lead.location ?? '',
		hue: lead.hue ?? 168,
		scores,
		score,
		tier,
		status: 'New',
		lastTouch: '—',
		source: lead.source ?? 'Manual',
		notes: lead.notes ?? '',
		sequence: lead.sequence ?? 'Warm-up → insight DM'
	};
	app.leads = [next, ...app.leads];
	persist();
	notify('Lead added and scored');
}

export function updateLead(id: string, patch: Partial<Lead>): void {
	app.leads = app.leads.map((lead) => {
		if (lead.id !== id) return lead;
		const merged = { ...lead, ...patch };
		if (patch.scores) {
			const { score, tier } = scoreLead(merged);
			merged.score = score;
			merged.tier = tier;
		}
		return merged;
	});
	persist();
}

export function updateVoice(patch: Partial<VoiceProfile>): void {
	app.voice = { ...app.voice, ...patch };
	persist();
	notify('Voice profile updated');
}

export function updateProfileSection(key: string, score: number, recommendation: string): void {
	app.profile = recomputeProfile({
		...app.profile,
		sections: app.profile.sections.map((section) =>
			section.key === key ? { ...section, score, recommendation } : section
		)
	});
	persist();
	notify('Profile section rescored');
}

export function createAutomation(input: { name: string; description: string; trigger: string; steps: string[]; status: 'live' | 'paused' | 'draft' }): void {
	app.automations = [
		{
			id: uid('automation'),
			name: input.name,
			description: input.description,
			trigger: input.trigger,
			steps: input.steps.length ? input.steps : ['Research', 'Draft', 'Review'],
			status: input.status,
			runs: 0,
			lastRun: 'Never',
			conversion: '—',
			accent: 'mint'
		},
		...app.automations
	];
	persist();
	notify(`Automation "${input.name}" created`);
}

export function updateAutomation(id: string, patch: Partial<Automation>): void {
	app.automations = app.automations.map((automation) => (automation.id === id ? { ...automation, ...patch } : automation));
	persist();
	notify('Automation updated');
}

export function deleteAutomation(id: string): void {
	app.automations = app.automations.filter((automation) => automation.id !== id);
	persist();
	notify('Automation deleted', 'amber');
}

export function toggleAutomation(id: string): void {
	app.automations = app.automations.map((automation) =>
		automation.id === id
			? { ...automation, status: automation.status === 'live' ? 'paused' : 'live' }
			: automation
	);
	persist();
	notify('Automation state updated', 'blue');
}

export function syncConvexHint(): void {
	notify('Saved on this device. Cloud sync activates when the deployment has PUBLIC_CONVEX_URL configured.', 'amber');
}
