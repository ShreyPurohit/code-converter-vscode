import type { ConditionalExpression, Expression, Node } from '@babel/types';
import { Conversion, ConversionTarget, findStatementList, indentationAt, parenthesize, SourceSlicer, startsLikeStatement } from './conversion';

/** How to indent generated lines. Copied source keeps its own indentation: it may be inside a string. */
interface Layout {
    unit: string;
    base: string;
}

const PLAIN: Layout = { unit: '    ', base: '' };

/** A statement whose whole value is the ternary, so each branch can become its own statement. */
interface Host {
    statement: Node;
    /** Code that has to come before the if. */
    declaration: string;
    /** Code in front of each branch's value. */
    prefix: string;
    notes: string[];
}

export class TernaryToIfElseConverter {
    /** With an indent unit, the replacement is indented to match the statement it replaces. */
    convert(target: ConversionTarget, indentUnit?: string): Conversion {
        const node = target.ancestry[0] as ConditionalExpression;
        const slicer = new SourceSlicer(target);
        const host = this.findHost(target, slicer);

        if (!host) {
            return {
                kind: 'preview',
                code: this.render(node, slicer, '', '', PLAIN),
                reason: this.explainPreview(target.ancestry[1])
            };
        }

        const { start, end } = host.statement;
        const layout = indentUnit === undefined
            ? PLAIN
            : { unit: indentUnit, base: indentationAt(target.source, start!) };
        const declaration = host.declaration && `${host.declaration}\n${layout.base}`;
        const code = declaration + this.render(node, slicer, host.prefix, ';', layout);
        return {
            kind: 'replacement', code, start: start!, end: end!,
            notes: host.notes, losesComments: slicer.losesComments(start!, end!)
        };
    }

    private findHost({ ancestry }: ConversionTarget, slicer: SourceSlicer): Host | null {
        const [node, parent, grandparent, greatGrandparent] = ancestry;
        const plain = { declaration: '', notes: [] };

        if (parent?.type === 'ExpressionStatement') {
            return { ...plain, statement: parent, prefix: '' };
        }
        if (parent?.type === 'ReturnStatement') {
            return { ...plain, statement: parent, prefix: 'return ' };
        }
        // Other targets and operators read their left side before the test runs.
        if (
            parent?.type === 'AssignmentExpression' && parent.right === node && parent.operator === '=' &&
            parent.left.type === 'Identifier' && grandparent?.type === 'ExpressionStatement'
        ) {
            return { ...plain, statement: grandparent, prefix: `${parent.left.name} = ` };
        }
        if (
            parent?.type === 'VariableDeclarator' && parent.id.type === 'Identifier' &&
            grandparent?.type === 'VariableDeclaration' && grandparent.declarations.length === 1 &&
            (grandparent.kind === 'const' || grandparent.kind === 'let' || grandparent.kind === 'var') &&
            findStatementList(grandparent, greatGrandparent)
        ) {
            const isConst = grandparent.kind === 'const';
            return {
                statement: grandparent,
                declaration: `${isConst ? 'let' : grandparent.kind} ${slicer.take(parent.id)};`,
                prefix: `${parent.id.name} = `,
                notes: isConst ? ['`const` becomes `let`, because the value is assigned inside the branches. TypeScript may infer a wider type.'] : []
            };
        }
        return null;
    }

    private explainPreview(parent: Node | undefined): string {
        switch (parent?.type) {
            case 'JSXExpressionContainer': return 'JSX cannot contain an if-else statement.';
            case 'ConditionalExpression': return 'this is part of a larger ternary.';
            default: return 'the ternary is part of a larger expression.';
        }
    }

    private render(node: ConditionalExpression, slicer: SourceSlicer, prefix: string, suffix: string, layout: Layout): string {
        const { unit, base } = layout;
        const inner = { unit, base: base + unit };
        const renderBranch = (branch: Expression): string => {
            if (branch.type === 'ConditionalExpression') {
                return inner.base + this.render(branch, slicer, prefix, suffix, inner);
            }
            const value = slicer.take(branch);
            const needsParens = branch.type === 'SequenceExpression' || (prefix === '' && startsLikeStatement(value));
            return `${inner.base}${prefix}${parenthesize(value, needsParens)}${suffix}`;
        };

        const head = `if (${slicer.take(node.test)}) {\n${renderBranch(node.consequent)}\n${base}} else `;
        return node.alternate.type === 'ConditionalExpression'
            ? head + this.render(node.alternate, slicer, prefix, suffix, layout)
            : `${head}{\n${renderBranch(node.alternate)}\n${base}}`;
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
