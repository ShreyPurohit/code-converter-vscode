import type { IfStatement } from '@babel/types';
import type * as vscode from 'vscode';
import { IfElseToTernaryConverter } from '../converters/IfElseToTernaryConverter';
import { BaseHoverProvider } from './BaseHoverProvider';

export class IfElseHoverProvider extends BaseHoverProvider {
    private converter = new IfElseToTernaryConverter();

    provideHover(
        document: vscode.TextDocument,
        position: vscode.Position,
        token: vscode.CancellationToken
    ): vscode.Hover | null {
        if (!document.getWordRangeAtPosition(position)) { return null; }

        const target = this.astParser.findAtPosition('IfStatement', position, document, token);
        if (!target) { return null; }
        if (!this.isConverterEnabled()) { return this.createEnableHover(); }

        const conversion = this.converter.convert(target);
        // Explain a refusal on the condition only, not on every word inside a large body.
        const { test } = target.ancestry[0] as IfStatement;
        if (conversion.kind === 'refused' && document.offsetAt(position) > test.end!) { return null; }

        return this.createConversionHover('Ternary View:', conversion, 'ternary-visualizer.copyTernary');
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
