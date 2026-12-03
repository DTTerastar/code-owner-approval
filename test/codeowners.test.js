import test from 'node:test';
import assert from 'node:assert';
import { parseCodeowners, patternRegExp, ruleFor } from '../src/codeowners.js';

// The examples in GitHub's CODEOWNERS documentation
const cases = [
	['*', ['a', 'a/b/c'], []],
	['*.js', ['x.js', 'src/x.js'], ['x.jsx', 'x.ts']],
	['/build/logs/', ['build/logs/a', 'build/logs/d/e'], ['src/build/logs/a', 'build/logs']],
	['docs/*', ['docs/getting-started.md'], ['docs/build-app/troubleshooting.md', 'x/docs/a']],
	['apps/', ['apps/a', 'src/apps/a/b'], ['apps']],
	['/docs/', ['docs/a/b'], ['x/docs/a']],
	['**/logs', ['logs/a', 'build/logs', 'deep/er/logs/x'], ['logs-old/a']],
	['/apps/github', ['apps/github', 'apps/github/x'], ['apps/githubx']],
	['a/**/b', ['a/b', 'a/x/y/b'], ['a/xb']],
	['file?.c++', ['file1.c++'], ['file12.c++']]
];

for (const [pattern, yes, no] of cases) {
	test(`pattern ${pattern}`, () => {
		for (const path of yes) assert.ok(patternRegExp(pattern).test(path), `should match ${path}`);
		for (const path of no) assert.ok(!patternRegExp(pattern).test(path), `should not match ${path}`);
	});
}

test('parses owners; the last match wins, including one that removes ownership', () => {
	const rules = parseCodeowners('# c\n* @DTTerastar @org/Team a@b.co\n/apps/ @octocat # inline\n/apps/github\n!x @y\n');
	assert.deepStrictEqual(ruleFor(rules, 'README').owners, ['dtterastar', 'org/team', 'a@b.co']);
	assert.deepStrictEqual(ruleFor(rules, 'apps/x').owners, ['octocat']);
	assert.deepStrictEqual(ruleFor(rules, 'apps/github/x').owners, []);
	assert.strictEqual(rules.length, 3);
});

test('directives apply to the next rule only', () => {
	const [first, second] = parseCodeowners('#: require 2\n# note\n\n#: trust @Dependabot[bot]\n/a @x\n/b @y\n');
	assert.deepStrictEqual([first.count, first.trust], [2, ['dependabot[bot]']]);
	assert.deepStrictEqual([second.count, second.trust], [1, []]);
});

test('a bad directive is an error naming its line', () => {
	for (const text of ['#: requre 2\n* @a', '#: require 0\n* @a', '#: trust bot\n* @a', '* @a\n#: require 2', '#: require 2\n!x @a']) {
		assert.throws(() => parseCodeowners(text), /CODEOWNERS line \d/, text);
	}
});
