import * as ts from 'typescript';
import type * as vscode from 'vscode';
import type { Conversion } from '../converters/conversion';
import { IfElseToTernaryConverter } from '../converters/IfElseToTernaryConverter';
import { TernaryToIfElseConverter } from '../converters/TernaryToIfElseConverter';
import { ConditionalFinder } from '../utils/ConditionalFinder';

const PREFIX = 'async function subject() {';
const SUFFIX = '\n}';
const COMBINATIONS = 16;

export interface Converted {
    conversion: Conversion;
    /** The function body before and after applying the conversion. */
    before: string;
    after: string | null;
}

interface ConvertOptions { languageId?: string; indentUnit?: string }

/** Converts the conditional at the `¦` marker. The code is treated as a function body. */
export async function convertAt(direction: 'if' | 'ternary', marked: string, options: ConvertOptions = {}): Promise<Converted> {
    const source = PREFIX + marked.replace('¦', '') + SUFFIX;
    const found = await new ConditionalFinder().find(source, options.languageId ?? languageOf(source), PREFIX.length + marked.indexOf('¦'));
    const expected = direction === 'if' ? 'IfStatement' : 'ConditionalExpression';
    if (found?.target.ancestry[0].type !== expected) { throw new Error(`Nothing to convert in: ${marked}`); }

    const conversion = direction === 'if'
        ? new IfElseToTernaryConverter().convert(found.target)
        : new TernaryToIfElseConverter().convert(found.target, options.indentUnit);
    const after = conversion.kind === 'replacement'
        ? source.slice(0, conversion.start) + conversion.code + source.slice(conversion.end)
        : null;
    return { conversion, before: source, after };
}

let documentCount = 0;

/** Decodes the arguments of a command link exactly as VS Code does when it is clicked. */
export function decodeLinkArguments(query: string): unknown[] {
    const once = decodeURIComponent(query);
    let args: unknown;
    try {
        args = JSON.parse(decodeURIComponent(once));
    } catch {
        args = JSON.parse(once);
    }
    return Array.isArray(args) ? args : [args];
}

export function createDocument(text: string, languageId = 'typescriptreact'): vscode.TextDocument {
    return {
        languageId,
        // Windows paths contain an escaped colon.
        uri: `file:///e%3A/subject-${++documentCount}.tsx`,
        version: 1,
        getText: () => text,
        positionAt(offset: number) {
            const lines = text.slice(0, offset).split('\n');
            return { line: lines.length - 1, character: lines[lines.length - 1].length };
        },
        offsetAt({ line, character }: vscode.Position) {
            return text.split('\n').slice(0, line).reduce((sum, value) => sum + value.length + 1, character);
        }
    } as unknown as vscode.TextDocument;
}

export function syntaxErrors(source: string): string[] {
    const { diagnostics } = transpile(source);
    return (diagnostics ?? []).map(item => ts.flattenDiagnosticMessageText(item.messageText, '\n'));
}

/**
 * Runs the function once per combination of conditions and records what can be observed: calls and
 * their order, the returned value, thrown errors, and the final state of the variables.
 */
export async function observe(source: string): Promise<string[]> {
    const { outputText } = transpile(source);
    const runs: string[] = [];

    for (let bits = 0; bits < COMBINATIONS; bits++) {
        const log: unknown[] = [];
        const call = (name: string) => (...args: unknown[]) => { log.push([name, ...args]); return name + args.join(); };
        const scope = {
            a: Boolean(bits & 1), b: Boolean(bits & 2), c: Boolean(bits & 4), d: Boolean(bits & 8),
            x: call('x'), y: call('y'), z: call('z'), w: call('w'),
            /** A condition whose evaluation is itself visible in the log. */
            t: (index: number) => { log.push(['t', index]); return Boolean(bits & (1 << index)); },
            h: (...args: unknown[]) => ['element', ...args],
            o: { n: 1 } as Record<string, unknown>, xs: [1, 2], v: 0 as unknown, u: 0 as unknown
        };
        const names = Object.keys(scope);
        const run = new Function(...names, `"use strict"; ${outputText}
            return subject().then(result => ({ result }), error => ({ error: String(error) }))
                .then(outcome => ({ ...outcome, a, b, c, d, v, u, o }));`);
        const outcome = await run(...Object.values(scope));
        runs.push(JSON.stringify({ outcome, log }, (_key, value) => typeof value === 'function' ? String(value).replace(/\s+/g, ' ') : value));
    }
    return runs;
}

function transpile(source: string): ts.TranspileOutput {
    return ts.transpileModule(source, {
        fileName: languageOf(source) === 'typescript' ? 'subject.ts' : 'subject.tsx',
        reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: 'h', removeComments: true }
    });
}

/** Generic arrow functions and `<Type>value` assertions are only valid without JSX. */
function languageOf(source: string): string {
    return /<\w+>[(\w]/.test(source) && !source.includes('</') ? 'typescript' : 'typescriptreact';
}
