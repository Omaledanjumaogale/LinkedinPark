// Responsive audit for the production build. Uses the Chrome DevTools
// Protocol directly so the repository needs no browser-automation dependency.
//
//   CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" \
//     node scripts/mobile-audit.mjs --base http://127.0.0.1:4173 --shots .audit
//
// Exits non-zero when any route scrolls horizontally at a tested width.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
	const index = args.indexOf(name);
	return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const BASE = arg('--base', 'http://127.0.0.1:4173').replace(/\/$/, '');
const SHOTS = arg('--shots', '');
const CHROME =
	process.env.CHROME_PATH ||
	[
		'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
		'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
		'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
		'/usr/bin/google-chrome',
		'/usr/bin/chromium'
	].find((candidate) => existsSync(candidate));
const WIDTHS = [320, 360, 375, 390, 414, 430, 768, 1024];
const ROUTES = ['/', '/login', '/checkout', '/offline'];
const PORT = 9333 + Math.floor(Math.random() * 200);
if (!CHROME) throw new Error('Chrome or Edge not found; set CHROME_PATH');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForDevtools() {
	for (let attempt = 0; attempt < 80; attempt += 1) {
		try {
			const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
			if (response.ok) return;
		} catch {}
		await sleep(250);
	}
	throw new Error('Chrome DevTools did not start');
}

class Session {
	constructor(url) {
		this.ws = new WebSocket(url);
		this.id = 0;
		this.pending = new Map();
		this.events = [];
	}
	async open() {
		await new Promise((resolve, reject) => {
			this.ws.addEventListener('open', resolve, { once: true });
			this.ws.addEventListener('error', reject, { once: true });
		});
		this.ws.addEventListener('message', (event) => {
			const message = JSON.parse(event.data);
			if (message.id && this.pending.has(message.id)) {
				const { resolve, reject } = this.pending.get(message.id);
				this.pending.delete(message.id);
				if (message.error) reject(new Error(message.error.message));
				else resolve(message.result);
			} else if (message.method) {
				this.events.push(message);
			}
		});
	}
	send(method, params = {}) {
		const id = ++this.id;
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.ws.send(JSON.stringify({ id, method, params }));
		});
	}
	close() {
		this.ws.close();
	}
}

const chrome = spawn(
	CHROME,
	[
		'--headless=new',
		'--disable-gpu',
		'--no-sandbox',
		'--no-first-run',
		'--hide-scrollbars',
		`--remote-debugging-port=${PORT}`,
		`--user-data-dir=${await mkdtemp(join(tmpdir(), 'lp-audit-'))}`,
		'about:blank'
	],
	{ stdio: 'ignore' }
);

let failed = false;
let session;
try {
	await waitForDevtools();
	const targetResponse = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
	const target = await targetResponse.json();
	session = new Session(target.webSocketDebuggerUrl);
	await session.open();
	await session.send('Page.enable');
	await session.send('Runtime.enable');
	if (SHOTS) await mkdir(SHOTS, { recursive: true });

	for (const route of ROUTES) {
		for (const width of WIDTHS) {
			const height = width <= 430 ? 844 : width <= 768 ? 1024 : 800;
			await session.send('Emulation.setDeviceMetricsOverride', {
				width,
				height,
				deviceScaleFactor: 1,
				mobile: width <= 430,
				hasTouch: width <= 430
			});
			await session.send('Page.navigate', { url: BASE + route });
			await sleep(1600);
			const result = await session.send('Runtime.evaluate', {
				expression: `(() => {
					const doc = document.documentElement;
					const width = doc.clientWidth;
					const offenders = [...document.querySelectorAll('body *')]
						.map((element) => {
							const rect = element.getBoundingClientRect();
							return { tag: element.tagName.toLowerCase(), cls: String(element.className || '').slice(0, 70), left: Math.round(rect.left), right: Math.round(rect.right) };
						})
						.filter((item) => item.right > width + 1 || item.left < -1)
						.slice(0, 8);
					return { pageWidth: width, scrollWidth: doc.scrollWidth, title: document.title, offenders };
				})()`,
				returnByValue: true
			});
			const metrics = result.result.value;
			const overflow = metrics.scrollWidth > metrics.pageWidth + 1;
			const label = `${route} @ ${width}px`;
			if (overflow) {
				failed = true;
				console.error(`✗ ${label}: scrollWidth ${metrics.scrollWidth} > viewport ${metrics.pageWidth}`);
				for (const item of metrics.offenders) console.error(`    ${item.tag}.${item.cls} [${item.left}..${item.right}]`);
			} else {
				console.log(`✓ ${label} — no horizontal overflow`);
			}
			if (SHOTS) {
				const layout = await session.send('Page.getLayoutMetrics');
				const fullHeight = Math.min(Math.ceil(layout.cssContentSize.height), 10000);
				await session.send('Emulation.setDeviceMetricsOverride', { width, height: fullHeight, deviceScaleFactor: 1, mobile: width <= 430, hasTouch: width <= 430 });
				await sleep(250);
				const shot = await session.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
				const name = `${route.replace(/\//g, '_') || 'home'}-${width}.png`;
				await writeFile(join(SHOTS, name), Buffer.from(shot.data, 'base64'));
			}
		}
	}
} finally {
	session?.close();
	chrome.kill();
}

if (failed) {
	console.error('\nResponsive audit failed: fix horizontal overflow before shipping.');
	process.exit(1);
}
console.log(`\nResponsive audit passed for ${ROUTES.length} routes × ${WIDTHS.length} widths.`);