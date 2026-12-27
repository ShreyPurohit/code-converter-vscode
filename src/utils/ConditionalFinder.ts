import type { ParserPlugin } from '@babel/parser';
import type { Comment, ConditionalExpression, File, IfStatement, Node, Statement } from '@babel/types';
import { ConversionTarget, findStatementList } from '../converters/conversion';

/** Source offsets, end exclusive. */
interface Span { start: number; end: number }

interface ParsedSource {
    source: string;
    languageId: string;
    file: File | null;
    /** Places where the tree may not match the source. */
    damage: Span[];
}

export interface FoundConditional {
    target: ConversionTarget;
    /** The condition or keyword under the cursor. */
    trigger: Span;
}

const MAX_REPAIRS = 3;

const PLUGINS: Record<string, ParserPlugin[]> = {
    javascript: ['jsx', 'flow', 'decorators', 'decoratorAutoAccessors'],
    javascriptreact: ['jsx', 'flow', 'decorators', 'decoratorAutoAccessors'],
    // Only the legacy plugin accepts parameter decorators. JSX would break `<Type>value` assertions.
    typescript: ['typescript', 'decorators-legacy', 'decoratorAutoAccessors'],
    typescriptreact: ['typescript', 'jsx', 'decorators-legacy', 'decoratorAutoAccessors']
};

export const SUPPORTED_LANGUAGES = Object.keys(PLUGINS);

export class ConditionalFinder {
    private latest: ParsedSource | null = null;

    /**
     * Finds the innermost ternary or if-else whose condition, `?`, `:`, `if` or `else` is at the offset.
     * Branch contents do not count, so ordinary code inside a large if stays quiet.
     */
    async find(source: string, languageId: string, offset: number): Promise<FoundConditional | null> {
        const { file, damage } = await this.parse(source, languageId);
        if (!file) { return null; }

        const comments = file.comments ?? [];
        const match = search([file.program], offset, source, comments);
        if (!match || isNearDamage(match.ancestry, damage, source)) { return null; }
        return { target: { ancestry: match.ancestry, source, comments }, trigger: match.trigger };
    }

    private async parse(source: string, languageId: string): Promise<ParsedSource> {
        if (this.latest?.source !== source || this.latest.languageId !== languageId) {
            // Loaded on first use, so opening a file does not pay for the parser.
            const { parse } = await import('@babel/parser');
            this.latest = { source, languageId, ...parseTolerantly(parse, source, languageId) };
        }
        return this.latest;
    }
}

/** Blanks out lines that cannot be parsed, so one mistake does not disable the whole file. */
function parseTolerantly(
    parse: typeof import('@babel/parser').parse,
    source: string,
    languageId: string
): Pick<ParsedSource, 'file' | 'damage'> {
    const damage: Span[] = [];
    let text = source;

    for (let attempt = 0; attempt <= MAX_REPAIRS; attempt++) {
        try {
            const file = parse(text, {
                sourceType: 'module',
                allowReturnOutsideFunction: true,
                errorRecovery: true,
                plugins: PLUGINS[languageId]
            });
            const recovered = (file.errors ?? []) as unknown as { pos: number }[];
            damage.push(...recovered.map(({ pos }) => ({ start: pos, end: pos + 1 })));
            return { file, damage };
        } catch (error) {
            const position = (error as { pos?: unknown }).pos;
            if (typeof position !== 'number') { throw error; }

            const start = text.lastIndexOf('\n', position - 1) + 1;
            const nextBreak = text.indexOf('\n', position);
            const end = nextBreak === -1 ? text.length : nextBreak;
            const line = text.slice(start, end);
            if (!line.trim()) { break; }

            // Same length, so every other position stays correct.
            text = text.slice(0, start) + line.replace(/[^\r]/g, ' ') + text.slice(end);
            damage.push({ start, end });
        }
    }
    return { file: null, damage };
}

/** Whether a conversion could be affected by code that did not parse. */
function isNearDamage(ancestry: Node[], damage: Span[], source: string): boolean {
    if (damage.length === 0) { return false; }

    for (let index = 0; index < ancestry.length - 1; index++) {
        const statement = ancestry[index];
        const parent = ancestry[index + 1];
        const list = findStatementList(statement, parent);
        if (list) {
            const position = list.indexOf(statement as Statement);
            let start = statement.start!;
            let end = statement.end!;
            // Without a clear boundary, a broken line may have belonged to this statement.
            if (!/[;{}]\s*$/.test(source.slice(0, start))) {
                start = list[position - 1]?.start ?? parent.start!;
            }
            // Converting an if can also use the return statement after it.
            if (statement.type === 'IfStatement' || !/[;}]$/.test(source.slice(start, end))) {
                end = list[position + 1]?.end ?? parent.end!;
            }
            return damage.some(span => span.start < end && span.end > start);
        }
    }
    return true;
}

interface Match { ancestry: Node[]; trigger: Span }

/** Returns undefined when nothing matched, or null when an enclosing node must not match either. */
function search(ancestry: Node[], offset: number, source: string, comments: readonly Comment[]): Match | null | undefined {
    const [node] = ancestry;
    for (const child of childNodes(node)) {
        if (child.start! <= offset && offset <= child.end!) {
            const match = search([child, ...ancestry], offset, source, comments);
            if (match !== undefined) { return match; }
        }
    }

    if (node.type === 'ConditionalExpression' || node.type === 'IfStatement') {
        const trigger = findTrigger(node, offset, source, comments);
        if (trigger) { return { ancestry, trigger }; }
    }
    // A condition can contain a callback with its own body; code in there is not the condition.
    return node.type === 'BlockStatement' || node.type === 'ClassBody' ? null : undefined;
}

function* childNodes(node: Node): Generator<Node> {
    for (const [key, value] of Object.entries(node)) {
        if (key.endsWith('Comments')) { continue; }
        for (const child of Array.isArray(value) ? value : [value]) {
            if (typeof child?.type === 'string' && typeof child.start === 'number') { yield child; }
        }
    }
}

function findTrigger(
    node: ConditionalExpression | IfStatement,
    offset: number,
    source: string,
    comments: readonly Comment[]
): Span | null {
    const { test, consequent, alternate } = node;
    const tokenBetween = (token: string, start: number, end: number): Span | null => {
        let index = source.indexOf(token, start);
        while (comments.some(comment => comment.start! <= index && index < comment.end!)) {
            index = source.indexOf(token, index + 1);
        }
        return index !== -1 && index < end ? { start: index, end: index + token.length } : null;
    };

    const isIf = node.type === 'IfStatement';
    const words: (Span | null)[] = [{ start: test.start!, end: test.end! }];
    const symbols: (Span | null)[] = [];
    if (isIf) {
        words.push({ start: node.start!, end: node.start! + 'if'.length });
        if (alternate) { words.push(tokenBetween('else', consequent.end!, alternate.start!)); }
    } else {
        symbols.push(tokenBetween('?', test.end!, consequent.start!));
        symbols.push(tokenBetween(':', consequent.end!, alternate!.start!));
    }

    // Symbols go first: in `a?b:c` the `?` touches both of its neighbours. The position right after
    // a symbol counts only before a space; otherwise it belongs to the branch.
    const isOnSymbol = ({ start, end }: Span) => start <= offset && (offset < end || (offset === end && /\s/.test(source[end])));
    return symbols.find(span => span && isOnSymbol(span))
        ?? words.find(span => span && span.start <= offset && offset <= span.end)
        ?? null;
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
