import type { AssignmentExpression, Expression, IfStatement, Node, Statement } from '@babel/types';
import { Conversion, ConversionTarget, findStatementList, parenthesize, SourceSlicer, startsLikeStatement } from './conversion';

/** What a branch does: another if, a single statement, or nothing (missing or empty). */
type Branch = Tree | Statement | null;

interface Tree {
    type: 'Tree';
    test: Expression;
    consequent: Branch;
    alternate: Branch;
}

const TEST_NEEDS_PARENS = new Set<Node['type']>([
    'AssignmentExpression', 'ConditionalExpression', 'SequenceExpression', 'ArrowFunctionExpression',
    'YieldExpression', 'TSAsExpression', 'TSSatisfiesExpression'
]);
const BRANCH_NEEDS_PARENS = new Set<Node['type']>([
    'AssignmentExpression', 'ConditionalExpression', 'SequenceExpression', 'ArrowFunctionExpression',
    'YieldExpression'
]);

class UnsupportedBranch extends Error { }

export class IfElseToTernaryConverter {
    /** Converts only when every branch has the same shape; anything else is refused with a reason. */
    convert(target: ConversionTarget): Conversion {
        try {
            return this.convertStatement(target);
        } catch (error) {
            if (error instanceof UnsupportedBranch) {
                return { kind: 'refused', reason: error.message };
            }
            throw error;
        }
    }

    private convertStatement(target: ConversionTarget): Conversion {
        const node = target.ancestry[0] as IfStatement;
        const tree = this.buildTree(node);
        const leaves = this.collectLeaves(tree);
        const statements = leaves.filter(leaf => leaf !== null);

        if (statements.length === 0) {
            throw new UnsupportedBranch('Every branch is empty.');
        }
        if (statements.some(leaf => leaf.type === 'ReturnStatement')) {
            return this.convertReturns(target, tree, leaves);
        }

        const unsupported = statements.find(leaf => leaf.type !== 'ExpressionStatement');
        if (unsupported) {
            throw new UnsupportedBranch(`A branch contains ${this.describe(unsupported)}, which cannot be part of a ternary.`);
        }
        return this.convertExpressions(target, tree, leaves);
    }

    private convertReturns(target: ConversionTarget, tree: Tree, leaves: (Statement | null)[]): Conversion {
        const node = target.ancestry[0];
        const slicer = new SourceSlicer(target);
        const notes: string[] = [];
        let end = node.end!;
        let fallback: Expression | null = null;

        const missing = leaves.filter(leaf => leaf === null).length;
        if (leaves.some(leaf => leaf !== null && leaf.type !== 'ReturnStatement')) {
            throw new UnsupportedBranch('Only some branches return.');
        }
        if (missing > 0) {
            // A path without a return falls through to the statement after the if.
            const list = findStatementList(node, target.ancestry[1]);
            const next = list?.[list.indexOf(node as Statement) + 1];
            if (missing > 1 || next?.type !== 'ReturnStatement' || !next.argument) {
                throw new UnsupportedBranch('Not every path returns a value.');
            }
            fallback = next.argument;
            end = next.end!;
            notes.push('This also replaces the return statement that follows.');
        }

        const code = this.render(tree, slicer, leaf => {
            const value = leaf === null ? fallback : leaf.type === 'ReturnStatement' ? leaf.argument : null;
            if (!value) {
                throw new UnsupportedBranch('A branch returns without a value.');
            }
            return value;
        });
        return {
            kind: 'replacement', code: `return ${code};`, start: node.start!, end,
            notes, losesComments: slicer.losesComments(node.start!, end)
        };
    }

    private convertExpressions(target: ConversionTarget, tree: Tree, leaves: (Statement | null)[]): Conversion {
        const node = target.ancestry[0];
        const slicer = new SourceSlicer(target);
        const variable = this.findSharedVariable(leaves);

        let code = this.render(tree, slicer, leaf => {
            const expression = leaf?.type === 'ExpressionStatement' ? leaf.expression : null;
            return variable ? (expression as AssignmentExpression).right : expression;
        });
        if (variable) {
            code = `${variable} = ${code}`;
        } else if (startsLikeStatement(code)) {
            code = this.render(tree, slicer, leaf => leaf?.type === 'ExpressionStatement' ? leaf.expression : null, true);
        }
        if (this.wouldJoinPreviousLine(target, code)) {
            code = `;${code}`;
        }

        return {
            kind: 'replacement', code: `${code};`, start: node.start!, end: node.end!,
            notes: [], losesComments: slicer.losesComments(node.start!, node.end!)
        };
    }

    /**
     * The variable that every branch assigns, if there is one. Only a plain name with `=` qualifies:
     * `o[key()] = …` and `v += …` read their left side before the test would run.
     */
    private findSharedVariable(leaves: (Statement | null)[]): string | null {
        const names = leaves.map(leaf => {
            const expression = leaf?.type === 'ExpressionStatement' ? leaf.expression : null;
            return expression?.type === 'AssignmentExpression' && expression.operator === '=' &&
                expression.left.type === 'Identifier' ? expression.left.name : null;
        });
        return names.every(name => name === names[0]) ? names[0] : null;
    }

    /** Without a semicolon, `foo()` followed by a line starting with `(` or `[` is one expression. */
    private wouldJoinPreviousLine({ ancestry, source }: ConversionTarget, code: string): boolean {
        const [node, parent] = ancestry;
        const list = findStatementList(node, parent);
        if (!list || !/^[(\[`+\-/<]/.test(code)) { return false; }

        const directives = parent.type === 'Program' || parent.type === 'BlockStatement' ? parent.directives ?? [] : [];
        const previous = list[list.indexOf(node as Statement) - 1] ?? directives[directives.length - 1];
        return previous !== undefined && source[previous.end! - 1] !== ';';
    }

    private buildTree(node: IfStatement): Tree {
        return {
            type: 'Tree',
            test: node.test,
            consequent: this.buildBranch(node.consequent),
            alternate: this.buildBranch(node.alternate)
        };
    }

    private buildBranch(node: Statement | null | undefined): Branch {
        if (!node || node.type === 'EmptyStatement') { return null; }
        if (node.type === 'IfStatement') { return this.buildTree(node); }
        if (node.type !== 'BlockStatement') { return node; }
        if (node.body.length > 1) {
            throw new UnsupportedBranch('A branch contains more than one statement.');
        }
        return this.buildBranch(node.body[0]);
    }

    private collectLeaves(branch: Branch): (Statement | null)[] {
        return branch?.type === 'Tree'
            ? [...this.collectLeaves(branch.consequent), ...this.collectLeaves(branch.alternate)]
            : [branch];
    }

    private render(
        tree: Tree,
        slicer: SourceSlicer,
        valueOf: (leaf: Statement | null) => Expression | null,
        wrapTest = false
    ): string {
        const renderBranch = (branch: Branch, isConsequent: boolean): string => {
            if (branch?.type === 'Tree') {
                return parenthesize(this.render(branch, slicer, valueOf), isConsequent);
            }
            const value = valueOf(branch);
            return value ? parenthesize(slicer.take(value), BRANCH_NEEDS_PARENS.has(value.type)) : 'undefined';
        };

        const test = parenthesize(slicer.take(tree.test), wrapTest || TEST_NEEDS_PARENS.has(tree.test.type));
        return `${test} ? ${renderBranch(tree.consequent, true)} : ${renderBranch(tree.alternate, false)}`;
    }

    private describe(node: Statement): string {
        switch (node.type) {
            case 'ThrowStatement': return 'a throw';
            case 'VariableDeclaration': return 'a variable declaration';
            case 'BreakStatement':
            case 'ContinueStatement': return 'a break or continue';
            default: return 'a statement';
        }
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
