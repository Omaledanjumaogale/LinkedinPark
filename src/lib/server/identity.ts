import type { RequestEvent } from '@sveltejs/kit';
import { serverEnv } from '$lib/server/env';
import { getJson, listKeys, putJson } from '$lib/server/r2';
import { ensureAffiliateProfile, referralCodeFor, resolveEwinIdentity, resolveReferralCode } from '$lib/server/referral';

/**
 * Production identity plane.
 *
 * Sessions are stateless, HMAC-signed cookies verified in the Worker. This is
 * deliberate: Cloudflare Pages remains the edge auth boundary even while the
 * Convex control plane is unavailable. A user record is durably written to R2
 * on first sign-in so the admin console and workspace storage keep a stable id.
 */

export type IdentityProvider = 'google' | 'github' | 'email';
export type IdentityRole = 'admin' | 'user';

export type StoredUser = {
	id: string;
	email: string;
	name: string;
	avatar: string | null;
	provider: IdentityProvider;
	role: IdentityRole;
	/** Central E-WIN Project platform identity used for wallet compensation. */
	ewinUserId: string;
	/** Stable share code mapped to this account. */
	referralCode: string;
	ewinIdentitySource: 'central' | 'local';
	referredByEwinUserId: string | null;
	referredByCode: string | null;
	createdAt: number;
	lastLoginAt: number;
};

export type SessionUser = StoredUser & { iat: number; exp: number };

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const enc = new TextEncoder();
const dec = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value: string): Uint8Array {
	const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

async function signingKey(): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		enc.encode(serverEnv.sessionSecret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

async function sign(value: string): Promise<string> {
	const signature = await crypto.subtle.sign('HMAC', await signingKey(), enc.encode(value));
	return bytesToBase64Url(new Uint8Array(signature));
}

export async function sealToken(payload: Record<string, unknown>): Promise<string> {
	const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
	return `${body}.${await sign(body)}`;
}

export async function openToken<T extends Record<string, unknown>>(token: string | undefined): Promise<T | null> {
	if (!token || token.split('.').length !== 2) return null;
	const [body, signature] = token.split('.');
	try {
		const valid = await crypto.subtle.verify('HMAC', await signingKey(), base64UrlToBytes(signature) as BufferSource, enc.encode(body));
		if (!valid) return null;
		return JSON.parse(dec.decode(base64UrlToBytes(body))) as T;
	} catch {
		return null;
	}
}

export function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

export function hashEmail(email: string): string {
	// Synchronous, stable id used before the async SHA-256 user id is known.
	// The actual id is derived below with Web Crypto.
	return normalizeEmail(email).split('').reduce((hash, char) => ((hash << 5) - hash + char.charCodeAt(0)) | 0, 0).toString(36);
}

async function digest(value: string): Promise<string> {
	const result = await crypto.subtle.digest('SHA-256', enc.encode(value));
	return Array.from(new Uint8Array(result)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function userIdForEmail(email: string): Promise<string> {
	return `usr_${(await digest(normalizeEmail(email))).slice(0, 24)}`;
}

/* ------------------------------------------------------------------ */
/* Credential (email + password) authentication                        */
/*                                                                      */
/* Passwords are hashed with PBKDF2-SHA-256 (Web Crypto, Workers-safe), */
/* a per-user random 16-byte salt and a fixed iteration count. Only the */
/* and hash are stored — never the password. Credentials live in R2 at  */
/* identity/credentials/<userId>.json, scoped like every other record.  */
/* ------------------------------------------------------------------ */

// Iteration budget is tuned for the Cloudflare Workers CPU limit (the free
// tier allows ~10ms of CPU): PBKDF2-SHA-256 here must stay comfortably inside
// it while still making offline cracking expensive.
export const PBKDF2_ITERATIONS = 25_000;
export const MIN_PASSWORD_LENGTH = 8;

function hex(bytes: Uint8Array): string {
	return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string): Uint8Array {
	return new Uint8Array((value.match(/.{2}/g) ?? []).map((pair) => parseInt(pair, 16)));
}

export type StoredCredential = {
	userId: string;
	email: string;
	iterations: number;
	saltHex: string;
	hashHex: string;
	createdAt: number;
	updatedAt: number;
};

function credentialKey(userId: string): string {
	return `identity/credentials/${userId.replace(/[^a-z0-9_]/gi, '')}.json`;
}

async function derivePassword(password: string, saltHex: string, iterations: number): Promise<string> {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex) as BufferSource, iterations },
		key,
		256
	);
	return hex(new Uint8Array(bits));
}

export function passwordPolicyError(password: string): string | null {
	if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
		return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
	}
	if (password.length > 200) return 'Password must be at most 200 characters.';
	return null;
}

export function emailPolicyError(email: string): string | null {
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Enter a valid email address.';
	if (email.length > 200) return 'Email address is too long.';
	return null;
}

/** Create or replace the password credential for an existing user record. */
export async function setUserPassword(platform: App.Platform | undefined, user: StoredUser, password: string): Promise<void> {
	const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
	const hashHex = await derivePassword(password, salt, PBKDF2_ITERATIONS);
	const now = Date.now();
	const existing = await getJson<StoredCredential>(platform, credentialKey(user.id));
	const credential: StoredCredential = {
		userId: user.id,
		email: user.email,
		iterations: PBKDF2_ITERATIONS,
		saltHex: salt,
		hashHex,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now
	};
	await putJson(platform, credentialKey(user.id), credential);
}

export async function hasPasswordCredential(platform: App.Platform | undefined, userId: string): Promise<boolean> {
	return Boolean(await getJson<StoredCredential>(platform, credentialKey(userId)));
}

/** Verify an email+password pair. Returns the user when the credential matches. */
export async function verifyUserPassword(
	platform: App.Platform | undefined,
	email: string,
	password: string
): Promise<StoredUser | null> {
	const user = await findUserByEmail(platform, email);
	if (!user) return null;
	const credential = await getJson<StoredCredential>(platform, credentialKey(user.id));
	if (!credential) return null;
	const candidate = await derivePassword(password, credential.saltHex, credential.iterations);
	// Constant-time compare over equal-length hex digests.
	if (!safeEqual(candidate, credential.hashHex)) return null;
	return user;
}

export function isSuperAdminEmail(email: string): boolean {
	const configured = serverEnv.superAdminEmail;
	return Boolean(configured) && normalizeEmail(email) === configured;
}

function userKey(id: string): string {
	return `identity/users/${id.replace(/[^a-z0-9_]/gi, '')}.json`;
}

export async function upsertUser(
	platform: App.Platform | undefined,
	profile: { email: string; name: string; avatar?: string | null; provider: IdentityProvider; referralCode?: string | null }
): Promise<StoredUser> {
	const email = normalizeEmail(profile.email);
	const id = await userIdForEmail(email);
	const existing = await getJson<StoredUser>(platform, userKey(id));
	const now = Date.now();
	const identity = existing?.ewinUserId
		? { ewinUserId: existing.ewinUserId, source: existing.ewinIdentitySource ?? ('local' as const) }
		: await resolveEwinIdentity(platform, email, profile.name);
	const referralCode = existing?.referralCode || (await referralCodeFor(identity.ewinUserId));

	let referredByEwinUserId = existing?.referredByEwinUserId ?? null;
	let referredByCode = existing?.referredByCode ?? null;
	if (!existing && profile.referralCode) {
		const sponsor = await resolveReferralCode(platform, profile.referralCode);
		if (sponsor && sponsor.userId !== id) {
			referredByEwinUserId = sponsor.ewinUserId;
			referredByCode = profile.referralCode.trim().toUpperCase();
		}
	}

	const user: StoredUser = {
		id,
		email,
		name: profile.name.trim() || existing?.name || email.split('@')[0],
		avatar: profile.avatar ?? existing?.avatar ?? null,
		provider: profile.provider,
		role: isSuperAdminEmail(email) ? 'admin' : (existing?.role ?? 'user'),
		ewinUserId: identity.ewinUserId,
		referralCode,
		ewinIdentitySource: identity.source,
		referredByEwinUserId,
		referredByCode,
		createdAt: existing?.createdAt ?? now,
		lastLoginAt: now
	};
	await putJson(platform, userKey(id), user);
	await ensureAffiliateProfile(platform, user);
	return user;
}

export async function listUsers(platform: App.Platform | undefined): Promise<StoredUser[]> {
	const keys = await listKeys(platform, 'identity/users/');
	const records = await Promise.all(keys.map((key) => getJson<StoredUser>(platform, key)));
	return records
		.filter((record): record is StoredUser => Boolean(record?.id && record.email))
		.sort((a, b) => b.lastLoginAt - a.lastLoginAt);
}

export async function getUserById(platform: App.Platform | undefined, id: string): Promise<StoredUser | null> {
	return getJson<StoredUser>(platform, userKey(id));
}

export async function findUserByEmail(platform: App.Platform | undefined, email: string): Promise<StoredUser | null> {
	return getUserById(platform, await userIdForEmail(email));
}

export async function createSessionCookie(user: StoredUser): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const payload: SessionUser = { ...user, iat: now, exp: now + SESSION_TTL_SECONDS };
	return sealToken(payload as unknown as Record<string, unknown>);
}

export async function readSession(token: string | undefined): Promise<SessionUser | null> {
	const payload = await openToken<SessionUser & Record<string, unknown>>(token);
	if (!payload?.id || !payload.email) return null;
	if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null;
	const role = isSuperAdminEmail(payload.email) ? 'admin' : payload.role === 'admin' ? 'admin' : 'user';
	return {
		id: String(payload.id),
		email: normalizeEmail(String(payload.email)),
		name: String(payload.name || payload.email),
		avatar: payload.avatar ? String(payload.avatar) : null,
		provider: payload.provider === 'github' ? 'github' : payload.provider === 'email' ? 'email' : 'google',
		role,
		ewinUserId: String(payload.ewinUserId || ''),
		referralCode: String(payload.referralCode || ''),
		ewinIdentitySource: payload.ewinIdentitySource === 'central' ? 'central' : 'local',
		referredByEwinUserId: payload.referredByEwinUserId ? String(payload.referredByEwinUserId) : null,
		referredByCode: payload.referredByCode ? String(payload.referredByCode) : null,
		createdAt: Number(payload.createdAt) || Date.now(),
		lastLoginAt: Number(payload.lastLoginAt) || Date.now(),
		iat: payload.iat,
		exp: payload.exp
	};
}

export async function exchangeGoogle(code: string, redirectUri: string): Promise<{ email: string; name: string; avatar: string | null }> {
	const response = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
		body: new URLSearchParams({
			code,
			client_id: serverEnv.googleClientId,
			client_secret: serverEnv.googleClientSecret,
			redirect_uri: redirectUri,
			grant_type: 'authorization_code'
		})
	});
	const data = (await response.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
	if (!response.ok || !data.access_token) throw new Error(data.error_description || data.error || 'Google token exchange failed');
	const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
		headers: { authorization: `Bearer ${data.access_token}` }
	});
	const profile = (await profileResponse.json().catch(() => ({}))) as {
		email?: string;
		email_verified?: boolean;
		name?: string;
		picture?: string;
	};
	if (!profileResponse.ok || !profile.email) throw new Error('Google did not return an email address');
	if (profile.email_verified === false) throw new Error('Google email address is not verified');
	return { email: profile.email, name: profile.name || profile.email.split('@')[0], avatar: profile.picture ?? null };
}

export async function exchangeGitHub(code: string, redirectUri: string): Promise<{ email: string; name: string; avatar: string | null }> {
	const response = await fetch('https://github.com/login/oauth/access_token', {
		method: 'POST',
		headers: { 'content-type': 'application/json', accept: 'application/json' },
		body: JSON.stringify({
			code,
			client_id: serverEnv.githubClientId,
			client_secret: serverEnv.githubClientSecret,
			redirect_uri: redirectUri
		})
	});
	const data = (await response.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
	if (!response.ok || !data.access_token) throw new Error(data.error_description || data.error || 'GitHub token exchange failed');
	const headers = { authorization: `Bearer ${data.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'LinkedinPark' };
	const profileResponse = await fetch('https://api.github.com/user', { headers });
	const profile = (await profileResponse.json().catch(() => ({}))) as {
		login?: string;
		name?: string;
		email?: string | null;
		avatar_url?: string;
	};
	if (!profileResponse.ok) throw new Error('GitHub profile request failed');
	let email = profile.email || '';
	if (!email) {
		const emailsResponse = await fetch('https://api.github.com/user/emails', { headers });
		const emails = (await emailsResponse.json().catch(() => [])) as { email?: string; primary?: boolean; verified?: boolean }[];
		email = emails.find((entry) => entry.primary && entry.verified)?.email ?? emails.find((entry) => entry.verified)?.email ?? '';
	}
	if (!email) throw new Error('GitHub did not return a verified email address');
	return { email, name: profile.name || profile.login || email.split('@')[0], avatar: profile.avatar_url ?? null };
}

export function sessionUserFromActor(actor: { userId: string; email: string; name: string; role: IdentityRole }): SessionUser {
	const now = Math.floor(Date.now() / 1000);
	return {
		id: actor.userId,
		email: actor.email,
		name: actor.name,
		avatar: null,
		provider: 'google',
		role: actor.role,
		ewinUserId: '',
		referralCode: '',
		ewinIdentitySource: 'local',
		referredByEwinUserId: null,
		referredByCode: null,
		createdAt: Date.now(),
		lastLoginAt: Date.now(),
		iat: now,
		exp: now + SESSION_TTL_SECONDS
	};
}

/** Constant-time comparison for the super-admin password. */
export function safeEqual(left: string, right: string): boolean {
	if (left.length !== right.length) return false;
	let mismatch = 0;
	for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
	return mismatch === 0;
}

export async function recordAudit(
	platform: App.Platform | undefined,
	actor: string,
	action: string,
	detail: string
): Promise<void> {
	const now = Date.now();
	await putJson(platform, `identity/audit/${now}-${Math.random().toString(36).slice(2, 8)}.json`, { actor, action, detail, at: now });
}

export async function listAudit(platform: App.Platform | undefined, limit = 25) {
	const keys = await listKeys(platform, 'identity/audit/');
	const records = await Promise.all(keys.slice(-limit).map((key) => getJson<{ actor: string; action: string; detail: string; at: number }>(platform, key)));
	return records.filter(Boolean).sort((a, b) => (b?.at ?? 0) - (a?.at ?? 0));
}

export type IdentityRequestEvent = RequestEvent;
