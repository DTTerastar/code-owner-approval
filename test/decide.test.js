import test from 'node:test';
import assert from 'node:assert';
import { parseCodeowners } from '../src/codeowners.js';
import { decide, latestVerdicts, requirements } from '../src/decide.js';

const rules = parseCodeowners('/src/ @alice\n/db/ @org/dba\n');
const teams = new Map([['org/dba', new Set(['bob', 'carol'])]]);
const review = (login, state, minute, commit = 'head') => ({ user: { login }, state, commit_id: commit, submitted_at: `2026-12-03T10:${String(minute).padStart(2, '0')}:00Z` });
const run = (paths, { author = 'dev', reviews = [], isFresh = async () => true } = {}) =>
	decide({ author, needs: requirements(rules, paths), teams, verdicts: latestVerdicts(reviews), isFresh });

test('each owned file needs one of its owners', async () => {
	const paths = ['src/a', 'db/b'];
	assert.strictEqual((await run(paths, { reviews: [review('Alice', 'APPROVED', 1)] })).description, 'Waiting for @org/dba on db/b');
	assert.deepStrictEqual(await run(paths, { reviews: [review('alice', 'APPROVED', 1), review('carol', 'APPROVED', 2)] }), { state: 'success', description: 'Approved by @alice, @carol' });
});

test("an author's own files need no review, other owners' files still do", async () => {
	assert.strictEqual((await run(['src/a'], { author: 'Alice' })).state, 'success');
	assert.strictEqual((await run(['src/a', 'db/b'], { author: 'alice' })).state, 'failure');
});

test('unowned files need nothing, but CODEOWNERS always needs an owner', async () => {
	assert.strictEqual((await run(['README.md'])).state, 'success');
	assert.strictEqual((await run(['.github/CODEOWNERS'])).state, 'failure');
	assert.strictEqual((await run(['CODEOWNERS'], { reviews: [review('bob', 'APPROVED', 1)] })).state, 'success');
});

test('changes requested by an owner of a changed file blocks; by anyone else it does not', async () => {
	const approved = review('alice', 'APPROVED', 1);
	assert.strictEqual((await run(['src/a'], { reviews: [approved, review('bob', 'CHANGES_REQUESTED', 2)] })).state, 'success');
	assert.strictEqual((await run(['src/a', 'db/b'], { reviews: [approved, review('bob', 'CHANGES_REQUESTED', 2)] })).description, '@bob requested changes');
});

test('the latest verdict wins, whatever order reviews arrive in', async () => {
	const dismissed = [review('alice', 'DISMISSED', 2), review('alice', 'APPROVED', 1), review('alice', 'COMMENTED', 3)];
	assert.strictEqual((await run(['src/a'], { reviews: dismissed })).state, 'failure');
});

test('a stale approval does not count', async () => {
	assert.strictEqual((await run(['src/a'], { reviews: [review('alice', 'APPROVED', 1, 'old')], isFresh: async () => false })).state, 'failure');
});

test('long descriptions are cut to the status limit', async () => {
	const { description } = await run([`src/${'x'.repeat(200)}`]);
	assert.strictEqual(description.length, 140);
});

const extended = parseCodeowners(`
#: require 2
/infra/ @alice @org/dba
#: require each
/db/ @alice @org/dba
#: trust @dependabot[bot]
package-lock.json @alice
#: trust @dependabot[bot]
CODEOWNERS @alice
`);
const check = (path, { author = 'dev', approvers = [], isTrusted = false } = {}) =>
	decide({
		author,
		needs: requirements(extended, [path]),
		teams,
		verdicts: latestVerdicts(approvers.map((a, i) => review(a, 'APPROVED', i))),
		isFresh: async () => true,
		trusted: async () => isTrusted
	});

test('require N counts distinct people, including an owning author', async () => {
	assert.strictEqual((await check('infra/a', { approvers: ['alice'] })).state, 'failure');
	assert.strictEqual((await check('infra/a', { approvers: ['alice', 'bob'] })).state, 'success');
	assert.strictEqual((await check('infra/a', { author: 'alice' })).state, 'failure');
	assert.strictEqual((await check('infra/a', { author: 'alice', approvers: ['bob'] })).state, 'success');
});

test('require each needs one approval from every listed owner', async () => {
	assert.strictEqual((await check('db/a', { approvers: ['bob', 'carol'] })).description, 'Waiting for @alice on db/a');
	assert.strictEqual((await check('db/a', { approvers: ['bob', 'alice'] })).state, 'success');
	assert.strictEqual((await check('db/a', { author: 'alice' })).description, 'Waiting for @org/dba on db/a');
});

test('trust skips review, but never for CODEOWNERS', async () => {
	assert.strictEqual((await check('package-lock.json', { isTrusted: true })).state, 'success');
	assert.strictEqual((await check('package-lock.json')).state, 'failure');
	assert.strictEqual((await check('CODEOWNERS', { isTrusted: true })).state, 'failure');
});
