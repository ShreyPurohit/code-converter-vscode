import * as vscode from 'vscode';
import type { Conversion } from '../converters/conversion';
import { IfElseToTernaryConverter } from '../converters/IfElseToTernaryConverter';
import { TernaryToIfElseConverter } from '../converters/TernaryToIfElseConverter';
import { ConditionalFinder } from '../utils/ConditionalFinder';

export const COPY_COMMAND = 'ternary-visualizer.copy';

export class ConditionalHoverProvider implements vscode.HoverProvider {
    private readonly finder = new ConditionalFinder();
    private readonly ternaryConverter = new TernaryToIfElseConverter();
    private readonly ifElseConverter = new IfElseToTernaryConverter();

    async provideHover(
        document: vscode.TextDocument,
        position: vscode.Position,
        token: vscode.CancellationToken
    ): Promise<vscode.Hover | null> {
        const isEnabled = vscode.workspace.getConfiguration('ternary-visualizer', document).get('enabled', true);
        if (!isEnabled || token.isCancellationRequested) { return null; }

        const found = await this.finder.find(document.getText(), document.languageId, document.offsetAt(position));
        if (!found || token.isCancellationRequested) { return null; }

        const { target, trigger } = found;
        const [node] = target.ancestry;
        const isIf = node.type === 'IfStatement';
        const conversion = isIf ? this.ifElseConverter.convert(target) : this.ternaryConverter.convert(target);
        // Most ordinary ifs have no ternary form, so say why only when the keyword itself is hovered.
        if (isIf && conversion.kind === 'refused' && trigger.start === node.test.start) { return null; }

        const contents = this.describe(isIf ? 'Ternary View:' : 'If-Else View:', conversion);
        const range = new vscode.Range(document.positionAt(trigger.start), document.positionAt(trigger.end));
        return new vscode.Hover(contents, range);
    }

    /** Only code that can safely replace the original gets a copy link. */
    private describe(title: string, conversion: Conversion): vscode.MarkdownString[] {
        if (conversion.kind === 'refused') {
            return [new vscode.MarkdownString(`**${title}** not available. ${conversion.reason}`)];
        }

        const code = new vscode.MarkdownString(`**${title}**\n\`\`\`typescript\n${conversion.code}\n\`\`\`\n`);
        if (conversion.kind === 'preview') {
            return [code, new vscode.MarkdownString(`Preview only: ${conversion.reason}`)];
        }

        // encodeURIComponent keeps parentheses, and an unmatched one would end the Markdown link.
        const args = encodeURIComponent(JSON.stringify(conversion.code)).replace(/\(/g, '%28').replace(/\)/g, '%29');
        const copyLink = new vscode.MarkdownString(`[Copy To Clipboard](command:${COPY_COMMAND}?${args})`);
        copyLink.isTrusted = true;
        const notes = conversion.notes.length > 0 ? [new vscode.MarkdownString(conversion.notes.join(' '))] : [];
        return [code, ...notes, copyLink];
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
