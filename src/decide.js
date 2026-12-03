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
		let owners = ruleFor(rules, path)?.owners ?? [];
		if (!owners.length && CODEOWNERS_PATHS.includes(path)) owners = everyone;
		return owners.length ? [{ path, owners }] : [];
	});
}

const result = (state, description) => ({ state, description: description.length > 140 ? `${description.slice(0, 139)}…` : description });
const mention = (names) => names.map((n) => `@${n}`).join(' or ');

/**
 * @param needs    from requirements()
 * @param teams    Map of "org/team" to a Set of lower-cased member logins
 * @param verdicts from latestVerdicts()
 * @param isFresh  (commit, path) => whether an approval of that commit still covers the path
 */
export async function decide({ author, needs, teams, verdicts, isFresh }) {
	const me = author.toLowerCase();
	const people = (owner) => (owner.includes('/') ? [...(teams.get(owner) ?? [])] : [owner]);
	const allOwners = new Set(needs.flatMap((n) => n.owners.flatMap(people)));
	const blocker = [...allOwners].find((o) => o !== me && verdicts.get(o)?.state === 'CHANGES_REQUESTED');
	if (blocker) return result('failure', `@${blocker} requested changes`);

	const approvers = new Set();
	const missing = [];
	for (const need of needs) {
		const eligible = need.owners.flatMap(people);
		if (eligible.includes(me)) continue;
		let approver;
		for (const login of eligible) {
			const v = verdicts.get(login);
			if (v?.state === 'APPROVED' && (await isFresh(v.commit, need.path))) {
				approver = login;
				break;
			}
		}
		if (approver) approvers.add(approver);
		else missing.push(need);
	}

	if (missing.length) {
		const [first] = missing;
		const more = missing.length > 1 ? ` (+${missing.length - 1} more files)` : '';
		return result('failure', `Waiting for ${mention(first.owners)} on ${first.path}${more}`);
	}
	if (approvers.size) return result('success', `Approved by ${[...approvers].map((a) => `@${a}`).join(', ')}`);
	return result('success', needs.length ? `@${author} owns the changed files` : 'No changed files have owners');
}
