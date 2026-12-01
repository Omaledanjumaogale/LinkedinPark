import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearUserCookie, clearAdminCookie } from '$lib/server/session';

export const GET: RequestHandler = async ({ cookies }) => {
	clearUserCookie(cookies);
	clearAdminCookie(cookies);
	redirect(302, '/login');
};

export const POST = GET;
