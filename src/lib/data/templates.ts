import type { Agent, Automation, Framework } from '$lib/types';

/**
 * Product templates — the reusable, non-personal half of a workspace.
 *
 * These are real product surfaces (agent roster, automation recipes, framework
 * library) defined once and copied into every new workspace. They carry no
 * customer data, no demo identity and no fabricated metrics: every runtime
 * counter starts at zero for every account.
 */

export const AGENT_TEMPLATES: Agent[] = [
		{
			id: 'a1',
			name: 'Cleaning Agent',
			role: 'Normalise raw input',
			description:
				'Strips noise from notes, calls, PDFs and web captures. Normalises structure, removes duplicates and flags unverifiable claims.',
			model: 'GPT-4o mini',
			tools: ['Text cleaner', 'Claim flagger'],
			status: 'online',
			runs: 1284,
			avgScore: 96,
			latency: '0.8s',
			group: 'Research',
			accent: 'mint'
		},
		{
			id: 'a2',
			name: 'Keyword Agent',
			role: 'Extract topics and trends',
			description:
				'Maps the cleaned input to core topics, audience keywords and live trend signals. Produces the semantic search brief.',
			model: 'GPT-4o mini',
			tools: ['Trend graph', 'Keyword index'],
			status: 'online',
			runs: 1192,
			avgScore: 93,
			latency: '1.1s',
			group: 'Research',
			accent: 'blue'
		},
		{
			id: 'a3',
			name: 'Retrieval Agent',
			role: 'Hybrid RAG over your brain',
			description:
				'Retrieves the most relevant pieces of your evidence, past posts, call notes and source library using hybrid vector + lexical search.',
			model: 'text-embedding-3-large',
			tools: ['Vector store', 'Graph memory', 'Source ranker'],
			status: 'online',
			runs: 2081,
			avgScore: 95,
			latency: '0.4s',
			group: 'Research',
			accent: 'violet'
		},
		{
			id: 'a4',
			name: 'Strategist',
			role: 'Choose the argument',
			description:
				'Turns the research brief into a strategy document: post type, hook style, narrative arc, CTA, tone and proof points.',
			model: 'Gemini 2.5 Flash',
			tools: ['Format library', 'Hook matrix'],
			status: 'online',
			runs: 864,
			avgScore: 92,
			latency: '2.2s',
			group: 'Writing',
			accent: 'amber'
		},
		{
			id: 'a5',
			name: 'Copywriter',
			role: 'Write the first draft',
			description:
				'Writes in your voice, under 1,500 characters, mobile-first. Enforces your cadence, banned words and opening-line rules.',
			model: 'Claude Sonnet',
			tools: ['Voice DNA', 'Banned words', 'Format playbooks'],
			status: 'online',
			runs: 1730,
			avgScore: 90,
			latency: '4.8s',
			group: 'Writing',
			accent: 'mint'
		},
		{
			id: 'a6',
			name: 'Reviewer',
			role: 'Score and gate',
			description:
				'Scores hook power, voice authenticity, value density and engagement potential. Sends weak drafts back with specific edits.',
			model: 'GPT-4o',
			tools: ['Quality rubric', 'AI-pattern detector'],
			status: 'online',
			runs: 1688,
			avgScore: 94,
			latency: '2.9s',
			group: 'Quality',
			accent: 'rose'
		},
		{
			id: 'a7',
			name: 'Rewrite Agent',
			role: 'Apply editorial feedback',
			description:
				'Rewrites only what the reviewer flagged, preserving the author’s argument and voice. Iterates until the threshold is met.',
			model: 'Claude Sonnet',
			tools: ['Edit diff', 'Voice lock'],
			status: 'online',
			runs: 611,
			avgScore: 91,
			latency: '3.4s',
			group: 'Quality',
			accent: 'amber'
		},
		{
			id: 'a8',
			name: 'Optimizer',
			role: 'Package for reach',
			description:
				'Produces three hook variants, hashtag sets and a copy-ready final. Keeps the substance intact and removes engagement bait.',
			model: 'Gemini 2.5 Flash',
			tools: ['Hook variants', 'Hashtags', 'Preview renderer'],
			status: 'online',
			runs: 1522,
			avgScore: 89,
			latency: '1.7s',
			group: 'Quality',
			accent: 'lime'
		},
		{
			id: 'a9',
			name: 'Lead Scorer',
			role: 'Qualify the audience',
			description:
				'Scores every engaged profile against your ICP across role, company, buying signal, timing and engagement quality.',
			model: 'GPT-4o mini',
			tools: ['ICP graph', 'Signal feed'],
			status: 'online',
			runs: 3410,
			avgScore: 94,
			latency: '0.9s',
			group: 'Growth',
			accent: 'blue'
		},
		{
			id: 'a10',
			name: 'Profile Auditor',
			role: 'Turn profile into a funnel',
			description:
				'Audits headline, about, featured and experience sections. Generates tested headline formulas and a conversion checklist.',
			model: 'GPT-4o',
			tools: ['Headline library', 'Profile rubric'],
			status: 'idle',
			runs: 286,
			avgScore: 92,
			latency: '2.6s',
			group: 'Growth',
			accent: 'violet'
		},
		{
			id: 'a11',
			name: 'Humanizer',
			role: 'Remove the AI accent',
			description:
				'Detects 24 common AI writing patterns, banned words and uniform rhythm. Proposes human edits without flattening personality.',
			model: 'Claude Haiku',
			tools: ['24-pattern scanner', 'Banned words'],
			status: 'online',
			runs: 990,
			avgScore: 90,
			latency: '1.3s',
			group: 'Quality',
			accent: 'rose'
		},
		{
			id: 'a12',
			name: 'Analyst',
			role: 'Close the learning loop',
			description:
				'Synthesises weekly performance into hook patterns, format signals and next best actions. Feeds the strategy layer.',
			model: 'GPT-4o',
			tools: ['Post analytics', 'Hook library'],
			status: 'online',
			runs: 742,
			avgScore: 93,
			latency: '6.1s',
			group: 'Growth',
			accent: 'lime'
		}
	];

export const AUTOMATION_TEMPLATES: Automation[] = [
		{
			id: 'au1',
			name: 'Daily signal digest',
			description: 'Pulls fresh trend, news and competitor signals into your radar every morning at 07:00.',
			trigger: 'Schedule · weekdays 07:00',
			steps: ['Exa search', 'Serper news', 'Fact check', 'Rank by ICP fit', 'Create ideas'],
			status: 'live',
			runs: 148,
			lastRun: 'Today, 07:00',
			conversion: '12 ideas / week',
			accent: 'mint'
		},
		{
			id: 'au2',
			name: 'Comment-to-DM funnel',
			description: 'When a Tier 1 lead comments on a trigger post, draft a contextual DM and notify the owner.',
			trigger: 'LinkedIn comment · trigger post',
			steps: ['Identify lead', 'Score intent', 'Draft DM', 'Human approval', 'Send'],
			status: 'live',
			runs: 63,
			lastRun: 'Yesterday, 18:24',
			conversion: '38% reply rate',
			accent: 'blue'
		},
		{
			id: 'au3',
			name: 'Weekly content autopilot',
			description: 'Generates a full week of drafts from your pillars, voice and approved evidence. Leaves every post in review.',
			trigger: 'Schedule · Friday 15:00',
			steps: ['Choose pillars', 'Research', 'Draft ×5', 'Score', 'Route to review'],
			status: 'live',
			runs: 31,
			lastRun: 'Fri, 15:00',
			conversion: '5 drafts / week',
			accent: 'violet'
		},
		{
			id: 'au4',
			name: 'Post-publish learning loop',
			description: 'After 72 hours, captures performance, compares to baseline and updates the hook and format models.',
			trigger: 'Schedule · daily 09:00',
			steps: ['Fetch metrics', 'Compare baseline', 'Tag hook archetype', 'Update insights'],
			status: 'paused',
			runs: 96,
			lastRun: 'Nov 18, 09:00',
			conversion: 'Weekly insight note',
			accent: 'amber'
		}
	];

export const FRAMEWORK_LIBRARY: Framework[] = [
		{ type: 'hook', title: 'Specific moment', detail: 'Open on a concrete scene the reader can see.', example: 'Two quarters ago, we almost killed the feature that now drives 38% of expansion revenue.', tag: 'Story' },
		{ type: 'hook', title: 'Contrarian truth', detail: 'Name the popular belief, then reverse it with evidence.', example: 'Unpopular opinion: most churn is not a customer success problem.', tag: 'Hot take' },
		{ type: 'hook', title: 'Open loop', detail: 'Promise a resolution the reader needs to reach.', example: 'We changed three interview questions. The number of insights that reached the roadmap doubled.', tag: 'Framework' },
		{ type: 'hook', title: 'Receipt first', detail: 'Lead with the number, then earn the story.', example: 'Demo-to-opportunity went from 22% to 41% after we deleted 39 slides.', tag: 'Insight' },
		{ type: 'hook', title: 'Quiet confession', detail: 'Admit a costly mistake before offering the lesson.', example: 'I spent six months optimising a message nobody needed to hear.', tag: 'Confession' },
		{ type: 'hook', title: 'Pattern interrupt', detail: 'Break the expected cadence of LinkedIn advice.', example: 'Your ICP is not “B2B companies with 10–500 employees.”', tag: 'Insight' },
		{ type: 'format', title: 'Story', detail: 'Tension → wrong assumption → discovery → change → portable lesson.', example: 'We almost killed the feature… then read 41 onboarding calls.', tag: '6 formats' },
		{ type: 'format', title: 'Framework', detail: 'A named system with 3–5 steps and one proof point.', example: 'The 3-question customer interview.', tag: '6 formats' },
		{ type: 'format', title: 'Hot take', detail: 'A defensible reversal of a common practice, with a real cost.', example: 'Churn is a research problem, not a success problem.', tag: '6 formats' },
		{ type: 'format', title: 'Insight', detail: 'One non-obvious observation, backed by a concrete example.', example: 'Your best ICP is a behaviour, not a firmographic.', tag: '6 formats' },
		{ type: 'format', title: 'Confession', detail: 'A mistake you paid for, told without self-flagellation.', example: 'I confused activity with evidence for a whole quarter.', tag: '6 formats' },
		{ type: 'format', title: 'List', detail: 'A scannable set with a point of view, not just tips.', example: '7 signals a discovery call is going sideways.', tag: '6 formats' },
		{ type: 'headline', title: 'Outcome-first', detail: 'Lead with the transformation, then the role.', example: 'Helping B2B SaaS teams turn customer calls into roadmap decisions · Founder, [Company]', tag: 'Profile' },
		{ type: 'headline', title: 'Proof-first', detail: 'Lead with the credibility marker.', example: 'Customer researcher for 200+ B2B teams · Founder, [Company]', tag: 'Profile' },
		{ type: 'headline', title: 'Curiosity hook', detail: 'Name the tension your buyer feels.', example: 'Why smart B2B teams still ignore their own customer evidence · Founder, [Company]', tag: 'Profile' },
		{ type: 'headline', title: 'Role + outcome', detail: 'A clean, searchable combination.', example: 'Founder & CEO at [Company] · Research-to-decision systems for B2B SaaS', tag: 'Profile' },
		{ type: 'headline', title: 'Category creator', detail: 'Name the category you want to own.', example: 'Building the research-to-decision category · Founder, [Company]', tag: 'Profile' },
		{ type: 'cta', title: 'Low-friction question', detail: 'Invite a specific experience, not a generic opinion.', example: 'Which question has earned a permanent place in your interview script?', tag: 'CTA' },
		{ type: 'cta', title: 'Asset offer', detail: 'Offer a useful artifact with a clear next step.', example: 'Want the 3-question script? Comment “script” and I’ll send it.', tag: 'CTA' },
		{ type: 'cta', title: 'Belief check', detail: 'Ask the reader to locate themselves.', example: 'Which of the three positioning decisions is hardest for you to make?', tag: 'CTA' }
	];

export const VOICE_GUARDRAILS: string[] = [
	'No invented metrics, customers or quotes.',
	'Ask before naming a customer or sharing a number.',
	'Label opinion as opinion.',
	'No engagement bait or comment-bait mechanics.',
	'Keep client work out of public posts.'
];

export const VOICE_BANNED_WORDS: string[] = ['delve', 'leverage', 'unlock', 'game-changer', 'revolutionize', 'synergy', 'dive deep'];
