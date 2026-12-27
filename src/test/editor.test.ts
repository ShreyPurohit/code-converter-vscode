import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { test } from 'node:test';
import type * as vscode from 'vscode';
import { createDocument, decodeLinkArguments } from './support';

const commands = new Map<string, (...args: unknown[]) => unknown>();
const providers: vscode.HoverProvider[] = [];
const actionProviders: vscode.CodeActionProvider[] = [];
const openDocuments: vscode.TextDocument[] = [];
const messages: string[] = [];
let applied: string | null = null;
let editorOptions: vscode.TextEditorOptions = {};
const clipboard: unknown[] = [];
let isEnabled: boolean | undefined;

const disposable = { dispose() { } };
const vscodeStub = {
    MarkdownString: class { isTrusted = false; constructor(public value: string) { } },
    Hover: class { constructor(public contents: unknown[], public range: unknown) { } },
    Range: class { constructor(public start: unknown, public end: unknown) { } },
    Position: class { constructor(public line: number, public character: number) { } },
    CodeAction: class { edit?: unknown; constructor(public title: string, public kind: unknown) { } },
    CodeActionKind: { RefactorRewrite: 'refactor.rewrite' },
    WorkspaceEdit: class {
        edits: unknown[][] = [];
        replace(...edit: unknown[]) { this.edits.push(edit); }
    },
    window: {
        showInformationMessage(message: string) { messages.push(message); },
        get visibleTextEditors() { return openDocuments.map(document => ({ document, options: editorOptions })); }
    },
    workspace: {
        textDocuments: openDocuments,
        getConfiguration: () => ({ get: (_key: string, fallback: boolean) => isEnabled ?? fallback }),
        applyEdit: async (edit: vscode.WorkspaceEdit) => { applied = applyEdit(openDocuments[0], edit); return true; }
    },
    env: { clipboard: { writeText: async (text: string) => { clipboard.push(text); } } },
    commands: {
        registerCommand(name: string, handler: (...args: unknown[]) => unknown, self?: unknown) {
            commands.set(name, handler.bind(self));
            return disposable;
        }
    },
    languages: {
        registerCodeActionsProvider(_selector: unknown, provider: vscode.CodeActionProvider) {
            actionProviders.push(provider);
            return disposable;
        },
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

function open(marked: string): vscode.TextDocument {
    const document = createDocument(marked.replace(/¦/g, ''));
    openDocuments.splice(0, 1, document);
    return document;
}

function applyEdit(document: vscode.TextDocument, edit: vscode.WorkspaceEdit): string {
    const [[, range, code]] = (edit as unknown as { edits: [unknown, vscode.Range, string][] }).edits;
    const text = document.getText();
    return text.slice(0, document.offsetAt(range.start)) + code + text.slice(document.offsetAt(range.end));
}

/** Offers actions at the `¦` marker, or for the selection between two of them. */
async function actionsAt(marked: string, options: vscode.TextEditorOptions = {}, isCancellationRequested = false) {
    editorOptions = options;
    const document = open(marked);
    const start = marked.indexOf('¦');
    const end = Math.max(start, marked.lastIndexOf('¦') - 1);
    const range = { start: document.positionAt(start), end: document.positionAt(end) } as vscode.Range;
    const token = { isCancellationRequested } as vscode.CancellationToken;
    const actions = await actionProviders[0].provideCodeActions(document, range, {} as vscode.CodeActionContext, token);
    return (actions as vscode.CodeAction[]).map(({ title, kind, edit }) => ({ title, kind, result: applyEdit(document, edit!) }));
}

/** Runs a link from a hover the way VS Code does. */
async function follow(hover: string, label: string): Promise<void> {
    // A Markdown link ends at the first unmatched parenthesis.
    const link = new RegExp(`\\[${label}\\]\\(command:([\\w.-]+)\\?([^()\\s]*)\\)`).exec(hover);
    assert.ok(link, hover);
    await commands.get(link[1])!(...decodeLinkArguments(link[2]));
}

async function hoverAt(marked: string, isCancellationRequested = false): Promise<string> {
    const document = open(marked);
    const token = { isCancellationRequested } as vscode.CancellationToken;
    const hover = await providers[0].provideHover(document, document.positionAt(marked.indexOf('¦')), token);
    return (hover?.contents ?? []).map(part => (part as vscode.MarkdownString).value).join('\n');
}

test('works without any setup', async () => {
    assert.equal(providers.length, 1);
    assert.match(await hoverAt('const q = a ¦? 1 : 2;'), /If-Else View/);
});

test('the setting turns everything off', async () => {
    isEnabled = false;
    assert.equal(await hoverAt('const q = ¦a ? 1 : 2;'), '');
    assert.deepEqual(await actionsAt('const q = ¦a ? 1 : 2;'), []);
    isEnabled = undefined;
});

test('only a safe replacement has links', async () => {
    assert.match(await hoverAt('const q = ¦a ? 1 : 2;'), /let q;[\s\S]*Replace[\s\S]*Copy To Clipboard/);

    const preview = await hoverAt('f(¦a ? 1 : 2);');
    assert.match(preview, /Preview only/);
    assert.doesNotMatch(preview, /command:/);

    const refusal = await hoverAt('¦if (a) { f(); g(); } else { h(); }');
    assert.match(refusal, /more than one statement/);
    assert.doesNotMatch(refusal, /command:|```/);
    assert.match(await hoverAt('if (a) { f(); g(); } ¦else { h(); }'), /more than one statement/);
    assert.equal(await hoverAt('if (¦a) { f(); g(); } else { h(); }'), '');
});

test('the copy link carries the exact code, whatever it contains', async () => {
    const hover = await hoverAt('if (¦a) { f(")", "\\"", `(`); } else { g("]("); }');
    await follow(hover, 'Copy To Clipboard');
    assert.deepEqual(clipboard, ['a ? f(")", "\\"", `(`) : g("](");']);
});

test('copied code keeps text that looks like an escape', async () => {
    await follow(await hoverAt('if (¦a) { f("x%20y"); } else { g("%28"); }'), 'Copy To Clipboard');
    assert.equal(clipboard.pop(), 'a ? f("x%20y") : g("%28");');
});

test('concurrent hovers all finish, each with its own result', { timeout: 2000 }, async () => {
    const codes = ['const q = ¦a ? 1 : 2;', 'const q = ¦a ? 1 : 2;', 'const r = ¦b ? 3 : 4;'];
    const results = await Promise.all(codes.map(code => hoverAt(code)));
    assert.deepEqual(results.map(result => /let (\w)/.exec(result)?.[1]), ['q', 'q', 'r']);
});

test('a cancelled hover does no work', async () => {
    assert.equal(await hoverAt('const q = ¦a ? 1 : 2;', true), '');
    assert.deepEqual(await actionsAt('const q = ¦a ? 1 : 2;', {}, true), []);
});

const NESTED = `function f() {
\tif (c) {
\t\treturn ¦a ? "x" : b ? \`one
two\` : "z";
\t}
}`;

test('the action replaces the whole statement and matches its indentation', async () => {
    const [action, ...others] = await actionsAt(NESTED, { insertSpaces: false, tabSize: 4 });
    assert.deepEqual(others, []);
    assert.equal(action.title, 'Convert to if-else');
    assert.equal(action.kind, 'refactor.rewrite');
    // The second line of the string must not move.
    assert.equal(action.result, `function f() {
\tif (c) {
\t\tif (a) {
\t\t\treturn "x";
\t\t} else if (b) {
\t\t\treturn \`one
two\`;
\t\t} else {
\t\t\treturn "z";
\t\t}
\t}
}`);
});

test('the action uses the indent size of the editor', async () => {
    const [{ result }] = await actionsAt('{\n  const q = ¦a ? (b ? 1 : 2) : 3;\n}', { insertSpaces: true, tabSize: 2, indentSize: 2 });
    assert.equal(result, `{
  let q;
  if (a) {
    if (b) {
      q = 1;
    } else {
      q = 2;
    }
  } else {
    q = 3;
  }
}`);
});

test('a separate indent size wins over the tab size', async () => {
    const [{ result }] = await actionsAt('return ¦a ? 1 : 2;', { insertSpaces: true, tabSize: 8, indentSize: 2 });
    assert.match(result, /\n {2}return 1;/);
});

test('an if-else is replaced in place', async () => {
    const [action] = await actionsAt('{\n  ¦if (a) {\n    return 1;\n  }\n  return 2;\n}');
    assert.equal(action.title, 'Convert to ternary');
    assert.equal(action.result, '{\n  return a ? 1 : 2;\n}');
});

test('the action says when comments would be lost', async () => {
    const [action] = await actionsAt('if (¦a) {\n  // why\n  x();\n} else { y(); }');
    assert.equal(action.title, 'Convert to ternary (removes comments)');
});

const NOT_OFFERED: [string, string][] = [
    ['a preview', 'f(¦a ? 1 : 2);'],
    ['a refusal', '¦if (a) { f(); g(); } else { h(); }'],
    ['code in a branch', 'if (a) { ¦x(); } else { y(); }'],
    ['a selection beyond the statement', '¦a ? x() : y();\nz();¦'],
];

for (const [name, marked] of NOT_OFFERED) {
    test(`no action for ${name}`, async () => assert.deepEqual(await actionsAt(marked), []));
}

test('selecting the conditional itself still offers the action', async () => {
    assert.equal((await actionsAt('¦a ? x() : y();¦\nz();')).length, 1);
});

test('the Replace link edits the hovered code, but never code that changed', async () => {
    const hover = await hoverAt('{\n    return a ¦? 1 : 2;\n}');
    await follow(hover, 'Replace');
    assert.equal(applied, '{\n    if (a) {\n        return 1;\n    } else {\n        return 2;\n    }\n}');

    applied = null;
    messages.length = 0;
    (openDocuments[0] as { version: number }).version++;
    await follow(hover, 'Replace');
    assert.equal(applied, null);
    assert.match(messages.join(), /Nothing was replaced/);
});
