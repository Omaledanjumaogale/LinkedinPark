import { planById, seedState } from '$lib/data/seed';
import type { AppState } from '$lib/types';

/**
 * Build a fresh, owner-scoped workspace from the product templates.
 *
 * No sample company, teammates, leads, posts or analytics are copied into a
 * real account. The reusable parts (agents, formats, automations and research
 * prompts) remain as starter templates; every personal metric starts empty and
 * is populated only by the owner's own activity.
 */

function hueFor(value: string): number {
	let hash = 0;
	for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) % 360;
	return hash;
}

function initialsFor(name: string): string {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase() ?? '')
		.join('');
}

function weekLabels(count: number): string[] {
	const labels: string[] = [];
	const now = new Date();
	for (let i = count - 1; i >= 0; i -= 1) {
		const date = new Date(now);
		date.setDate(now.getDate() - i * 7);
		labels.push(date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
	}
	return labels;
}

export function createWorkspace(user: { id?: string; name: string; email: string }): AppState {
	const base = structuredClone(seedState);
	const firstName = user.name.split(/\s+/)[0] || 'Your';
	const plan = planById('full');
	const now = new Date();
	const renewal = new Date(now.getTime() + plan.days * 86_400_000);
	const hue = hueFor(user.email);
	const ownerName = user.name || user.email.split('@')[0];

	const series = weekLabels(12).map((label) => ({ label, impressions: 0, engagement: 0, leads: 0 }));

	return {
		...base,
		version: 3,
		onboarded: false,
		frameworkConfiguredAt: null,
		workspace: {
			...base.workspace,
			name: `${firstName}'s workspace`,
			slug: `user-${(user.id ?? user.email).replace(/[^a-z0-9-]/gi, '').slice(0, 28)}`,
			ownerId: user.id,
			logo: initialsFor(ownerName),
			timezone: 'UTC',
			seats: plan.seats,
			seatsUsed: 1,
			plan: {
				...base.workspace.plan,
				plan: plan.name,
				price: plan.price,
				currency: plan.currency,
				interval: plan.interval,
				// RBAC: a fresh account is gated until the central E-WIN checkout
				// confirms the ₦5,000 pass (payment webhook) or the viewer is the
				// super admin, who has unlimited access without a pass.
				status: 'locked',
				renewal: renewal.toISOString().slice(0, 10),
				seats: plan.seats,
				seatsUsed: 1,
				usage: [
					{ label: 'AI generations', used: 0, limit: 500 },
					{ label: 'Research credits', used: 0, limit: 150 },
					{ label: 'LinkedIn posts today', used: 0, limit: plan.postsPerDay },
					{ label: 'Scheduled posts', used: 0, limit: 25 },
					{ label: 'Tracked leads', used: 0, limit: 100 }
				],
				invoices: []
			},
			members: [{ id: 'owner', name: ownerName, email: user.email, role: 'Owner', hue, status: 'active' }]
		},
		user: {
			name: ownerName,
			email: user.email,
			role: 'Owner',
			hue,
			initials: initialsFor(ownerName)
		},
		posts: [],
		ideas: [],
		leads: [],
		sources: [],
		runs: [],
		activity: [
			{ id: 'welcome-1', icon: 'spark', title: 'Workspace created', detail: 'Your private workspace is ready. Connect LinkedIn and configure your framework to start publishing.', time: 'Just now', tone: 'mint' },
			{ id: 'welcome-2', icon: 'shield', title: 'Owner-only data boundary', detail: 'Your workspace is stored under your signed-in identity and cannot be opened by another account.', time: 'Just now', tone: 'blue' }
		],
		analytics: {
			series,
			formats: base.analytics.formats.map((format) => ({ ...format, posts: 0, avgScore: 0, engagement: 0, leads: 0 })),
			topHooks: [],
			funnel: [
				{ label: 'Impressions', value: 0, note: 'Publish your first post' },
				{ label: 'Profile views', value: 0, note: 'No traffic yet' },
				{ label: 'Leads engaged', value: 0, note: 'No leads yet' },
				{ label: 'Qualified', value: 0, note: 'Tier 1–2 only' },
				{ label: 'Meetings', value: 0, note: 'No meetings yet' }
			],
			audience: []
		},
		voice: {
			...base.voice,
			positioning: '',
			audience: '',
			tone: '',
			beliefs: [],
			bannedWords: base.voice.bannedWords,
			guardrails: base.voice.guardrails,
			cadence: [],
			evidence: []
		},
		profile: {
			headline: '',
			about: '',
			featured: '',
			experience: '',
			headlineScore: 0,
			aboutScore: 0,
			featuredScore: 0,
			experienceScore: 0,
			sections: base.profile.sections.map((section) => ({
				...section,
				score: 0,
				diagnosis: 'Not audited yet.',
				recommendation: `Add your ${section.label.toLowerCase()} in Profile Lab to receive a specific recommendation.`
			}))
		},
		agents: base.agents.map((agent) => ({ ...agent, runs: 0, avgScore: 0, status: 'idle' as const })),
		automations: base.automations.map((automation) => ({
			...automation,
			status: 'paused' as const,
			runs: 0,
			lastRun: 'Never',
			conversion: 'Not measured yet'
		}))
	};
}
