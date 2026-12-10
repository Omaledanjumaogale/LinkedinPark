import assert from 'node:assert/strict';
import test from 'node:test';
import { NAV_REGISTRY, NAV_REGISTRY_SIZE, visibleNavItems, navGroupEmoji } from '../src/lib/navigation.ts';

test('the central registry holds exactly 52 emoji-first entries (§25)', () => {
	assert.equal(NAV_REGISTRY.length, NAV_REGISTRY_SIZE);
	assert.equal(NAV_REGISTRY.length, 52);
});

test('every entry leads with an emoji and a valid in-app href', () => {
	for (const item of NAV_REGISTRY) {
		assert.match(item.emoji, /\p{Extended_Pictographic}/u, `${item.label} lacks an emoji`);
		assert.ok(item.href.startsWith('/'), `${item.label} href must be internal`);
		assert.ok(item.label.length > 2);
	}
});

test('labels are unique across the whole registry', () => {
	const labels = NAV_REGISTRY.map((item) => item.label);
	assert.equal(new Set(labels).size, labels.length);
});

test('the RBAC groups exist and are only for the super admin', () => {
	const adminItems = NAV_REGISTRY.filter((item) => item.visibility === 'adminOnly');
	assert.ok(adminItems.length >= 10);
	assert.ok(adminItems.every((item) => item.group === 'Super admin'));
});

test('visibility filtering honours the viewer identity', () => {
	const anon = visibleNavItems({ authenticated: false, admin: false });
	const user = visibleNavItems({ authenticated: true, admin: false });
	const admin = visibleNavItems({ authenticated: true, admin: true });
	assert.ok(anon.every((item) => item.visibility === 'public'));
	assert.ok(user.some((item) => item.visibility === 'authed'));
	assert.ok(!user.some((item) => item.visibility === 'adminOnly'));
	assert.equal(admin.length, NAV_REGISTRY.length);
});

test('every group has a derived emoji badge', () => {
	for (const group of new Set(NAV_REGISTRY.map((item) => item.group))) {
		assert.notEqual(navGroupEmoji(group), '•');
	}
});
