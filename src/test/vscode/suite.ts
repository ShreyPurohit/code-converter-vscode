import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

/** Checks what only the real editor can show: registration, settings and edits. */
const CHECKS: [string, () => Promise<void>][] = [
    ['a ternary shows its if-else', async () => {
        assert.match(await hoverAt('return a ¦? 1 : 2;'), /If-Else View:[\s\S]*return 1;[\s\S]*\[Replace\]/);
    }],
    ['an if-else shows its ternary', async () => {
        assert.match(await hoverAt('¦if (a) { x(); } else { y(); }'), /Ternary View:[\s\S]*a \? x\(\) : y\(\);/);
    }],
    ['a file with decorators and a syntax error still works', async () => {
        assert.match(await hoverAt('@x class K {}\nconst = ;\nfoo();\nreturn a ¦? 1 : 2;'), /If-Else View/);
    }],
    ['concurrent hovers all finish', async () => {
        const { document, position } = await open('return a ¦? 1 : 2;');
        const hovers = await Promise.all([1, 2, 3].map(() => hover(document, position)));
        assert.ok(hovers.every(text => text.includes('If-Else View')), JSON.stringify(hovers));
    }],
    ['the setting turns hovers off', async () => {
        const settings = vscode.workspace.getConfiguration('ternary-visualizer');
        await settings.update('enabled', false, vscode.ConfigurationTarget.Global);
        assert.equal(await hoverAt('return a ¦? 1 : 2;'), '');
        await settings.update('enabled', undefined, vscode.ConfigurationTarget.Global);
        assert.notEqual(await hoverAt('return a ¦? 1 : 2;'), '');
    }],
    ['the action edits the document and undo restores it', async () => {
        const { document, position } = await open('{\r\n  return a ¦? 1 : 2;\r\n}', { insertSpaces: true, indentSize: 2 });
        const before = document.getText();
        const actions = await actionsAt(document, position);
        const action = actions.find(({ title }) => title === 'Convert to if-else');
        assert.ok(action?.edit, JSON.stringify(actions.map(({ title }) => title)));

        assert.ok(await vscode.workspace.applyEdit(action.edit));
        const lines = ['{', '  if (a) {', '    return 1;', '  } else {', '    return 2;', '  }', '}'];
        assert.equal(document.getText(), lines.join('\r\n'));
        await vscode.commands.executeCommand('undo');
        assert.equal(document.getText(), before);
    }],
    ['the Replace link edits the document', async () => {
        const { document, position } = await open('return a ¦? 1 : 2;');
        const link = /\[Replace\]\(command:([\w.-]+)\?([^()\s]*)\)/.exec(await hover(document, position));
        assert.ok(link);
        await vscode.commands.executeCommand(link[1], ...JSON.parse(decodeURIComponent(link[2])));
        assert.match(document.getText(), /^if \(a\) \{/);
    }],
];

export async function run(): Promise<void> {
    console.log(`VS Code ${vscode.version}, Node ${process.versions.node}`);
    // Opening a document only starts activation, so wait for it.
    const extension = vscode.extensions.all.find(({ id }) => id.endsWith('.code-converter'));
    assert.ok(extension, 'the extension is not installed');
    await extension.activate();

    let failures = 0;
    for (const [name, check] of CHECKS) {
        try {
            await check();
            console.log(`  ok: ${name}`);
        } catch (error) {
            failures++;
            console.error(`  FAILED: ${name}\n`, error);
        }
    }
    assert.equal(failures, 0, `${failures} editor checks failed`);
}

/** Opens a TypeScript file with the cursor at the `¦` marker. */
async function open(marked: string, options: vscode.TextEditorOptions = {}) {
    const document = await vscode.workspace.openTextDocument({ language: 'typescript', content: marked.replace('¦', '') });
    const editor = await vscode.window.showTextDocument(document);
    editor.options = options;
    return { document, position: document.positionAt(marked.indexOf('¦')) };
}

async function hoverAt(marked: string): Promise<string> {
    const { document, position } = await open(marked);
    return hover(document, position);
}

/** VS Code cancels the request when anything changes meanwhile, so ask again a few times. */
async function actionsAt(document: vscode.TextDocument, position: vscode.Position, attempts = 5): Promise<vscode.CodeAction[]> {
    try {
        return await vscode.commands.executeCommand<vscode.CodeAction[]>(
            'vscode.executeCodeActionProvider', document.uri, new vscode.Range(position, position), 'refactor.rewrite'
        );
    } catch (error) {
        if (attempts <= 1 || !(error instanceof Error) || error.name !== 'Canceled') { throw error; }
        return actionsAt(document, position, attempts - 1);
    }
}

/** The text of this extension's hover; TypeScript adds its own. */
async function hover(document: vscode.TextDocument, position: vscode.Position): Promise<string> {
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', document.uri, position);
    const texts = hovers.map(({ contents }) => contents.map(part => (part as vscode.MarkdownString).value).join('\n'));
    return texts.find(text => / View:/.test(text)) ?? '';
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
