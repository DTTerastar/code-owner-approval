// GitHub App webhook handler: sets the "Code owner approval" commit status.

import { evaluate, publishStatus } from './evaluate.js';
import { renderHomepage } from './homepage.js';
import { appJwt, client, verifySignature } from './github.js';

const ACTIONS = {
	pull_request: ['opened', 'reopened', 'synchronize', 'ready_for_review', 'edited', 'closed'],
	pull_request_review: ['submitted', 'edited', 'dismissed']
};

/** Whether this delivery can change a status. */
function relevant(event, payload) {
	if (!ACTIONS[event]?.includes(payload.action)) return false;
	// Of the edits to a PR, only retargeting matters
	if (event === 'pull_request' && payload.action === 'edited') return Boolean(payload.changes?.base);
	return true;
}

export default {
	async fetch(req, env) {
		const url = new URL(req.url);
		if (url.pathname === '/' && ['GET', 'HEAD'].includes(req.method)) {
			return new Response(req.method === 'HEAD' ? null : renderHomepage(url), { headers: {
				'content-type': 'text/html; charset=utf-8',
				'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
				'x-content-type-options': 'nosniff'
			} });
		}
		if (req.method !== 'POST') return new Response('Not found', { status: 404 });
		const body = await req.text();
		if (!(await verifySignature(env.WEBHOOK_SECRET, body, req.headers.get('x-hub-signature-256')))) {
			return new Response('Bad signature', { status: 401 });
		}
		const payload = JSON.parse(body);
		if (!relevant(req.headers.get('x-github-event'), payload)) return new Response('Ignored', { status: 202 });

		// Handled before responding, so a failure shows up as a failed delivery that can be redelivered
		const app = client(await appJwt(env.APP_ID, env.PRIVATE_KEY));
		const { token } = await app('POST', `/app/installations/${payload.installation.id}/access_tokens`);
		const request = client(token);
		const repo = payload.repository.full_name;
		const sha = payload.pull_request.head.sha;
		const context = env.STATUS_CONTEXT || 'Code owner approval';
		try {
			const result = await evaluate(request, repo, sha, context);
			return new Response(result ? `${result.state}: ${result.description}` : 'No status to set');
		} catch (error) {
			console.error('OwnerGate evaluation failed', error);
			try {
				await publishStatus(request, repo, sha, context, {
					state: 'error', description: 'Unable to check approvals. See Details for setup and retry instructions.'
				});
			} catch (statusError) {
				console.error('OwnerGate could not publish the error status', statusError);
			}
			return new Response('Approval evaluation failed. Check the delivery logs and redeliver this webhook.', { status: 502 });
		}
	}
};
