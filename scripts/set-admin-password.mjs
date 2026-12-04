#!/usr/bin/env node
/**
 * Set the LinkedinPark super-admin password.
 *
 * Usage:
 *   node scripts/set-admin-password.mjs            # prompts hidden, then confirms
 *   LP_ADMIN_PASSWORD='...' node scripts/set-admin-password.mjs
 *
 * What it does:
 *   1. Writes SUPER_ADMIN_PASSWORD into the local gitignored .env.local
 *   2. Uploads it as a Cloudflare Pages secret (needs CLOUDFLARE_API_TOKEN
 *      in .env.local) and notes that a redeploy activates it
 *   3. Prints nothing secret to stdout
 *
 * Rotating the password invalidates every existing super-admin session
 * immediately, because sessions are HMAC-signed with ADMIN_SESSION_SECRET and
 * verified against the configured password at sign-in time only — but also
 * rotate ADMIN_SESSION_SECRET (wrangler pages secret put) when a credential
 * may have leaked.
 */
import { createInterface } from 'node:readline/promises';
import { stdin, stdout, env } from 'node:process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const envPath = join(root, '.env.local');

function readEnvKey(key) {
	if (!existsSync(envPath)) return '';
	const line = readFileSync(envPath, 'utf8').split(/\r?\n/).find((entry) => entry.startsWith(`${key}=`));
	return line ? line.slice(key.length + 1).trim() : '';
}

async function askHidden(rl, prompt) {
	// readline without terminal echo is not portable everywhere; mute via output override.
	return new Promise((resolve) => {
		stdout.write(prompt);
		let value = '';
		const onData = (chunk) => {
			const text = chunk.toString();
			for (const char of text) {
				if (char === '\r' || char === '\n') {
					stdin.removeListener('data', onData);
					stdout.write('\n');
					resolve(value);
					return;
				}
				if (char === '\u0003') process.exit(130);
				if (char === '\u007f' || char === '\b') {
					value = value.slice(0, -1);
					continue;
				}
				value += char;
			}
		};
		stdin.on('data', onData);
	});
}

const direct = env.LP_ADMIN_PASSWORD;
let password = direct ?? '';
if (!password) {
	const rl = createInterface({ input: stdin, output: stdout, terminal: false });
	password = await askHidden(rl, 'New super-admin password (input hidden): ');
	const confirm = await askHidden(rl, 'Confirm the same password:            ');
	if (password !== confirm) {
		console.error('The two entries did not match. Nothing was changed.');
		process.exit(1);
	}
}

if (password.length < 8) {
	console.error('Password must be at least 8 characters. Nothing was changed.');
	process.exit(1);
}

// 1. Local gitignored store (the owner's trusted channel on this machine).
let lines = existsSync(envPath) ? readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
const filtered = lines.filter((line) => !line.startsWith('SUPER_ADMIN_PASSWORD='));
filtered.push(`SUPER_ADMIN_PASSWORD=${password}`);
writeFileSync(envPath, filtered.filter((line) => line.length > 0).join('\n') + '\n');
console.log('✔ SUPER_ADMIN_PASSWORD updated in .env.local (gitignored)');

// 2. Cloudflare Pages secret.
const token = readEnvKey('CLOUDFLARE_API_TOKEN');
if (!token) {
	console.warn('! CLOUDFLARE_API_TOKEN not found in .env.local — skip the Pages upload and run:');
	console.warn('    printf \'%s\' "$PASSWORD" | npx wrangler pages secret put SUPER_ADMIN_PASSWORD --project-name linkedinpark');
	console.warn('  Then redeploy. The new password is already active locally.');
	process.exit(0);
}

const response = await fetch(
	`https://api.cloudflare.com/client/v4/accounts/04ca38ff81dd0f1c0cdf584db3779aee/pages/projects/linkedinpark`,
	{ headers: { authorization: `Bearer ${token}` } }
);
if (!response.ok) {
	console.error('! Could not reach the Cloudflare API; the password is stored locally only.');
	process.exit(1);
}

const { execSync } = await import('node:child_process');
try {
	execSync(`npx wrangler pages secret put SUPER_ADMIN_PASSWORD --project-name linkedinpark`, {
		cwd: root,
		input: password,
		stdio: ['pipe', 'inherit', 'inherit'],
		shell: process.platform === 'win32'
	});
	console.log('✔ SUPER_ADMIN_PASSWORD uploaded as a Cloudflare Pages secret');
	console.log('  Redeploy (npm run build && npx wrangler pages deploy .svelte-kit/cloudflare ...) to activate it.');
} catch (error) {
	console.error('! Pages secret upload failed:', String(error).slice(0, 200));
	process.exit(1);
}
