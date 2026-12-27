import * as vscode from 'vscode';
import type { Conversion } from '../converters/conversion';
import type { DocumentConverter } from './DocumentConverter';

export const COPY_COMMAND = 'ternary-visualizer.copy';
export const REPLACE_COMMAND = 'ternary-visualizer.replace';

export class ConditionalHoverProvider implements vscode.HoverProvider {
    constructor(private readonly converter: DocumentConverter) { }

    async provideHover(
        document: vscode.TextDocument,
        position: vscode.Position,
        token: vscode.CancellationToken
    ): Promise<vscode.Hover | null> {
        if (token.isCancellationRequested) { return null; }

        const { version } = document;
        const result = await this.converter.convert(document, position);
        if (!result || token.isCancellationRequested) { return null; }

        const { from, conversion, trigger, isOnCondition } = result;
        // Most ordinary ifs have no ternary form, so say why only when the keyword itself is hovered.
        if (from === 'if-else' && conversion.kind === 'refused' && isOnCondition) { return null; }

        const title = from === 'if-else' ? 'Ternary View:' : 'If-Else View:';
        const replaceArgs = [document.uri.toString(), version, position.line, position.character];
        return new vscode.Hover(this.describe(title, conversion, replaceArgs), trigger);
    }

    /** Only code that can safely replace the original gets links. */
    private describe(title: string, conversion: Conversion, replaceArgs: unknown[]): vscode.MarkdownString[] {
        if (conversion.kind === 'refused') {
            return [new vscode.MarkdownString(`**${title}** not available. ${conversion.reason}`)];
        }

        const code = new vscode.MarkdownString(`**${title}**\n\`\`\`typescript\n${conversion.code}\n\`\`\`\n`);
        if (conversion.kind === 'preview') {
            return [code, new vscode.MarkdownString(`Preview only: ${conversion.reason}`)];
        }

        const notes = [...conversion.notes, ...conversion.losesComments ? ['Some comments are not carried over.'] : []];
        const links = new vscode.MarkdownString([
            commandLink('Replace', REPLACE_COMMAND, replaceArgs),
            commandLink('Copy To Clipboard', COPY_COMMAND, [conversion.code])
        ].join(' | '));
        links.isTrusted = true;
        return [code, ...notes.length > 0 ? [new vscode.MarkdownString(notes.join(' '))] : [], links];
    }
}

function commandLink(label: string, command: string, args: unknown[]): string {
    // VS Code decodes the arguments twice, so encode them twice; otherwise a `%3A` in a path or a `%20` in
    // code would change. encodeURIComponent keeps parentheses, and an unmatched one would end the link.
    const query = encodeURIComponent(encodeURIComponent(JSON.stringify(args))).replace(/\(/g, '%28').replace(/\)/g, '%29');
    return `[${label}](command:${command}?${query})`;
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
