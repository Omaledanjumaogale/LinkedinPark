import type { RequestHandler } from './$types';
import { handleSubscriptionPaymentWebhook } from '$lib/server/payments';

/**
 * POST /api/payments/subscription/complete — canonical subscription payment
 * webhook (§22). A successful Full Access payment (₦5,000 / 14 days, every
 * renewal) credits the buyer's direct sponsor with 25% for life.
 */
export const POST: RequestHandler = ({ request, platform }) => handleSubscriptionPaymentWebhook(request, platform);
