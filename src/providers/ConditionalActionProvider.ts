import * as vscode from 'vscode';
import type { DocumentConverter } from './DocumentConverter';

export class ConditionalActionProvider implements vscode.CodeActionProvider {
    static readonly metadata: vscode.CodeActionProviderMetadata = {
        providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite]
    };

    constructor(private readonly converter: DocumentConverter) { }

    async provideCodeActions(
        document: vscode.TextDocument,
        selection: vscode.Range,
        _context: vscode.CodeActionContext,
        token: vscode.CancellationToken
    ): Promise<vscode.CodeAction[]> {
        if (token.isCancellationRequested) { return []; }

        const action = await this.createAction(document, selection);
        return action && !token.isCancellationRequested ? [action] : [];
    }

    /** Runs the action at a position, unless the document changed since it was offered. */
    async replace(uri: string, version: number, line: number, character: number): Promise<void> {
        const document = vscode.workspace.textDocuments.find(candidate => candidate.uri.toString() === uri);
        const position = new vscode.Position(line, character);
        const action = document
            ? await this.createAction(document, new vscode.Range(position, position))
            : null;

        // Checked last, because the document can also change while the action is being created.
        const isApplied = action?.edit && document?.version === version && await vscode.workspace.applyEdit(action.edit);
        if (!isApplied) {
            vscode.window.showInformationMessage('Nothing was replaced, because the code has changed. Hover it again.');
        }
    }

    private async createAction(document: vscode.TextDocument, selection: vscode.Range): Promise<vscode.CodeAction | null> {
        const result = await this.converter.convert(document, selection.start, indentUnitOf(document));
        if (result?.conversion.kind !== 'replacement') { return null; }

        const { code, start, end, losesComments } = result.conversion;
        // A larger selection is about more than this conditional.
        if (document.offsetAt(selection.end) > end) { return null; }

        const title = result.from === 'if-else' ? 'Convert to ternary' : 'Convert to if-else';
        const action = new vscode.CodeAction(
            losesComments ? `${title} (removes comments)` : title,
            vscode.CodeActionKind.RefactorRewrite
        );
        action.edit = new vscode.WorkspaceEdit();
        action.edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), code);
        return action;
    }
}

function indentUnitOf(document: vscode.TextDocument): string {
    const editor = vscode.window.visibleTextEditors.find(candidate => candidate.document === document);
    if (editor?.options.insertSpaces === false) { return '\t'; }
    // Older versions of VS Code have no separate indent size.
    const size = editor?.options.indentSize ?? editor?.options.tabSize;
    return ' '.repeat(typeof size === 'number' ? size : 4);
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
