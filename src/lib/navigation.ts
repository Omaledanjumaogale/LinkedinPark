/**
 * Central navigation registry (§25) — emoji-first, single source of truth for
 * every destination in the product. The command palette and the app shell's
 * group headers consume this registry; nothing hardcodes its own nav list.
 *
 * Visibility contract:
 *  - `visibility: 'public'`   → shown to everyone
 *  - `visibility: 'authed'`   → signed-in accounts only
 *  - `visibility: 'adminOnly'`→ super admin only (RBAC)
 */

export type NavVisibility = 'public' | 'authed' | 'adminOnly';

export type NavItem = {
	emoji: string;
	label: string;
	href: string;
	group: string;
	hint?: string;
	visibility: NavVisibility;
};

export const NAV_REGISTRY: NavItem[] = [
	// ── Workspace modules (16) ─────────────────────────────────────────────
	{ emoji: '🏠', label: 'Command Center', href: '/app', group: 'Workspace', visibility: 'authed' },
	{ emoji: '✍️', label: 'Content Studio', href: '/app/studio', group: 'Workspace', visibility: 'authed' },
	{ emoji: '📡', label: 'Research Radar', href: '/app/radar', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🗓️', label: 'Content Calendar', href: '/app/calendar', group: 'Workspace', visibility: 'authed' },
	{ emoji: '📚', label: 'Evidence Library', href: '/app/library', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🎯', label: 'Lead Engine', href: '/app/leads', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🧪', label: 'Profile Lab', href: '/app/profile', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🪪', label: 'Skill Passport', href: '/app/passport', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🎙️', label: 'Voice & Brand', href: '/app/voice', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🤖', label: 'Agent Roster', href: '/app/agents', group: 'Workspace', visibility: 'authed' },
	{ emoji: '⚙️', label: 'Automations', href: '/app/automations', group: 'Workspace', visibility: 'authed' },
	{ emoji: '📊', label: 'Analytics', href: '/app/analytics', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🧩', label: 'Frameworks', href: '/app/frameworks', group: 'Workspace', visibility: 'authed' },
	{ emoji: '💰', label: 'Affiliate Wallet', href: '/app/wallet', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🧾', label: 'Billing & Invoices', href: '/app/billing', group: 'Workspace', visibility: 'authed' },
	{ emoji: '🛠️', label: 'Settings', href: '/app/settings', group: 'Workspace', visibility: 'authed' },

	// ── Publishing & research actions (10) ─────────────────────────────────
	{ emoji: '✨', label: 'Write a new post', href: '/app/studio', group: 'Publish', hint: 'Open the studio', visibility: 'authed' },
	{ emoji: '📅', label: 'Plan next week', href: '/app/calendar', group: 'Publish', hint: 'Auto-plan the queue', visibility: 'authed' },
	{ emoji: '🚀', label: 'Push to LinkedIn', href: '/app/studio', group: 'Publish', hint: 'Company Page publish', visibility: 'authed' },
	{ emoji: '⏰', label: 'Schedule a post', href: '/app/calendar', group: 'Publish', visibility: 'authed' },
	{ emoji: '🔗', label: 'Connect Company Page', href: '/app/settings', group: 'Publish', hint: 'LinkedIn OAuth', visibility: 'authed' },
	{ emoji: '📡', label: 'Run a research sweep', href: '/app/radar', group: 'Publish', visibility: 'authed' },
	{ emoji: '🎯', label: 'Import leads', href: '/app/leads', group: 'Publish', visibility: 'authed' },
	{ emoji: '🎙️', label: 'Rebuild voice profile', href: '/app/voice', group: 'Publish', visibility: 'authed' },
	{ emoji: '🤖', label: 'Review agent scores', href: '/app/agents', group: 'Publish', visibility: 'authed' },
	{ emoji: '♻️', label: 'Reset my workspace', href: '/app/settings', group: 'Publish', hint: 'Back to clean templates', visibility: 'authed' },

	// ── Growth views (5) ───────────────────────────────────────────────────
	{ emoji: '🗞️', label: "Today's queue", href: '/app/calendar', group: 'Growth', visibility: 'authed' },
	{ emoji: '📈', label: 'Lead pipeline', href: '/app/leads', group: 'Growth', visibility: 'authed' },
	{ emoji: '💬', label: 'DM funnel', href: '/app/leads', group: 'Growth', visibility: 'authed' },
	{ emoji: '📶', label: 'Publishing quota', href: '/app/billing', group: 'Growth', hint: '3 posts / day', visibility: 'authed' },
	{ emoji: '🏆', label: 'Performance ranking', href: '/app/analytics', group: 'Growth', visibility: 'authed' },

	// ── Account (6) ────────────────────────────────────────────────────────
	{ emoji: '🎟️', label: 'My referral code', href: '/app/wallet', group: 'Account', visibility: 'authed' },
	{ emoji: '🌱', label: 'My downline', href: '/app/wallet', group: 'Account', visibility: 'authed' },
	{ emoji: '💳', label: 'Activate Full Access', href: '/checkout', group: 'Account', hint: '₦5,000 / 14 days', visibility: 'authed' },
	{ emoji: '🧭', label: 'Onboarding guide', href: '/onboarding', group: 'Account', visibility: 'authed' },
	{ emoji: '🚪', label: 'Sign out', href: '/api/auth/logout', group: 'Account', visibility: 'authed' },
	{ emoji: '👤', label: 'My identity', href: '/app/profile', group: 'Account', visibility: 'authed' },

	// ── Super admin (10, RBAC-gated) ───────────────────────────────────────
	{ emoji: '🛡️', label: 'Ecosystem console', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '👥', label: 'Users view', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '🗂️', label: 'Workspace registry', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '🔍', label: 'Audit trail', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '💸', label: 'Affiliate ledger', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '🧠', label: 'Model Hub', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '📥', label: 'Hub instructions', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '🌐', label: 'Ecosystem manifest', href: '/api/ecosystem/manifest', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '💚', label: 'Health status', href: '/api/health', group: 'Super admin', visibility: 'adminOnly' },
	{ emoji: '🔓', label: 'Console sign-out', href: '/admin', group: 'Super admin', visibility: 'adminOnly' },

	// ── Public (5) ─────────────────────────────────────────────────────────
	{ emoji: '🌍', label: 'Landing page', href: '/', group: 'Public', visibility: 'public' },
	{ emoji: '💳', label: 'Pricing — ₦5,000 / 14 days', href: '/checkout', group: 'Public', visibility: 'public' },
	{ emoji: '🔑', label: 'Sign in', href: '/login', group: 'Public', visibility: 'public' },
	{ emoji: '📵', label: 'Offline fallback', href: '/offline', group: 'Public', visibility: 'public' },
	{ emoji: '📲', label: 'Install the app', href: '/app', group: 'Public', hint: 'PWA install', visibility: 'public' }
];

export const NAV_REGISTRY_SIZE = 52;

/** Emoji badge for a nav group, derived from its first member. */
export function navGroupEmoji(group: string): string {
	return NAV_REGISTRY.find((item) => item.group === group)?.emoji ?? '•';
}

/** Registry entries visible to a viewer, in registry order. */
export function visibleNavItems(viewer: { authenticated: boolean; admin: boolean }): NavItem[] {
	return NAV_REGISTRY.filter((item) =>
		item.visibility === 'public' ? true : item.visibility === 'authed' ? viewer.authenticated : viewer.admin
	);
}

/**
 * Curated sidebar sections. The registry remains the only source of labels,
 * emoji and hrefs; this map only decides which destinations belong together
 * in the rail, so the shell never duplicates a hardcoded navigation list.
 */
const SIDEBAR_LAYOUT: { title: string; caption: string; hrefs: string[] }[] = [
	{ title: 'Create', caption: 'Research to draft', hrefs: ['/app', '/app/studio', '/app/calendar', '/app/library'] },
	{ title: 'Grow', caption: 'Signal to pipeline', hrefs: ['/app/radar', '/app/leads', '/app/analytics', '/app/profile', '/app/passport', '/app/voice'] },
	{
		title: 'Operate',
		caption: 'System and account',
		hrefs: ['/app/agents', '/app/automations', '/app/frameworks', '/app/wallet', '/app/billing', '/app/settings']
	}
];

export type SidebarSection = { title: string; caption: string; items: NavItem[] };

export function sidebarSections(viewer: { authenticated: boolean; admin: boolean }): SidebarSection[] {
	const visible = visibleNavItems(viewer);
	return SIDEBAR_LAYOUT.map((section) => ({
		title: section.title,
		caption: section.caption,
		items: section.hrefs
			.map((href) => visible.find((item) => item.href === href))
			.filter((item): item is NavItem => Boolean(item))
	})).filter((section) => section.items.length > 0);
}

/** Five-tab mobile bar; the fifth tab opens the full rail. */
export const MOBILE_NAV_HREFS = ['/app', '/app/studio', '/app/calendar', '/app/analytics'] as const;

export function mobileNavItems(viewer: { authenticated: boolean; admin: boolean }): NavItem[] {
	const visible = visibleNavItems(viewer);
	return MOBILE_NAV_HREFS.map((href) => visible.find((item) => item.href === href)).filter(
		(item): item is NavItem => Boolean(item)
	);
}
