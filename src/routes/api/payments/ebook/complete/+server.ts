import type { RequestHandler } from './$types';
import { handleSubscriptionPaymentWebhook } from '$lib/server/payments';

/**
 * POST /api/payments/ebook/complete — signed compatibility alias for the
 * canonical subscription payment webhook. LinkedinPark has no e-books: every
 * commission comes from Full Access subscription payments. Senders configured
 * before the rename keep working here; new integrations must use
 * /api/payments/subscription/complete.
 */
export const POST: RequestHandler = ({ request, platform }) => handleSubscriptionPaymentWebhook(request, platform);
