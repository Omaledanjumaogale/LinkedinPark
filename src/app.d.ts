/// <reference types="@cloudflare/workers-types" />
// See https://svelte.dev/docs/kit/types#app
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		interface Platform {
			env?: {
				// R2 binding from wrangler.toml — bulk data plane for workspace-state
				// snapshots (see src/routes/api/sync/state/[slug]/+server.ts).
				linkedinpark_state?: R2Bucket;
				[key: string]: unknown;
			};
		}
	}
}

export {};
