import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConditionalFinder } from '../utils/ConditionalFinder';

/** Returns the source of the conditional found at the `¦` marker, or null. */
async function findAt(marked: string, languageId = 'typescript', finder = new ConditionalFinder()): Promise<string | null> {
    const source = marked.replace('¦', '');
    const found = await finder.find(source, languageId, marked.indexOf('¦'));
    if (!found) { return null; }
    const [node] = found.target.ancestry;
    return source.slice(node.start!, node.end!);
}

const TERNARY = 'const q = ¦a ? 1 : 2;';

const READABLE_FILES: [string, string, string][] = [
    ['a class decorator', 'typescript', `@x class K {}\n${TERNARY}`],
    ['a parameter decorator', 'typescript', `class K { constructor(@x() private y: T) {} }\n${TERNARY}`],
    ['a decorator before export', 'javascript', `@x export class K {}\n${TERNARY}`],
    ['a decorator after export', 'javascript', `export @x class K {}\n${TERNARY}`],
    ['an angle-bracket assertion', 'typescript', `const o = <any>p;\n${TERNARY}`],
    ['a generic arrow function', 'typescript', `const id = <T>(p: T) => p;\n${TERNARY}`],
    ['JSX', 'typescriptreact', `const e = <p>hi</p>;\n${TERNARY}`],
    ['JSX', 'javascript', `const e = <p>hi</p>;\n${TERNARY}`],
    ['Flow types', 'javascript', `function f(x: number) {}\n${TERNARY}`],
    ['a top-level return', 'javascript', `if (b) return;\n${TERNARY}`],
    ['a duplicate declaration', 'typescript', `const p = 1; const p = 2;\n${TERNARY}`],
    ['a hashbang', 'javascript', `#!/usr/bin/env node\n${TERNARY}`],
    ['a syntax error before', 'typescript', `const = ;\nfoo();\n${TERNARY}`],
    ['a syntax error after', 'typescript', `${TERNARY}\nconst = ;`],
    ['Windows line endings and an error', 'typescript', `const = ;\r\nfoo();\r\n${TERNARY}\r\n`],
];

for (const [name, languageId, marked] of READABLE_FILES) {
    test(`works in a ${languageId} file with ${name}`, async () => {
        assert.equal(await findAt(marked, languageId), 'a ? 1 : 2');
    });
}

const UNRELIABLE: [string, string][] = [
    ['the statement itself is broken', 'const q = ¦a ? 1 : ;'],
    ['a broken line may continue the statement', '¦a ? x() : y()\n  .z(= );\nfoo();'],
    ['the statement may continue a broken line', 'const = \n¦a ? x() : y();'],
    ['a broken line sits before the return an if falls through to', 'if (¦a) return 1;\nconst = ;\nreturn 2;'],
    ['nothing can be recovered', 'function f() { ¦a ? 1 : 2;'],
];

for (const [name, marked] of UNRELIABLE) {
    test(`stays silent when ${name}`, async () => assert.equal(await findAt(marked), null));
}

const OUTER = 'a ? b ? 1 : 2 : 3';
const CHAIN = 'if (a) { x(); } else if (b) { y(); } else { z(); }';
const TRIGGERS: [string, string | null][] = [
    ['¦a ? b ? 1 : 2 : 3', OUTER],
    ['a ¦? b ? 1 : 2 : 3', OUTER],
    ['a ? ¦b ? 1 : 2 : 3', 'b ? 1 : 2'],
    ['a ? b ? 1 : 2 ¦: 3', OUTER],
    ['a ? b ? ¦1 : 2 : 3', null],
    ['a¦?b:c', 'a?b:c'],
    ['a?¦b:c', null],
    ['a ?¦ b : c', 'a ? b : c'],
    ['a ? b :¦ c', 'a ? b : c'],
    ['a ? ¦b : c', null],
    ['a /* ? */ ¦? b : c', 'a /* ? */ ? b : c'],
    ['a /* ¦? */ ? b : c', null],
    ['¦if (a) { x(); } else if (b) { y(); } else { z(); }', CHAIN],
    ['if (a) { x(); } ¦else if (b) { y(); } else { z(); }', CHAIN],
    ['if (a) { x(); } else ¦if (b) { y(); } else { z(); }', CHAIN.slice(21)],
    ['if (a) { ¦x(); } else if (b) { y(); } else { z(); }', null],
    ['if (list.some(i => { return ¦i; })) { x(); }', null],
    ['if (list.some(i => ¦i)) { x(); }', 'if (list.some(i => i)) { x(); }'],
];

for (const [marked, expected] of TRIGGERS) {
    test(`trigger: ${marked}`, async () => assert.equal(await findAt(marked), expected));
}

test('changed text and changed languages are parsed again', async () => {
    const finder = new ConditionalFinder();
    assert.equal(await findAt('¦a ? 1 : 2;', 'typescript', finder), 'a ? 1 : 2');
    assert.equal(await findAt('foo(); ¦b ? 3 : 4;', 'typescript', finder), 'b ? 3 : 4');
    const typed = 'const f = p satisfies T ¦? 1 : 2;';
    assert.equal(await findAt(typed, 'typescript', finder), 'p satisfies T ? 1 : 2');
    assert.equal(await findAt(typed, 'javascript', finder), null);
});
