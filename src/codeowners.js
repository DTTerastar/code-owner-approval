// CODEOWNERS parsing and path matching, following GitHub's rules.

export const CODEOWNERS_PATHS = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'];

/** A CODEOWNERS pattern as a RegExp over repository paths. */
export function patternRegExp(pattern) {
	const dirOnly = pattern.endsWith('/');
	const body = pattern.replace(/\/$/, '');
	// A slash anywhere but the end ties the pattern to the repository root
	const anchored = body.includes('/');
	const source = body
		.replace(/^\//, '')
		.replace(/\\(.)|\*\*\/|\*\*|\*|\?|[.+^${}()|[\]]/g, (m, escaped) => {
			if (escaped) return escaped.replace(/[.*+?^${}()|[\]\\]/, '\\$&');
			if (m === '**/') return '(?:.*/)?';
			if (m === '**') return '.*';
			if (m === '*') return '[^/]*';
			if (m === '?') return '[^/]';
			return `\\${m}`;
		});
	// "docs/*" covers only direct children; any other pattern also covers what is under a directory
	const tail = dirOnly ? '/.*' : body.endsWith('/*') ? '' : '(?:/.*)?';
	return new RegExp(`^${anchored ? '' : '(?:.*/)?'}${source}${tail}$`);
}

/** Rules in file order. Owners are lower-cased, without the "@". */
export function parseCodeowners(text) {
	const rules = [];
	for (const raw of text.split('\n')) {
		const line = raw.replace(/(^|\s)#.*/, '').trim();
		if (!line) continue;
		const [pattern, ...tokens] = line.split(/(?<!\\)\s+/);
		// GitHub doesn't support negation or character ranges, and skips such lines
		if (/^!|[[\]]/.test(pattern)) continue;
		// An email owner is kept, so its files stay owned although nobody can approve for it here
		const owners = tokens.map((t) => t.replace(/^@/, '').toLowerCase());
		rules.push({ pattern, regexp: patternRegExp(pattern), owners });
	}
	return rules;
}

/** The last matching rule wins. */
export const ruleFor = (rules, path) => rules.findLast((r) => r.regexp.test(path));
