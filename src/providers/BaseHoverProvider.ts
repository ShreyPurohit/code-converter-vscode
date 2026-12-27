import * as vscode from 'vscode';
import type { Conversion } from '../converters/conversion';
import { ASTParser } from '../utils/AstParser';

export abstract class BaseHoverProvider implements vscode.HoverProvider {
    protected astParser: ASTParser;
    protected context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.astParser = new ASTParser();
        this.context = context;
    }

    abstract provideHover(
        document: vscode.TextDocument,
        position: vscode.Position,
        token: vscode.CancellationToken
    ): vscode.Hover | null;

    protected isConverterEnabled(): boolean {
        return this.context.globalState.get<boolean>('ternaryConverterEnabled', false);
    }

    protected createEnableHover(): vscode.Hover {
        const enableMessage = new vscode.MarkdownString(
            '[Enable Converter](command:ternary-visualizer.toggleConverter)'
        );
        enableMessage.isTrusted = true;
        return new vscode.Hover([enableMessage]);
    }

    /** Only code that can safely replace the original gets a copy link. */
    protected createConversionHover(title: string, conversion: Conversion, copyCommand: string): vscode.Hover {
        const contents: vscode.MarkdownString[] = [];
        const actions = ['[Disable Converter](command:ternary-visualizer.toggleConverter)'];

        if (conversion.kind === 'refused') {
            contents.push(new vscode.MarkdownString(`**${title}** not available. ${conversion.reason}`));
        } else {
            contents.push(new vscode.MarkdownString(`**${title}**\n\`\`\`typescript\n${conversion.code}\n\`\`\`\n`));
            if (conversion.kind === 'preview') {
                contents.push(new vscode.MarkdownString(`Preview only: ${conversion.reason}`));
            } else {
                if (conversion.notes.length > 0) {
                    contents.push(new vscode.MarkdownString(conversion.notes.join(' ')));
                }
                const args = encodeURIComponent(JSON.stringify(conversion.code));
                actions.unshift(`[Copy To Clipboard](command:${copyCommand}?${args})`);
            }
        }

        const actionButtons = new vscode.MarkdownString(actions.join(' | '));
        actionButtons.isTrusted = true;
        return new vscode.Hover([...contents, actionButtons]);
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
