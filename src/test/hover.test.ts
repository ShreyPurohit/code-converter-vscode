import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { test } from 'node:test';
import type * as vscode from 'vscode';
import { createDocument } from './support';

const commands = new Map<string, (...args: unknown[]) => unknown>();
const providers: vscode.HoverProvider[] = [];
const clipboard: unknown[] = [];
let isEnabled: boolean | undefined;

const disposable = { dispose() { } };
const vscodeStub = {
    MarkdownString: class { isTrusted = false; constructor(public value: string) { } },
    Hover: class { constructor(public contents: unknown[], public range: unknown) { } },
    Range: class { constructor(public start: unknown, public end: unknown) { } },
    window: { showInformationMessage() { } },
    workspace: { getConfiguration: () => ({ get: (_key: string, fallback: boolean) => isEnabled ?? fallback }) },
    env: { clipboard: { writeText: async (text: string) => { clipboard.push(text); } } },
    commands: {
        registerCommand(name: string, handler: (...args: unknown[]) => unknown) { commands.set(name, handler); return disposable; }
    },
    languages: {
        registerHoverProvider(_selector: unknown, provider: vscode.HoverProvider) { providers.push(provider); return disposable; }
    }
};

const loader = Module as unknown as { _load(request: string, ...rest: unknown[]): unknown };
const load = loader._load;
loader._load = function (request, ...rest) {
    return request === 'vscode' ? vscodeStub : load.call(this, request, ...rest);
};

const { activate } = require('../extension') as typeof import('../extension');
activate({ subscriptions: [] } as unknown as vscode.ExtensionContext);

async function hoverAt(marked: string, isCancellationRequested = false): Promise<string> {
    const document = createDocument(marked.replace('¦', ''));
    const token = { isCancellationRequested } as vscode.CancellationToken;
    const hover = await providers[0].provideHover(document, document.positionAt(marked.indexOf('¦')), token);
    return (hover?.contents ?? []).map(part => (part as vscode.MarkdownString).value).join('\n');
}

test('works without any setup', async () => {
    assert.equal(providers.length, 1);
    assert.match(await hoverAt('const q = a ¦? 1 : 2;'), /If-Else View/);
});

test('the setting turns hovers off', async () => {
    isEnabled = false;
    assert.equal(await hoverAt('const q = ¦a ? 1 : 2;'), '');
    isEnabled = undefined;
});

test('only a safe replacement can be copied', async () => {
    assert.match(await hoverAt('const q = ¦a ? 1 : 2;'), /let q;[\s\S]*Copy To Clipboard/);

    const preview = await hoverAt('f(¦a ? 1 : 2);');
    assert.match(preview, /Preview only/);
    assert.doesNotMatch(preview, /Copy To Clipboard/);

    const refusal = await hoverAt('¦if (a) { f(); g(); } else { h(); }');
    assert.match(refusal, /more than one statement/);
    assert.doesNotMatch(refusal, /Copy To Clipboard|```/);
    assert.match(await hoverAt('if (a) { f(); g(); } ¦else { h(); }'), /more than one statement/);
    assert.equal(await hoverAt('if (¦a) { f(); g(); } else { h(); }'), '');
});

test('the copy link carries the exact code, whatever it contains', async () => {
    const hover = await hoverAt('if (¦a) { f(")", "\\"", `(`); } else { g("]("); }');
    // A Markdown link ends at the first unmatched parenthesis.
    const link = /\[Copy To Clipboard\]\(command:([\w.-]+)\?([^()\s]*)\)$/.exec(hover);
    assert.ok(link, hover);

    await commands.get(link[1])!(JSON.parse(decodeURIComponent(link[2])));
    assert.deepEqual(clipboard, ['a ? f(")", "\\"", `(`) : g("](");']);
});

test('concurrent hovers all finish, each with its own result', { timeout: 2000 }, async () => {
    const codes = ['const q = ¦a ? 1 : 2;', 'const q = ¦a ? 1 : 2;', 'const r = ¦b ? 3 : 4;'];
    const results = await Promise.all(codes.map(code => hoverAt(code)));
    assert.deepEqual(results.map(result => /let (\w)/.exec(result)?.[1]), ['q', 'q', 'r']);
});

test('a cancelled hover does no work', async () => {
    assert.equal(await hoverAt('const q = ¦a ? 1 : 2;', true), '');
});
