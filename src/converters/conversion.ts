import type { Comment, Node, Statement } from '@babel/types';

/** A node under the cursor, with everything a converter needs to know about its surroundings. */
export interface ConversionTarget {
    /** The node itself, followed by its parents from the inside out. */
    ancestry: Node[];
    source: string;
    comments: readonly Comment[];
}

export type Conversion =
    /** Behaves the same as source[start, end) when put in its place. */
    | { kind: 'replacement'; code: string; start: number; end: number; notes: string[] }
    /** Shows the logic, but cannot stand in for the original code. */
    | { kind: 'preview'; code: string; reason: string }
    | { kind: 'refused'; reason: string };

/**
 * Copies expressions out of the original source, so formatting, comments and string contents are
 * never rewritten. Babel leaves wrapping parentheses out of a node's range; callers add them back.
 */
export class SourceSlicer {
    private readonly taken: Node[] = [];

    constructor(private readonly target: ConversionTarget) { }

    take(node: Node): string {
        this.taken.push(node);
        return this.target.source.slice(node.start!, node.end!);
    }

    /** Explains any comment in the range that no slice carried over. */
    commentNotes(start: number, end: number): string[] {
        const isLost = this.target.comments.some(comment =>
            comment.start! >= start && comment.end! <= end &&
            !this.taken.some(node => comment.start! >= node.start! && comment.end! <= node.end!)
        );
        return isLost ? ['Some comments are not carried over.'] : [];
    }
}

export function parenthesize(code: string, needed: boolean): string {
    return needed ? `(${code})` : code;
}

/** Whether an expression would be read as a block or declaration at the start of a statement. */
export function startsLikeStatement(code: string): boolean {
    return /^(?:\{|@|(?:function|class)\b|async\s+function\b)/.test(code);
}

/** The statement list that directly holds a statement, or null when it is a lone branch or loop body. */
export function findStatementList(statement: Node, parent: Node | undefined): Statement[] | null {
    let list: Statement[] = [];
    if (parent?.type === 'SwitchCase') {
        list = parent.consequent;
    } else if (
        parent?.type === 'Program' || parent?.type === 'BlockStatement' ||
        parent?.type === 'StaticBlock' || parent?.type === 'TSModuleBlock'
    ) {
        list = parent.body;
    }
    return list.includes(statement as Statement) ? list : null;
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
