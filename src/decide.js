// Decides a pull request's status. It works like GitHub's "require review from code owners",
// except that an author who owns a file counts as its approval.

import { CODEOWNERS_PATHS, ruleFor } from './codeowners.js';

/** Each reviewer's latest review that counts. Comments don't change a reviewer's verdict. */
export function latestVerdicts(reviews) {
	const verdicts = new Map();
	for (const r of [...reviews].sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at))) {
		if (!r.user || !['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)) continue;
		verdicts.set(r.user.login.toLowerCase(), { state: r.state, commit: r.commit_id });
	}
	return verdicts;
}

/**
 * The owners each changed path needs. A change to CODEOWNERS needs some owner even when no rule
 * matches it, so that nobody can loosen the rules unreviewed.
 */
export function requirements(rules, paths) {
	const everyone = [...new Set(rules.flatMap((r) => r.owners))];
	return paths.flatMap((path) => {
		const protectedFile = CODEOWNERS_PATHS.includes(path);
		const { owners = [], count = 1, each = false, trust = [] } = ruleFor(rules, path) ?? {};
		if (!owners.length) return protectedFile ? [{ path, owners: everyone, count: 1, each: false, trust: [] }] : [];
		// Nobody is trusted to change the rules themselves
		return [{ path, owners, count, each, trust: protectedFile ? [] : trust }];
	});
}

const result = (state, description) => ({ state, description: description.length > 140 ? `${description.slice(0, 139)}…` : description });
const mention = (names) => names.map((n) => `@${n}`).join(' or ');

/**
 * @param needs    from requirements()
 * @param teams    Map of "org/team" to a Set of lower-cased member logins
 * @param verdicts from latestVerdicts()
 * @param isFresh  (commit, path) => whether an approval of that commit still covers the path
 * @param trusted  (logins) => whether the author is one of them and wrote every commit
 */
export async function decide({ author, needs, teams, verdicts, isFresh, trusted }) {
	const me = author.toLowerCase();
	const people = (owner) => (owner.includes('/') ? [...(teams.get(owner) ?? [])] : [owner]);
	const allOwners = new Set(needs.flatMap((n) => n.owners.flatMap(people)));
	const blocker = [...allOwners].find((o) => o !== me && verdicts.get(o)?.state === 'CHANGES_REQUESTED');
	if (blocker) return result('failure', `@${blocker} requested changes`);

	const approvers = new Set();
	const missing = [];
	for (const need of needs) {
		if (need.trust.length && (await trusted(need.trust))) continue;

		// The author, if an owner, counts as one approval
		const approved = new Set();
		for (const login of new Set(need.owners.flatMap(people))) {
			const v = verdicts.get(login);
			if (login === me) approved.add(login);
			else if (v?.state === 'APPROVED' && (await isFresh(v.commit, need.path))) approved.add(login);
		}

		const unmet = need.each ? need.owners.filter((o) => !people(o).some((p) => approved.has(p))) : [];
		const short = need.count - approved.size;
		if (unmet.length) missing.push({ path: need.path, who: unmet.map((o) => `@${o}`).join(' and ') });
		else if (short > 0) missing.push({ path: need.path, who: `${short > 1 ? `${short} of ` : ''}${mention(need.owners)}` });
		for (const a of approved) if (a !== me) approvers.add(a);
	}

	if (missing.length) {
		const [first] = missing;
		const more = missing.length > 1 ? ` (+${missing.length - 1} more files)` : '';
		return result('failure', `Waiting for ${first.who} on ${first.path}${more}`);
	}
	if (approvers.size) return result('success', `Approved by ${[...approvers].map((a) => `@${a}`).join(', ')}`);
	return result('success', needs.length ? 'No further review needed' : 'No changed files have owners');
}
