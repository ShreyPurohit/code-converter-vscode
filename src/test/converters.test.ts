import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { convertAt, observe, syntaxErrors } from './support';

type Direction = 'if' | 'ternary';

/** Safe conversions. `¦` is the cursor. Applying each must leave the program's behaviour unchanged. */
const REPLACEMENTS: [Direction, string][] = [
    ['if', 'if (¦a) { x(); } else { y(); }'],
    ['if', 'if (¦a) { v = 1; } else { v = 2; }'],
    ['if', 'if (¦a) { v += 1; } else { v -= 1; }'],
    ['if', 'if (¦a) { v = () => 1; } else { v = 2; }'],
    ['if', 'if (¦a) { v = 1; } else if (b) { v = 2; } else { v = 3; }'],
    ['if', 'if (¦a) { v = 1; } else { u = 2; }'],
    ['if', 'if (¦a) { v = 1; }'],
    ['if', 'if (¦a) { v = (x(), 1); } else { v = 2; }'],
    ['if', 'if (¦t(0)) { o[w(1)] = x(); } else { o[w(1)] = y(); }'],
    ['if', 'v = 1; if (¦(v = 5) && a) { v += 1; } else { v += 2; }'],
    ['if', 'if (¦a) { return 1; } else { return 2; }'],
    ['if', 'if (¦a) return 1; else return 2;'],
    ['if', 'if (¦a) return 1;\nreturn 2;'],
    ['if', 'if (¦a) { return 1; } else if (b) { return 2; }\nreturn x();'],
    ['if', 'if (¦a) { if (b) return 1; else return 2; } else { return 3; }'],
    ['if', 'if (¦a) { return x(), 1; } else { return 2; }'],
    ['if', 'if (¦a) {} else { y(); }'],
    ['if', 'if (¦a) { x(); }'],
    ['if', '¦if (a ? b : c) { x(); } else { y(); }'],
    ['if', '¦if (a ? b : c) { v = 1; } else { v = 2; }'],
    ['if', 'if (¦v = b) { x(); } else { y(); }'],
    ['if', 'if ((¦v = b)) { x(); } else { y(); }'],
    ['if', 'if (¦x(), b) { x(); } else { y(); }'],
    ['if', 'if (¦a) { x(), y(); } else { z(); }'],
    ['if', 'if (¦a && b || c) { x(); } else { y(); }'],
    ['if', 'if (¦a ?? b) { x(); } else { y(); }'],
    ['if', 'if (¦t(0)) { x(); } else if (t(1)) { y(); } else { z(); }'],
    ['if', 'if (a) { x(); } else if (¦b) { y(); } else { z(); }'],
    ['if', 'if (¦a) { if (b) x(); } else { y(); }'],
    ['if', 'if (¦a) { a ? x(1) : x(2); } else { b ? y(1) : y(2); }'],
    ['if', 'if (a) { x(); } ¦else { y(); }'],
    ['if', '¦if (a) { x(); } else { y(); }'],
    ['if', 'if (¦a) { await x(); } else { y(); }'],
    ['if', 'if (¦a // why\n && b) { x(); } else { y(); }'],
    ['if', 'if (¦a) { x(); // important\n } else { y(); }'],
    ['if', 'if (¦o?.p) { x(o?.p); } else { y(o.q ?? 1); }'],
    ['if', 'if ((¦a as any)) { x(1 as number); } else { y(); }'],
    ['if', 'if (¦{}.p) { x(); } else { y(); }'],
    ['if', 'if (¦function () { return b; }()) { x(); } else { y(); }'],
    ['if', 'w()\nif (¦[a][0]) x(); else y()'],
    ['if', 'w()\nif (¦v = b) x(); else y()'],
    ['if', '"use strict"\nif (¦(a, b) && c) x(); else y()'],
    ['if', 'if (d) if (¦a) x(); else y(); else z();'],
    ['if', 'if (¦a) { x(`one\n    two\nthree`); } else { y(); }'],
    ['ternary', 'return ¦a ? 1 : 2;'],
    ['ternary', 'const q = ¦a ? 1 : 2; return q;'],
    ['ternary', 'const q: number = ¦a ? 1 : 2; return q;'],
    ['ternary', 'var q = ¦a ? 1 : 2; return q;'],
    ['ternary', 'v = ¦a ? 1 : 2;'],
    ['ternary', 'v = ¦a ? (x(), 1) : 2;'],
    ['ternary', '¦a ? x() : y();'],
    ['ternary', '¦a ? (b ? x() : y()) : z();'],
    ['ternary', '¦t(0) ? (t(1) ? x(1) : y(1)) : (t(2) ? (t(3) ? x(2) : y(2)) : z(3));'],
    ['ternary', 'return ¦a ? 1 : b ? 2 : 3;'],
    ['ternary', 'return ¦a ? (\n  <div>\n    <p>one</p>\n  </div>\n) : null;'],
    ['ternary', 'return ¦a ? { k: 1 } : { k: 2, j: 3 };'],
    ['ternary', '¦a ? { k: 1, j: 2 } : y();'],
    ['ternary', '¦a ? function () { return 1; } : class { };'],
    ['ternary', '¦a ? x(`line1\n    indented\nend`) : y();'],
    ['ternary', '¦a // why\n ? x() : y();'],
    ['ternary', '¦a ? x() // yes\n : y();'],
    ['ternary', '¦a ? x() : y((b ? 1 : 2));'],
    ['ternary', '(a ? b : c) ¦? x(d) : y();'],
    ['ternary', 'return a ? 1 ¦: 2;'],
    ['ternary', 'const q = <any>a; return ¦b ? q : 2;'],
    ['ternary', 'return ¦a ? xs.map(i => i + 1) : [];'],
    ['ternary', 'return ¦a ? (1 as number) : (2 satisfies number);'],
    ['ternary', 'return ¦a ?? b ? o?.p : o!.q;'],
    ['ternary', 'return ¦a ? class A {} : class B {};'],
    ['ternary', 'return ¦a ? [{ p: 1, q: 2 }] : [];'],
    ['ternary', 'const id = <T>(p: T) => p;\nreturn ¦a ? id(1) : 2;'],
    ['ternary', 'if (d) v = ¦a ? 1 : 2; else v = 3;'],
    ['ternary', 'w()\n¦a ? x() : y()\nz()'],
    ['ternary', 'return ¦a ? {\r\n  k: 1\r\n} : `p\r\n  q`;'],
    ['if', 'w()\r\nif (¦a) {\r\n  x(`p\r\n  q`);\r\n} else {\r\n  y();\r\n}\r\nz();'],
];

/** The logic can be shown, but the result cannot stand in for the original. */
const PREVIEWS: [string, RegExp][] = [
    ['x(¦a ? 1 : 2);', /larger expression/],
    ['const q = { k: ¦a ? 1 : 2 };', /larger expression/],
    ['const q = { ...(¦a ? { k: 1 } : {}) };', /larger expression/],
    ['return [¦a ? 1 : 2];', /larger expression/],
    ['const f = () => ¦a ? 1 : 2;', /larger expression/],
    ['return (¦a ? 1 : 2) + 1;', /larger expression/],
    ['return (¦a ? function () { return 1; } : () => 2)();', /larger expression/],
    ['return a ? 1 : ¦b ? 2 : 3;', /larger ternary/],
    ['(¦a ? b : c) ? x() : y();', /larger ternary/],
    ['return <div>{¦a ? <p>one</p> : <b>two</b>}</div>;', /JSX/],
    // The left side would be read before the test in one form and after it in the other.
    ['v += ¦a ? 1 : 2;', /larger expression/],
    ['o[x()] = ¦a ? 1 : 2;', /larger expression/],
    ['const { n } = ¦a ? o : { n: 2 };', /larger expression/],
    ['const p = 1, q = ¦a ? 1 : 2;', /larger expression/],
    ['for (let i = ¦a ? 1 : 2; i < 3; i++) {}', /larger expression/],
];

const REFUSALS: [string, RegExp][] = [
    ['if (¦a) { throw new Error("e"); } else { y(); }', /a throw/],
    ['if (¦a) { const q = 1; } else { y(); }', /variable declaration/],
    ['for (const i of xs) { if (¦a) { continue; } else { y(); } }', /break or continue/],
    ['if (¦a) { for (const i of xs) x(i); } else { y(); }', /a statement/],
    ['if (¦a) { try { x(); } catch { } } else { y(); }', /a statement/],
    ['if (¦a) { x(); y(); } else { z(); }', /more than one statement/],
    ['if (¦a) { if (b) { x(); y(); } } else { z(); }', /more than one statement/],
    ['if (¦a) { x(); } else if (b) { y(); z(); }', /more than one statement/],
    ['if (¦a) { if (b) { return 1; } } else { y(); }', /Only some branches return/],
    ['if (¦a) { return 1; } else { return; }', /without a value/],
    ['if (¦a) { return 1; }', /Not every path/],
    ['if (¦a) { return 1; }\nx();\nreturn 2;', /Not every path/],
    ['if (d) if (¦a) return 1;\nreturn 2;', /Not every path/],
    ['if (¦a) {} else {}', /empty/],
];

async function assertEquivalent(direction: Direction, marked: string, indentUnit?: string): Promise<void> {
    const { conversion, before, after } = await convertAt(direction, marked, { indentUnit });
    assert.equal(conversion.kind, 'replacement', JSON.stringify(conversion));
    assert.deepEqual(syntaxErrors(before), [], 'the test input itself must be valid');
    assert.deepEqual(syntaxErrors(after!), [], after!);

    const expected = await observe(before);
    assert.ok(expected.some(run => !run.includes('"error"')), 'the test input must run');
    assert.deepEqual(await observe(after!), expected, after!);
}

for (const [direction, marked] of REPLACEMENTS) {
    test(`equivalent: ${marked}`, async () => {
        await assertEquivalent(direction, marked);
        if (direction === 'ternary') { await assertEquivalent(direction, marked, '\t'); }
    });
}

test('plain JavaScript converts the same way', async () => {
    const typed: string[] = [];
    for (const [direction, marked] of REPLACEMENTS) {
        const expected = await convertAt(direction, marked);
        const actual = await convertAt(direction, marked, { languageId: 'javascript' }).catch(() => null);
        if (actual) { assert.deepEqual(actual, expected); } else { typed.push(marked); }
    }
    // Only code with TypeScript syntax may be left out.
    assert.deepEqual(typed.filter(marked => !/ as | satisfies |<any>|!\./.test(marked)), []);
});

for (const [marked, reason] of PREVIEWS) {
    test(`preview only: ${marked}`, async () => {
        const { conversion } = await convertAt('ternary', marked);
        assert.ok(conversion.kind === 'preview', JSON.stringify(conversion));
        assert.match(conversion.reason, reason);
        assert.deepEqual(syntaxErrors(`async function f() {${conversion.code}}`), [], conversion.code);
    });
}

for (const [marked, reason] of REFUSALS) {
    test(`refused: ${marked}`, async () => {
        const { conversion } = await convertAt('if', marked);
        assert.ok(conversion.kind === 'refused', JSON.stringify(conversion));
        assert.match(conversion.reason, reason);
        assert.ok(!('code' in conversion));
    });
}

test('generated nested conditionals stay equivalent', async () => {
    let seed = 1;
    const pick = (count: number) => {
        seed = (seed * 48271) % 2147483647;
        return seed % count;
    };
    const tests = ['a', 't(0)', 't(1) && b', 't(2) || c', 'a ? b : t(3)', 'v = t(1)', 'x(), d', '!c', 'a as any'];
    const values = ['1', 'x(1)', '(y(), 2)', '{ k: z() }', '() => 1', '`p\n  q`', 'v', '(u = w(3))'];

    const ifElse = (shape: number, depth: number): string => {
        const branch = () => {
            if (depth > 0 && pick(2) === 0) { return ifElse(shape, depth - 1); }
            const value = values[pick(values.length)];
            return [`return ${value};`, `v = ${value};`, `w(${value});`, `u += ${value};`][shape];
        };
        const consequent = `{ ${branch()} }`;
        const alternate = branch();
        return `if (${tests[pick(tests.length)]}) ${consequent} else ${alternate.startsWith('if') ? alternate : `{ ${alternate} }`}`;
    };
    const ternary = (depth: number): string => {
        const branch = () => depth > 0 && pick(2) === 0 ? `(${ternary(depth - 1)})` : values[pick(values.length)];
        return `(${tests[pick(tests.length)]}) ? ${branch()} : ${branch()}`;
    };

    for (let round = 0; round < 40; round++) {
        for (const shape of [0, 1, 2, 3]) {
            await assertEquivalent('if', ifElse(shape, 3).replace('if ', '¦if '));
        }
        for (const host of ['return ', 'v = ', 'const q = ', 'w(0), v; ']) {
            // The cursor sits on the outermost `?`, which belongs to no nested ternary.
            const code = ternary(3);
            const mark = outermostQuestionMark(code);
            await assertEquivalent('ternary', `${host}${code.slice(0, mark)}¦${code.slice(mark)}; return v;`);
        }
    }
});

function outermostQuestionMark(code: string): number {
    let depth = 0;
    for (let index = 0; index < code.length; index++) {
        if (code[index] === '(') { depth++; }
        if (code[index] === ')') { depth--; }
        if (code[index] === '?' && depth === 0) { return index; }
    }
    throw new Error(`No ternary in: ${code}`);
}

test('source formatting is kept, and lost comments are reported', async () => {
    const kept = (await convertAt('if', "if (¦a) { x('it',  1 /* why */); } else { y(); }")).conversion;
    assert.ok(kept.kind === 'replacement');
    assert.equal(kept.code, "a ? x('it',  1 /* why */) : y();");
    assert.equal(kept.losesComments, false);

    const lost = (await convertAt('if', 'if (¦a) { x(); /* why */ } else { y(); }')).conversion;
    assert.ok(lost.kind === 'replacement');
    assert.equal(lost.losesComments, true);
});

test('changes beyond the hovered code are called out', async () => {
    const constant = (await convertAt('ternary', 'const q = ¦a ? 1 : 2;')).conversion;
    assert.ok(constant.kind === 'replacement');
    assert.match(constant.notes.join(), /`const` becomes `let`/);

    const guard = (await convertAt('if', 'if (¦a) return 1;\nreturn 2;')).conversion;
    assert.ok(guard.kind === 'replacement');
    assert.equal(guard.code, 'return a ? 1 : 2;');
    assert.match(guard.notes.join(), /return statement that follows/);
});
