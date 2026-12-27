import * as vscode from 'vscode';
import type { Conversion } from '../converters/conversion';
import { IfElseToTernaryConverter } from '../converters/IfElseToTernaryConverter';
import { TernaryToIfElseConverter } from '../converters/TernaryToIfElseConverter';
import { ConditionalFinder } from '../utils/ConditionalFinder';

export interface DocumentConversion {
    from: 'if-else' | 'ternary';
    conversion: Conversion;
    /** The condition or keyword under the cursor. */
    trigger: vscode.Range;
    isOnCondition: boolean;
}

/** Converts the conditional at a position. Shared, so hovers and actions parse a file only once. */
export class DocumentConverter {
    private readonly finder = new ConditionalFinder();
    private readonly ternaryConverter = new TernaryToIfElseConverter();
    private readonly ifElseConverter = new IfElseToTernaryConverter();

    /** With an indent unit, new lines are indented to fit the place they will be inserted. */
    async convert(
        document: vscode.TextDocument,
        position: vscode.Position,
        indentUnit?: string
    ): Promise<DocumentConversion | null> {
        const isEnabled = vscode.workspace.getConfiguration('ternary-visualizer', document).get('enabled', true);
        if (!isEnabled) { return null; }

        const found = await this.finder.find(document.getText(), document.languageId, document.offsetAt(position));
        if (!found) { return null; }

        const { target, trigger } = found;
        const [node] = target.ancestry;
        const isIf = node.type === 'IfStatement';
        return {
            from: isIf ? 'if-else' : 'ternary',
            conversion: isIf ? this.ifElseConverter.convert(target) : this.ternaryConverter.convert(target, indentUnit),
            trigger: new vscode.Range(document.positionAt(trigger.start), document.positionAt(trigger.end)),
            isOnCondition: 'test' in node && node.test?.start === trigger.start
        };
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
