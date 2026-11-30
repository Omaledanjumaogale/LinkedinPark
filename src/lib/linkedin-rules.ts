/**
 * Pure LinkedIn publishing rules shared by the SvelteKit service, routes and
 * tests. No platform imports — this module runs identically in Workers, Node
 * and the browser test runner.
 */

export const LINKEDIN_DAILY_LIMIT = 3;
export const LINKEDIN_WINDOW_MS = 24 * 60 * 60 * 1000;
export const LINKEDIN_TEXT_LIMIT = 3000;

/** A publication consumes quota only while it is strictly inside the window. */
export function inQuotaWindow(publishedAt: number, now: number, windowMs = LINKEDIN_WINDOW_MS): boolean {
	return Number.isFinite(publishedAt) && publishedAt <= now && now - publishedAt < windowMs;
}

export function countInQuotaWindow(
	timestamps: readonly number[],
	now: number,
	windowMs = LINKEDIN_WINDOW_MS
): number {
	return timestamps.filter((publishedAt) => inQuotaWindow(publishedAt, now, windowMs)).length;
}

/** When the current window frees a slot, or null while one is already free. */
export function nextQuotaResetAt(
	timestamps: readonly number[],
	now: number,
	windowMs = LINKEDIN_WINDOW_MS
): number | null {
	const active = timestamps.filter((publishedAt) => inQuotaWindow(publishedAt, now, windowMs)).sort((a, b) => a - b);
	if (active.length < LINKEDIN_DAILY_LIMIT) return null;
	return active[0] + windowMs;
}

/** LinkedIn permalinks are the post URN appended to the feed-update path. */
export function permalinkFor(urn: string | null | undefined): string | null {
	if (!urn || !urn.startsWith('urn:li:')) return null;
	return `https://www.linkedin.com/feed/update/${urn}/`;
}
