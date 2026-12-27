import { parse } from '@babel/parser';
import traverse, { type NodePath } from '@babel/traverse';
import type { Node, File } from '@babel/types';
import type * as vscode from 'vscode';
import type { ConversionTarget } from '../converters/conversion';
import { ASTCache } from './Cache';

export class ASTParser {
    private cache = new ASTCache();

    private parseCode(code: string, document: vscode.TextDocument): File {
        const cachedAST = this.cache.get(document.uri.toString(), code);
        if (cachedAST) {
            return cachedAST;
        }

        const ast = parse(code, {
            sourceType: 'module',
            plugins: ['typescript', 'jsx'],
        });

        this.cache.set(document.uri.toString(), ast, code);
        return ast;
    }

    private isPositionWithinNode(node: Node, position: vscode.Position): boolean {
        const nodeStart = node.loc?.start;
        const nodeEnd = node.loc?.end;

        if (!nodeStart || !nodeEnd) { return false; }

        const posLine = position.line + 1;
        const posChar = position.character;

        if (posLine < nodeStart.line || posLine > nodeEnd.line) { return false; }
        if (posLine === nodeStart.line && posChar < nodeStart.column) { return false; }
        if (posLine === nodeEnd.line && posChar > nodeEnd.column) { return false; }

        return true;
    }

    /** Finds the innermost node of the given type around the position. */
    findAtPosition(
        type: 'ConditionalExpression' | 'IfStatement',
        position: vscode.Position,
        document: vscode.TextDocument,
        token: vscode.CancellationToken
    ): ConversionTarget | null {
        if (token.isCancellationRequested) { return null; }

        try {
            const source = document.getText();
            const ast = this.parseCode(source, document);
            let ancestry: Node[] | null = null;

            traverse(ast, {
                [type]: (path: NodePath) => {
                    if (this.isPositionWithinNode(path.node, position)) {
                        ancestry = path.getAncestry().map(ancestor => ancestor.node);
                    }
                }
            });

            return ancestry && { ancestry, source, comments: ast.comments ?? [] };
        } catch (error) {
            console.error('Error parsing code:', error);
            return null;
        }
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
