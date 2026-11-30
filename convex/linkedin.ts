import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { QueryCtx, MutationCtx } from './_generated/server';

/**
 * LinkedIn mirror functions.
 *
 * R2 (via the SvelteKit Composio service) is authoritative for connection,
 * page and publication state. These functions keep a queryable control-plane
 * copy in Convex. Every function requires the SHA-256 session token hash that
 * SvelteKit's `hashToken()` produces, so the public HTTP API cannot read or
 * mutate another user's LinkedIn records.
 */

const unauth = () => new Error('UNAUTHENTICATED');

async function requireUser(ctx: QueryCtx | MutationCtx, tokenHash: string) {
	const session = await ctx.db
		.query('sessions')
		.withIndex('by_token', (q) => q.eq('tokenHash', tokenHash))
		.unique();
	if (!session || session.expiresAt < Date.now()) throw unauth();
	const user = await ctx.db.get(session.userId);
	if (!user) throw unauth();
	return user;
}

export const upsertConnection = mutation({
	args: { tokenHash: v.string(), connectedAccountId: v.string(), status: v.string() },
	handler: async (ctx, args) => {
		const user = await requireUser(ctx, args.tokenHash);
		const existing = await ctx.db
			.query('socialConnections')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		const match = existing.find((row) => row.composioConnectedAccountId === args.connectedAccountId);
		const now = Date.now();
		if (match) {
			await ctx.db.patch(match._id, { status: args.status, updatedAt: now });
			return match._id;
		}
		return ctx.db.insert('socialConnections', {
			userId: user._id,
			provider: 'linkedin',
			composioConnectedAccountId: args.connectedAccountId,
			status: args.status,
			connectedAt: now,
			updatedAt: now
		});
	}
});

export const listConnections = query({
	args: { tokenHash: v.string() },
	handler: async (ctx, { tokenHash }) => {
		const user = await requireUser(ctx, tokenHash);
		return ctx.db
			.query('socialConnections')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
	}
});

export const removeConnection = mutation({
	args: { tokenHash: v.string(), connectedAccountId: v.string() },
	handler: async (ctx, { tokenHash, connectedAccountId }) => {
		const user = await requireUser(ctx, tokenHash);
		const rows = await ctx.db
			.query('socialConnections')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		for (const row of rows) {
			if (row.composioConnectedAccountId === connectedAccountId) await ctx.db.delete(row._id);
		}
		const pages = await ctx.db
			.query('linkedinPages')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		for (const page of pages) await ctx.db.delete(page._id);
	}
});

export const replacePages = mutation({
	args: {
		tokenHash: v.string(),
		connectionId: v.string(),
		pages: v.array(
			v.object({
				organizationId: v.string(),
				organizationUrn: v.string(),
				name: v.string(),
				vanityName: v.optional(v.string()),
				logoUrl: v.optional(v.string()),
				role: v.optional(v.string()),
				active: v.boolean()
			})
		)
	},
	handler: async (ctx, args) => {
		const user = await requireUser(ctx, args.tokenHash);
		const existing = await ctx.db
			.query('linkedinPages')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		for (const row of existing) await ctx.db.delete(row._id);
		const now = Date.now();
		for (const page of args.pages) {
			await ctx.db.insert('linkedinPages', {
				userId: user._id,
				connectionId: args.connectionId,
				...page,
				discoveredAt: now
			});
		}
	}
});

export const selectPage = mutation({
	args: { tokenHash: v.string(), organizationUrn: v.string() },
	handler: async (ctx, { tokenHash, organizationUrn }) => {
		const user = await requireUser(ctx, tokenHash);
		const pages = await ctx.db
			.query('linkedinPages')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		for (const page of pages) {
			await ctx.db.patch(page._id, { active: page.organizationUrn === organizationUrn });
		}
	}
});

export const listPages = query({
	args: { tokenHash: v.string() },
	handler: async (ctx, { tokenHash }) => {
		const user = await requireUser(ctx, tokenHash);
		return ctx.db
			.query('linkedinPages')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
	}
});

export const recordPublication = mutation({
	args: {
		tokenHash: v.string(),
		postId: v.string(),
		organizationUrn: v.string(),
		text: v.string(),
		status: v.string(),
		linkedinPostUrn: v.optional(v.string()),
		permalink: v.optional(v.string()),
		error: v.optional(v.string()),
		attempts: v.number(),
		scheduledFor: v.optional(v.number()),
		publishedAt: v.optional(v.number())
	},
	handler: async (ctx, args) => {
		const user = await requireUser(ctx, args.tokenHash);
		const rows = await ctx.db
			.query('postPublications')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		const existing = rows.find((row) => row.postId === args.postId) ?? null;
		const now = Date.now();
		const record = {
			userId: user._id,
			postId: args.postId,
			organizationUrn: args.organizationUrn,
			text: args.text,
			status: args.status,
			linkedinPostUrn: args.linkedinPostUrn,
			permalink: args.permalink,
			error: args.error,
			attempts: args.attempts,
			scheduledFor: args.scheduledFor,
			publishedAt: args.publishedAt,
			updatedAt: now
		};
		if (existing) {
			await ctx.db.patch(existing._id, record);
			return existing._id;
		}
		return ctx.db.insert('postPublications', { ...record, createdAt: now });
	}
});

export const listPublications = query({
	args: { tokenHash: v.string(), limit: v.optional(v.number()) },
	handler: async (ctx, { tokenHash, limit }) => {
		const user = await requireUser(ctx, tokenHash);
		const rows = await ctx.db
			.query('postPublications')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		return rows.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, Math.min(100, limit ?? 20));
	}
});

export const upsertOutbox = mutation({
	args: {
		tokenHash: v.string(),
		publicationId: v.string(),
		runAt: v.number(),
		status: v.string(),
		attempts: v.number(),
		availableAt: v.number(),
		leaseUntil: v.optional(v.number()),
		lastError: v.optional(v.string())
	},
	handler: async (ctx, args) => {
		const user = await requireUser(ctx, args.tokenHash);
		const existing = await ctx.db
			.query('outbox')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		const match = existing.find((row) => row.publicationId === args.publicationId);
		const now = Date.now();
		const record = {
			userId: user._id,
			publicationId: args.publicationId,
			runAt: args.runAt,
			status: args.status,
			attempts: args.attempts,
			availableAt: args.availableAt,
			leaseUntil: args.leaseUntil,
			lastError: args.lastError,
			updatedAt: now
		};
		if (match) {
			await ctx.db.patch(match._id, record);
			return match._id;
		}
		return ctx.db.insert('outbox', { ...record, createdAt: now });
	}
});

export const removeOutbox = mutation({
	args: { tokenHash: v.string(), publicationId: v.string() },
	handler: async (ctx, { tokenHash, publicationId }) => {
		const user = await requireUser(ctx, tokenHash);
		const rows = await ctx.db
			.query('outbox')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		for (const row of rows) {
			if (row.publicationId === publicationId) await ctx.db.delete(row._id);
		}
	}
});
