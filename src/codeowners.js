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

export class CodeownersError extends Error {}

const login = (token) => token.replace(/^@/, '').toLowerCase();

/** Applies one "#:" line to the settings of the next rule. GitHub reads these lines as comments. */
function directive(text, next, line) {
	const [name, ...args] = text.trim().split(/\s+/);
	if (name === 'require' && args.length === 1 && args[0] === 'each') next.each = true;
	else if (name === 'require' && args.length === 1 && /^[1-9]\d*$/.test(args[0])) next.count = Number(args[0]);
	else if (name === 'trust' && args.length && args.every((a) => a.startsWith('@'))) next.trust.push(...args.map(login));
	else throw new CodeownersError(`CODEOWNERS line ${line}: unknown directive "#: ${text.trim()}"`);
}

/**
 * Rules in file order. Owners and trusted authors are lower-cased, without the "@". Throws
 * CodeownersError on a bad directive, since ignoring one would loosen the rules.
 */
export function parseCodeowners(text) {
	const rules = [];
	const settings = () => ({ count: 1, each: false, trust: [] });
	let next = settings();
	let pending = 0;
	for (const [index, raw] of text.split('\n').entries()) {
		const special = /^\s*#:(.*)$/.exec(raw);
		if (special) {
			directive(special[1], next, index + 1);
			pending = index + 1;
			continue;
		}
		const line = raw.replace(/(^|\s)#.*/, '').trim();
		if (!line) continue;
		const [pattern, ...tokens] = line.split(/(?<!\\)\s+/);
		// GitHub doesn't support negation or character ranges, and skips such lines
		if (/^!|[[\]]/.test(pattern)) {
			if (pending) throw new CodeownersError(`CODEOWNERS line ${index + 1}: directive on an unsupported pattern`);
			continue;
		}
		// An email owner is kept, so its files stay owned although nobody can approve for it here
		const owners = tokens.map(login);
		rules.push({ pattern, regexp: patternRegExp(pattern), owners, ...next });
		next = settings();
		pending = 0;
	}
	if (pending) throw new CodeownersError(`CODEOWNERS line ${pending}: directive with no rule after it`);
	return rules;
}

/** The last matching rule wins. */
export const ruleFor = (rules, path) => rules.findLast((r) => r.regexp.test(path));
