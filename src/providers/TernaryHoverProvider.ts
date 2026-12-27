import type * as vscode from 'vscode';
import { TernaryToIfElseConverter } from '../converters/TernaryToIfElseConverter';
import { BaseHoverProvider } from './BaseHoverProvider';

export class TernaryHoverProvider extends BaseHoverProvider {
    private converter = new TernaryToIfElseConverter();

    provideHover(
        document: vscode.TextDocument,
        position: vscode.Position,
        token: vscode.CancellationToken
    ): vscode.Hover | null {
        if (!document.getWordRangeAtPosition(position)) { return null; }

        const target = this.astParser.findAtPosition('ConditionalExpression', position, document, token);
        if (!target) { return null; }
        if (!this.isConverterEnabled()) { return this.createEnableHover(); }

        return this.createConversionHover(
            'If-Else View:',
            this.converter.convert(target),
            'ternary-visualizer.copyIfElse'
        );
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
