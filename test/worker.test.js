import test from 'node:test';
import assert from 'node:assert';
import { createHmac, generateKeyPairSync, verify } from 'node:crypto';
import worker from '../src/index.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
	modulusLength: 2048,
	privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
	publicKeyEncoding: { type: 'spki', format: 'pem' }
});
const env = { APP_ID: '42', PRIVATE_KEY: privateKey, WEBHOOK_SECRET: 'shh' };
const payload = () => ({
	action: 'opened',
	installation: { id: 9 },
	repository: { full_name: 'o/r' },
	pull_request: { number: 7, head: { sha: 'head' } }
});

const pull = ({ number = 7, author = 'contributor', base = 'main' } = {}) => ({
	number,
	changed_files: 1,
	commits: 1,
	user: { login: author },
	head: { sha: 'head' },
	base: { ref: base, sha: `${base}-sha` }
});

function delivery(body, { event = 'pull_request', secret = 'shh' } = {}) {
	const text = JSON.stringify(body);
	const signature = `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
	return new Request('https://worker.example/', { method: 'POST', body: text, headers: { 'x-github-event': event, 'x-hub-signature-256': signature } });
}

/**
 * Fakes GitHub. `reviews` is a list of responses, one per read; the last one repeats. `pulls` are the
 * open PRs, and `compare` maps a commit to the blob SHA of each file it changes.
 */
function fakeGitHub(t, { reviews = [[]], pulls = [pull()], codeowners = '* @owner', files = ['a.js'], compare = {}, commits = [], errors = {} } = {}) {
	const calls = [];
	const statuses = [];
	t.mock.method(globalThis, 'fetch', async (url, init) => {
		const { pathname: path, searchParams } = new URL(url);
		calls.push({ path, auth: init.headers.authorization });
		if (errors[path]) return Response.json({ message: 'GitHub unavailable' }, { status: errors[path] });
		const number = Number(/\/pulls\/(\d+)/.exec(path)?.[1]);
		if (path.endsWith('/access_tokens')) return Response.json({ token: 'installation-token' });
		if (path.endsWith('/contents/CODEOWNERS')) {
			const text = typeof codeowners === 'string' ? codeowners : codeowners[searchParams.get('ref')];
			return text ? Response.json({ content: btoa(text) + '\n' }) : new Response('', { status: 404 });
		}
		if (path.includes('/contents/')) return new Response('', { status: 404 });
		if (path === '/repos/o/r/pulls') return Response.json(pulls);
		if (path.endsWith('/commits')) return Response.json(commits);
		if (path.endsWith('/files')) return Response.json(files.map((filename) => ({ filename })));
		if (path.endsWith('/reviews')) return Response.json(reviews.length > 1 ? reviews.shift() : reviews[0]);
		if (path.includes('/compare/')) {
			const changed = compare[path.split('...')[1]];
			return Response.json({ files: Object.entries(changed).map(([filename, sha]) => ({ filename, sha, status: 'modified' })) });
		}
		if (number) return Response.json(pulls.find((p) => p.number === number));
		if (path.includes('/statuses/')) {
			statuses.push({ path, ...JSON.parse(init.body) });
			return Response.json({});
		}
		return new Response('', { status: 500 });
	});
	return { calls, statuses };
}

const send = async (t, options) => {
	const github = fakeGitHub(t, options);
	const res = await worker.fetch(delivery(payload()), env);
	return { ...github, res };
};
const approval = (commit) => [{ user: { login: 'owner' }, state: 'APPROVED', commit_id: commit, submitted_at: '2026-12-03T10:00:00Z' }];

test('sets the status, authenticating as the App', async (t) => {
	const { calls, statuses, res } = await send(t, { pulls: [pull({ author: 'Owner' })] });
	assert.strictEqual(res.status, 200);
	assert.deepStrictEqual(statuses.map((s) => [s.path, s.state, s.context]), [
		['/repos/o/r/statuses/head', 'pending', 'Code owner approval'],
		['/repos/o/r/statuses/head', 'success', 'Code owner approval']
	]);
	assert.ok(statuses.every((s) => s.target_url === 'https://ownergate.terastar.net/#status-help'));

	const [header, claims, signature] = calls[0].auth.replace('Bearer ', '').split('.');
	assert.ok(verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, 'base64url')));
	assert.strictEqual(JSON.parse(Buffer.from(claims, 'base64url')).iss, '42');
	assert.strictEqual(calls[1].auth, 'Bearer installation-token');
});

test('publishes again when a review lands during evaluation', async (t) => {
	const { statuses } = await send(t, { reviews: [[], approval('head')] });
	assert.deepStrictEqual(statuses.map((s) => s.state), ['pending', 'failure', 'success']);
});

test('posts nothing when the base branch has no CODEOWNERS', async (t) => {
	const { statuses, res } = await send(t, { codeowners: '' });
	assert.strictEqual(res.status, 200);
	assert.deepStrictEqual(statuses, []);
});

test('an API failure replaces pending with an error and fails the delivery for redelivery', async (t) => {
	t.mock.method(console, 'error', () => {});
	const { statuses, res } = await send(t, { errors: { '/repos/o/r/pulls/7/reviews': 403 } });
	assert.strictEqual(res.status, 502);
	assert.deepStrictEqual(statuses.map((s) => s.state), ['pending', 'error']);
	assert.match(statuses.at(-1).description, /Unable to check approvals/);
	assert.strictEqual(statuses.at(-1).target_url, 'https://ownergate.terastar.net/#status-help');
});

test('a failure before pending still publishes an error when the status API works', async (t) => {
	t.mock.method(console, 'error', () => {});
	const { statuses, res } = await send(t, { errors: { '/repos/o/r/pulls': 500 } });
	assert.strictEqual(res.status, 502);
	assert.deepStrictEqual(statuses.map((s) => s.state), ['error']);
});

test('a status API outage returns a failed delivery rather than claiming a result', async (t) => {
	t.mock.method(console, 'error', () => {});
	const { res } = await send(t, { errors: { '/repos/o/r/statuses/head': 503 } });
	assert.strictEqual(res.status, 502);
});

test('publishes the strictest result of the PRs sharing a head', async (t) => {
	const pulls = [pull({ number: 8, base: 'lax' }), pull()];
	const { statuses } = await send(t, { pulls, codeowners: { lax: '/other/ @owner', main: '* @owner' } });
	assert.deepStrictEqual(statuses.map((s) => s.state), ['pending', 'failure']);
});

test('an approval survives a push that leaves the file alone', async (t) => {
	const { statuses } = await send(t, { reviews: [approval('old')], compare: { old: { 'a.js': '1' }, head: { 'a.js': '1', 'b.js': '2' } } });
	assert.strictEqual(statuses.at(-1).state, 'success');
});

test('an approval lapses when the file changes, including by force push', async (t) => {
	const { statuses } = await send(t, { reviews: [approval('old')], compare: { old: { 'a.js': '1' }, head: { 'a.js': '3' } } });
	assert.strictEqual(statuses.at(-1).state, 'failure');
});

const commit = (author, committer, verified = true) => ({ author: { login: author }, committer: { login: committer }, commit: { verification: { verified } } });
const bot = 'dependabot[bot]';
const trusting = { codeowners: `#: trust @${bot}\n* @owner`, pulls: [pull({ author: bot })] };

for (const [name, last, state] of [
	["the author's own signed commit", commit(bot, 'web-flow'), 'success'],
	['an unsigned commit', commit(bot, bot, false), 'failure'],
	["someone else's commit", commit('mallory', 'mallory'), 'failure'],
	['a commit signed by someone else in the author\'s name', commit(bot, 'mallory'), 'failure']
]) {
	test(`trusted author with ${name}: ${state}`, async (t) => {
		const { statuses } = await send(t, { ...trusting, commits: [last] });
		assert.strictEqual(statuses.at(-1).state, state);
	});
}

test('a bad directive fails the check', async (t) => {
	const { statuses } = await send(t, { codeowners: '#: nope\n* @owner' });
	assert.match(statuses[0].description, /CODEOWNERS line 1/);
});

test('rejects a bad signature without calling GitHub', async (t) => {
	const { calls } = fakeGitHub(t);
	const res = await worker.fetch(delivery(payload(), { secret: 'wrong' }), env);
	assert.strictEqual(res.status, 401);
	assert.strictEqual(calls.length, 0);
});

test('ignores other events', async (t) => {
	const { calls } = fakeGitHub(t);
	const res = await worker.fetch(delivery({ zen: 'hi' }, { event: 'ping' }), env);
	assert.strictEqual(res.status, 202);
	assert.strictEqual(calls.length, 0);
});
