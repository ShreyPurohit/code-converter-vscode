import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { test } from 'node:test';
import type * as vscode from 'vscode';
import { createDocument } from './support';

const commands = new Map<string, (...args: unknown[]) => unknown>();
const providers: vscode.HoverProvider[] = [];
const settingsTouched: unknown[] = [];

const disposable = { dispose() { } };
const vscodeStub = {
    MarkdownString: class { isTrusted = false; constructor(public value: string) { } },
    Hover: class { constructor(public contents: unknown[]) { } },
    StatusBarAlignment: { Right: 2 },
    window: { createStatusBarItem: () => ({ show() { } }), showInformationMessage() { } },
    workspace: { getConfiguration: () => ({ update: async (...args: unknown[]) => { settingsTouched.push(args); } }) },
    env: { clipboard: { writeText() { } } },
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

const state = new Map<string, unknown>([['ternaryConverterEnabled', true]]);
activate({
    subscriptions: [],
    globalState: {
        get: (key: string, fallback: unknown) => state.get(key) ?? fallback,
        update: async (key: string, value: unknown) => { state.set(key, value); }
    }
} as unknown as vscode.ExtensionContext);

async function hoverAt(marked: string, isCancellationRequested = false, uri?: string): Promise<string> {
    const document = createDocument(marked.replace('¦', ''), uri);
    const position = document.positionAt(marked.indexOf('¦'));
    const token = { isCancellationRequested } as vscode.CancellationToken;
    const hovers = await Promise.all([...new Set(providers)].map(p => p.provideHover(document, position, token)));
    return hovers.flatMap(hover => hover ? hover.contents : [])
        .map(part => (part as vscode.MarkdownString).value).join('\n');
}

test('only a safe replacement can be copied', async () => {
    assert.match(await hoverAt('const q = ¦a ? 1 : 2;'), /let q;[\s\S]*Copy To Clipboard/);

    const preview = await hoverAt('f(¦a ? 1 : 2);');
    assert.match(preview, /Preview only/);
    assert.doesNotMatch(preview, /Copy To Clipboard/);

    const refusal = await hoverAt('if (¦a) { f(); g(); } else { h(); }');
    assert.match(refusal, /more than one statement/);
    assert.doesNotMatch(refusal, /Copy To Clipboard|```/);
});

test('a refusal is explained on the condition, not throughout the body', async () => {
    assert.equal(await hoverAt('if (a) { ¦f(); g(); } else { h(); }'), '');
});

test('identical concurrent hovers all finish', { timeout: 2000 }, async () => {
    const results = await Promise.all([1, 2, 3].map(() => hoverAt('const q = ¦a ? 1 : 2;')));
    assert.ok(results.every(result => result.includes('If-Else View')));
});

test('a reopened file with the same version is parsed again', async () => {
    const uri = 'file:///reopened.ts';
    await hoverAt('const q = ¦a ? 1 : 2;', false, uri);
    assert.match(await hoverAt('const longer = ¦b ? 3 : 4;', false, uri), /if \(b\) \{\n {4}longer = 3;/);
});

test('a cancelled hover does no work', async () => {
    assert.equal(await hoverAt('const q = ¦a ? 1 : 2;', true), '');
});

test('toggling never writes to user settings', async () => {
    await commands.get('ternary-visualizer.toggleConverter')!();
    assert.equal(state.get('ternaryConverterEnabled'), false);
    assert.match(await hoverAt('const q = ¦a ? 1 : 2;'), /Enable Converter/);
    await commands.get('ternary-visualizer.toggleConverter')!();
    assert.deepEqual(settingsTouched, []);
});
