import type { AppState } from '$lib/types';
import { AGENT_TEMPLATES, AUTOMATION_TEMPLATES, FRAMEWORK_LIBRARY, VOICE_BANNED_WORDS, VOICE_GUARDRAILS } from './templates';

export type PlanId = 'full' | 'standard';

export type PlanDefinition = {
	id: PlanId;
	name: string;
	price: number;
	currency: 'NGN';
	interval: string;
	days: number;
	seats: number;
	/** Every subscription is capped at three LinkedIn posts per UTC day. */
	postsPerDay: number;
	tagline: string;
	features: string[];
};

export const DAILY_POST_LIMIT = 3;
export const STATE_VERSION = 3;

/** Both passes run for 14 days and both cap publishing at 3 posts per day. */
export const PLANS: PlanDefinition[] = [
	{
		id: 'full',
		name: 'Full Access',
		price: 5000,
		currency: 'NGN',
		interval: '14 days',
		days: 14,
		seats: 3,
		postsPerDay: DAILY_POST_LIMIT,
		tagline: 'The complete growth system for a founder or a small content team.',
		features: [
			'Specialist agent pipeline + unlimited generations',
			'Research radar with 150 credits per cycle',
			'Lead engine with 100 tracked leads',
			'Profile Lab, Voice DNA and four automations',
			'3 LinkedIn posts per day (both plans)',
			'Three seats with Owner, Admin, Editor and Analyst roles'
		]
	},
	{
		id: 'standard',
		name: 'Standard',
		price: 10000,
		currency: 'NGN',
		interval: '14 days',
		days: 14,
		seats: 10,
		postsPerDay: DAILY_POST_LIMIT,
		tagline: 'The same system with a ten-seat team, priority routing and onboarding.',
		features: [
			'Everything in Full Access',
			'Ten seats with approval workflows',
			'Priority model routing and faster agent runs',
			'Guided Company Page onboarding',
			'3 LinkedIn posts per day (both plans)',
			'Priority support with a 4-hour response target'
		]
	}
];

export const PLAN = PLANS[0];

export function planById(id: string | null | undefined): PlanDefinition {
	return PLANS.find((entry) => entry.id === id) ?? PLAN;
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

/**
 * The production baseline for a signed-in owner.
 *
 * Deliberately empty of identity and activity: no sample company, teammates,
 * invoices, posts, leads, metrics or demo accounts. Only reusable product
 * surfaces (agents, automations, frameworks, guardrails) ship here; every
 * number starts at zero and is earned by the owner's own work.
 */
export function createInitialState(): AppState {
	return {
		version: STATE_VERSION,
		onboarded: false,
		frameworkConfiguredAt: null,
		workspace: {
			name: 'LinkedinPark',
			slug: 'workspace',
			logo: 'LP',
			timezone: 'UTC',
			seats: 1,
			seatsUsed: 0,
			plan: {
				plan: PLAN.name,
				price: PLAN.price,
				currency: PLAN.currency,
				interval: PLAN.interval,
				status: 'locked',
				renewal: '',
				seats: PLAN.seats,
				seatsUsed: 0,
				usage: [
					{ label: 'AI generations', used: 0, limit: 500 },
					{ label: 'Research credits', used: 0, limit: 150 },
					{ label: 'LinkedIn posts today', used: 0, limit: PLAN.postsPerDay },
					{ label: 'Scheduled posts', used: 0, limit: 25 },
					{ label: 'Tracked leads', used: 0, limit: 100 }
				],
				invoices: []
			},
			members: [],
			skills: [],
			requireApproval: true,
			blockUnverifiedEvidence: true
		},
		user: { name: '', email: '', role: 'Owner', hue: 168, initials: 'LP' },
		posts: [],
		ideas: [],
		leads: [],
		sources: [],
		runs: [],
		agents: AGENT_TEMPLATES.map((agent) => ({ ...agent, runs: 0, avgScore: 0, status: 'idle' as const })),
		automations: AUTOMATION_TEMPLATES.map((automation) => ({
			...automation,
			status: 'paused' as const,
			runs: 0,
			lastRun: 'Never',
			conversion: 'Not measured yet'
		})),
		voice: {
			positioning: '',
			audience: '',
			tone: '',
			beliefs: [],
			pillars: [],
			bannedWords: VOICE_BANNED_WORDS,
			guardrails: VOICE_GUARDRAILS,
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
			sections: ['Headline', 'About', 'Featured', 'Experience'].map((label) => ({
				key: label.toLowerCase(),
				label,
				score: 0,
				diagnosis: 'Not audited yet.',
				recommendation: `Add your ${label.toLowerCase()} in Profile Lab to receive a specific recommendation.`
			}))
		},
		activity: [],
		trends: [],
		analytics: {
			series: weekLabels(12).map((label) => ({ label, impressions: 0, engagement: 0, leads: 0 })),
			formats: (['Story', 'Hot take', 'Framework', 'Insight', 'Confession', 'List'] as const).map((format) => ({
				format,
				posts: 0,
				avgScore: 0,
				engagement: 0,
				leads: 0
			})),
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
		frameworks: FRAMEWORK_LIBRARY
	};
}
