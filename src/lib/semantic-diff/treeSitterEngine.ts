import crypto from 'node:crypto';
import path from 'node:path';
import type {
    ClassifiedMutation,
    CstSymbolProfile,
    EvolutionGraphEdge,
    EvolutionGraphNode,
    RegressionSeverity,
    SemanticChangeKind,
    SemanticDiffFileInput,
    SemanticDiffReport,
    SupportedLanguage,
} from '@/types/semanticDiff';

/**
 * Minimal structural Tree-Sitter CST node contract compatible with `web-tree-sitter`
 * and our deterministic fallback CST builder.
 */
interface CstSyntaxNode {
    type: string;
    text: string;
    startPosition: { row: number; column: number };
    endPosition: { row: number; column: number };
    namedChildren: CstSyntaxNode[];
}

interface TreeSitterParserLike {
    parse(source: string): { rootNode: CstSyntaxNode };
}

const WASM_GRAMMAR_MAP: Record<SupportedLanguage, string> = {
    typescript: 'tree-sitter-typescript.wasm',
    tsx: 'tree-sitter-tsx.wasm',
    javascript: 'tree-sitter-javascript.wasm',
    python: 'tree-sitter-python.wasm',
    go: 'tree-sitter-go.wasm',
};

const parserCache = new Map<SupportedLanguage, TreeSitterParserLike | null>();

export function detectLanguage(filePath: string): SupportedLanguage {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.tsx') return 'tsx';
    if (ext === '.ts') return 'typescript';
    if (ext === '.py') return 'python';
    if (ext === '.go') return 'go';
    return 'javascript';
}

/**
 * Dynamically initializes `web-tree-sitter` when WASM grammars are available in
 * `public/wasm/`, falling back cleanly to a deterministic multi-language CST parser.
 */
async function getTreeSitterParser(lang: SupportedLanguage): Promise<TreeSitterParserLike | null> {
    if (parserCache.has(lang)) {
        return parserCache.get(lang) ?? null;
    }

    try {
        // Dynamic runtime import prevents build-time crashes when web-tree-sitter is optional
        interface WebTreeSitterModule {
          init: () => Promise<void>;
          Language: { load: (wasmPath: string) => Promise<unknown> };
          new (): { setLanguage: (language: unknown) => void };
        }
        interface WebTreeSitterImport {
          default?: WebTreeSitterModule;
        }
        const mod = await (Function('return import("web-tree-sitter")')() as Promise<
          WebTreeSitterModule & WebTreeSitterImport
        >);
        const Parser = mod.default ?? mod;
        await Parser.init();

        const wasmPath = path.join(process.cwd(), 'public', 'wasm', WASM_GRAMMAR_MAP[lang]);
        const language = await Parser.Language.load(wasmPath);
        const parser = new Parser();
        parser.setLanguage(language);

        parserCache.set(lang, parser as unknown as TreeSitterParserLike);
        return parser as unknown as TreeSitterParserLike;
    } catch {
        parserCache.set(lang, null);
        return null;
    }
}

function sha256Short(input: string): string {
    return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

/**
 * Alpha-renames local identifiers ($v0, $v1, ...) while preserving keywords, types,
 * operators, and literals so pure variable renaming produces an identical normalized CST hash.
 */
const RESERVED_TOKENS = new Set([
    'export', 'default', 'async', 'await', 'function', 'const', 'let', 'var', 'return',
    'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'try',
    'catch', 'finally', 'throw', 'new', 'class', 'interface', 'type', 'enum', 'extends',
    'implements', 'public', 'private', 'protected', 'readonly', 'def', 'elif', 'except',
    'with', 'yield', 'lambda', 'pass', 'raise', 'import', 'from', 'as', 'func', 'struct',
    'defer', 'go', 'select', 'range', 'and', 'or', 'not', 'is', 'in',
    'string', 'number', 'boolean', 'void', 'any',
    'unknown', 'never', 'null', 'undefined', 'true', 'false', 'None', 'True', 'False',
    'nil', 'int', 'int64', 'float64', 'bool', 'error', 'Promise', 'Array', 'Record', 'Map', 'Set',
]);

function normalizeAlphaIdentifiers(codeBody: string): string {
    const strippedComments = codeBody
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/#.*$/gm, '');

    const localMap = new Map<string, string>();
    let counter = 0;

    return strippedComments
        .replace(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g, (token) => {
            if (RESERVED_TOKENS.has(token)) return token;
            if (!localMap.has(token)) {
                localMap.set(token, `$v${counter++}`);
            }
            return localMap.get(token)!;
        })
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Compute maximum loop nesting depth (O(N), O(N^2), O(N^3) structural proxy)
 * and control-flow branch metrics across any language body.
 */
function measureStructuralMetrics(
    body: string,
    lang?: SupportedLanguage
): {
    branchCount: number;
    maxLoopDepth: number;
    returnCount: number;
    nullCheckCount: number;
    asyncBoundary: boolean;
} {
    const sanitized = body
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/#.*$/gm, '')
        .replace(/`(?:\\[\s\S]|[^\\`])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');

    const branchMatches = sanitized.match(
        /\b(if|else\s+if|elif|case|catch|except)\b|&&|\|\||\?\?|\?(?![.:])/g
    );
    const pythonBooleanBranches =
        lang === 'python' ? sanitized.match(/\b(and|or)\b/g) : null;
    const totalBranches =
        (branchMatches ? branchMatches.length : 0) +
        (pythonBooleanBranches ? pythonBooleanBranches.length : 0);
    const returnMatches = sanitized.match(/\breturn\b/g);
    const nullMatches = sanitized.match(/!==?\s*(?:null|undefined|None|nil)|\?\./g);
    const asyncBoundary = /\b(async|await|Promise|go\s+)\b/.test(sanitized);

    // Estimate loop nesting depth using brace/indentation tracking around loop headers
    let maxLoopDepth = 0;
    let currentBraceDepth = 0;
    const loopBraceStack: number[] = [];

    const lines = sanitized.split(/\r?\n/);
    for (const line of lines) {
        const trimmed = line.trim();
        if (/^\b(for|while)\b/.test(trimmed)) {
            loopBraceStack.push(currentBraceDepth);
            maxLoopDepth = Math.max(maxLoopDepth, loopBraceStack.length);
        }
        const opens = (trimmed.match(/\{/g) || []).length;
        const closes = (trimmed.match(/\}/g) || []).length;
        currentBraceDepth += opens - closes;

        while (loopBraceStack.length > 0 && currentBraceDepth <= loopBraceStack[loopBraceStack.length - 1]) {
            loopBraceStack.pop();
        }
    }

    // Fallback for indentation-scoped languages (Python)
    if (maxLoopDepth === 0) {
        const loopIndents: number[] = [];
        for (const rawLine of lines) {
            if (!rawLine.trim()) continue;
            const indent = rawLine.search(/\S/);
            while (loopIndents.length > 0 && indent <= loopIndents[loopIndents.length - 1]) {
                loopIndents.pop();
            }
            if (/^\s*(for|while)\b/.test(rawLine)) {
                loopIndents.push(indent);
                maxLoopDepth = Math.max(maxLoopDepth, loopIndents.length);
            }
        }
    }

    return {
        branchCount: totalBranches,
        maxLoopDepth,
        returnCount: returnMatches ? returnMatches.length : 0,
        nullCheckCount: nullMatches ? nullMatches.length : 0,
        asyncBoundary,
    };
}

/**
 * Walk a Tree-Sitter CST root node to extract function/method/class/interface definitions.
 */
function extractProfilesFromTreeSitter(
    rootNode: CstSyntaxNode,
    lang?: SupportedLanguage
): CstSymbolProfile[] {
    const profiles: CstSymbolProfile[] = [];
    const TARGET_NODE_TYPES = new Set([
        'function_declaration',
        'method_definition',
        'arrow_function',
        'function_definition', // Python
        'method_declaration',  // Go
        'interface_declaration',
        'type_alias_declaration',
        'class_declaration',
    ]);

    function visit(node: CstSyntaxNode, isExported = false) {
        const nextExported = isExported || node.type === 'export_statement';

        if (TARGET_NODE_TYPES.has(node.type)) {
            const nameNode = node.namedChildren.find(
                (c) => c.type === 'identifier' || c.type === 'property_identifier' || c.type === 'type_identifier'
            );
            const name = nameNode?.text || `anonymous_${node.startPosition.row + 1}`;
            const headerLine = node.text.split(/\r?\n/)[0].trim();
            const normalizedSig = headerLine.replace(/\s+/g, ' ').replace(/\{$/, '').trim();
            const metrics = measureStructuralMetrics(node.text, lang);

            profiles.push({
                name,
                rawSignature: normalizedSig,
                normalizedSignature: normalizedSig.replace(/\/\*.*?\*\//g, '').trim(),
                cstHash: sha256Short(node.text.replace(/\s+/g, ' ').trim()),
                normalizedCstHash: sha256Short(normalizeAlphaIdentifiers(node.text)),
                branchCount: metrics.branchCount,
                maxLoopDepth: metrics.maxLoopDepth,
                returnCount: metrics.returnCount,
                nullCheckCount: metrics.nullCheckCount,
                asyncBoundary: metrics.asyncBoundary,
                exported: nextExported,
                startLine: node.startPosition.row + 1,
                endLine: node.endPosition.row + 1,
            });
        }

        for (const child of node.namedChildren) {
            visit(child, nextExported);
        }
    }

    visit(rootNode);
    return profiles;
}

/**
 * Multi-language structural CST symbol extractor used when WASM grammars are
 * not mounted in the runtime environment.
 */
function extractProfilesFallback(code: string, lang: SupportedLanguage): CstSymbolProfile[] {
    const lines = code.split(/\r?\n/);
    const profiles: CstSymbolProfile[] = [];

    const patterns: Record<SupportedLanguage, RegExp> = {
        typescript:
            /^(export\s+)?(async\s+)?(?:function|interface|type|class)\s+([A-Za-z0-9_$]+)|^(export\s+)?const\s+([A-Za-z0-9_$]+)\s*=\s*(async\s*)?\(/,
        tsx:
            /^(export\s+)?(async\s+)?(?:function|interface|type|class)\s+([A-Za-z0-9_$]+)|^(export\s+)?const\s+([A-Za-z0-9_$]+)\s*=\s*(async\s*)?\(/,
        javascript:
            /^(export\s+)?(async\s+)?(?:function|class)\s+([A-Za-z0-9_$]+)|^(export\s+)?const\s+([A-Za-z0-9_$]+)\s*=\s*(async\s*)?\(/,
        python: /^(?:async\s+)?(?:def|class)\s+([A-Za-z0-9_]+)\s*\(?/,
        go: /^func\s+(?:\([^)]+\)\s+)?([A-Za-z0-9_]+)\s*\(/,
    };

    const declRegex = patterns[lang];

    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        const match = trimmed.match(declRegex);
        if (!match) continue;

        const name =
            lang === 'python' || lang === 'go'
                ? match[1]
                : match[3] || match[5] || `symbol_${i + 1}`;
        const exported =
            lang === 'go'
                ? /^[A-Z]/.test(name)
                : lang === 'python'
                    ? !name.startsWith('_')
                    : Boolean(match[1] || match[4]);

        // Capture full symbol block via brace or indent scope
        let endLine = i;
        if (lang === 'python') {
            const baseIndent = lines[i].search(/\S/);
            for (let j = i + 1; j < lines.length; j++) {
                if (!lines[j].trim()) continue;
                if (lines[j].search(/\S/) <= baseIndent) break;
                endLine = j;
            }
        } else {
            let depth = 0;
            let opened = false;
            for (let j = i; j < lines.length; j++) {
                const opens = (lines[j].match(/\{/g) || []).length;
                const closes = (lines[j].match(/\}/g) || []).length;
                if (opens > 0) opened = true;
                depth += opens - closes;
                endLine = j;
                if (opened && depth <= 0) break;
                if (!opened && j > i && trimmed.startsWith('type ')) break;
            }
        }

        const blockText = lines.slice(i, endLine + 1).join('\n');
        const rawSignature = trimmed.replace(/\{$/, '').replace(/:$/, '').trim();
        const metrics = measureStructuralMetrics(blockText, lang);

        profiles.push({
            name,
            rawSignature,
            normalizedSignature: rawSignature.replace(/\s+/g, ' '),
            cstHash: sha256Short(blockText.replace(/\s+/g, ' ').trim()),
            normalizedCstHash: sha256Short(normalizeAlphaIdentifiers(blockText)),
            branchCount: metrics.branchCount,
            maxLoopDepth: metrics.maxLoopDepth,
            returnCount: metrics.returnCount,
            nullCheckCount: metrics.nullCheckCount,
            asyncBoundary: metrics.asyncBoundary,
            exported,
            startLine: i + 1,
            endLine: endLine + 1,
        });
    }

    return profiles;
}

async function parseSymbols(code: string, lang: SupportedLanguage): Promise<CstSymbolProfile[]> {
    const tsParser = await getTreeSitterParser(lang);
    if (tsParser) {
        const tree = tsParser.parse(code);
        const extracted = extractProfilesFromTreeSitter(tree.rootNode, lang);
        if (extracted.length > 0) return extracted;
    }
    return extractProfilesFallback(code, lang);
}

/**
 * Diff before/after CST symbol profiles to separate cosmetic transformations
 * from true semantic mutations and predict runtime regression risks.
 */
export async function analyzeFileSemanticDiff(
    input: SemanticDiffFileInput
): Promise<ClassifiedMutation[]> {
    const lang = input.language || detectLanguage(input.filePath);
    const [beforeProfiles, afterProfiles] = await Promise.all([
        parseSymbols(input.beforeCode, lang),
        parseSymbols(input.afterCode, lang),
    ]);

    const beforeMap = new Map(beforeProfiles.map((p) => [p.name, p]));
    const afterMap = new Map(afterProfiles.map((p) => [p.name, p]));
    const mutations: ClassifiedMutation[] = [];

    for (const [name, after] of afterMap.entries()) {
        const before = beforeMap.get(name);

        if (!before) {
            mutations.push({
                id: `${input.filePath}::${name}`,
                filePath: input.filePath,
                symbolName: name,
                category: 'semantic',
                kind: 'symbol_added',
                severity: 'none',
                explanation: `Added new ${after.exported ? 'exported ' : ''}symbol \`${name}\` (loop depth ${after.maxLoopDepth}, ${after.branchCount} branches).`,
                afterSignature: after.rawSignature,
                complexityDelta: {
                    beforeDepth: 0,
                    afterDepth: after.maxLoopDepth,
                    beforeBranches: 0,
                    afterBranches: after.branchCount,
                },
                regressionWarnings: [],
            });
            continue;
        }

        // 1. Check for exact CST token identity (formatting/whitespace only)
        if (before.cstHash === after.cstHash) {
            mutations.push({
                id: `${input.filePath}::${name}`,
                filePath: input.filePath,
                symbolName: name,
                category: 'cosmetic',
                kind: 'formatting_only',
                severity: 'none',
                explanation: `Whitespace or formatting adjustments in \`${name}\`; CST structure unchanged.`,
                beforeSignature: before.rawSignature,
                afterSignature: after.rawSignature,
                complexityDelta: {
                    beforeDepth: before.maxLoopDepth,
                    afterDepth: after.maxLoopDepth,
                    beforeBranches: before.branchCount,
                    afterBranches: after.branchCount,
                },
                regressionWarnings: [],
            });
            continue;
        }

        // 2. Check alpha-renamed CST identity (comments or local identifier renaming only)
        if (
            before.normalizedSignature === after.normalizedSignature &&
            before.normalizedCstHash === after.normalizedCstHash
        ) {
            const hasCommentDiff =
                /\/\/|\/\*|#/.test(input.beforeCode) !== /\/\/|\/\*|#/.test(input.afterCode);
            const kind: SemanticChangeKind = hasCommentDiff ? 'comment_update' : 'identifier_rename';

            mutations.push({
                id: `${input.filePath}::${name}`,
                filePath: input.filePath,
                symbolName: name,
                category: 'cosmetic',
                kind,
                severity: 'none',
                explanation:
                    kind === 'comment_update'
                        ? `Updated inline documentation/comments in \`${name}\` with zero runtime behavior change.`
                        : `Alpha-renamed local identifiers in \`${name}\`; normalized CST remains invariant.`,
                beforeSignature: before.rawSignature,
                afterSignature: after.rawSignature,
                complexityDelta: {
                    beforeDepth: before.maxLoopDepth,
                    afterDepth: after.maxLoopDepth,
                    beforeBranches: before.branchCount,
                    afterBranches: after.branchCount,
                },
                regressionWarnings: [],
            });
            continue;
        }

        // 3. Semantic Mutation Classification
        const warnings: string[] = [];
        let severity: RegressionSeverity = 'low';
        let kind: SemanticChangeKind = 'control_flow_alteration';
        const explanations: string[] = [];

        const signatureChanged = before.normalizedSignature !== after.normalizedSignature;
        const loopDepthIncreased = after.maxLoopDepth > before.maxLoopDepth;
        const branchDelta = after.branchCount - before.branchCount;

        if (signatureChanged) {
            kind = 'api_contract_change';
            explanations.push(
                `API contract modified from \`${before.rawSignature}\` to \`${after.rawSignature}\``
            );
            if (after.exported || before.exported) {
                severity = 'high';
                warnings.push('Breaking exported signature change may invalidate downstream callers.');
            } else {
                severity = 'medium';
            }
        }

        if (loopDepthIncreased) {
            if (!signatureChanged) kind = 'complexity_modification';
            explanations.push(
                `Algorithmic loop nesting increased from depth ${before.maxLoopDepth} (O(N^${before.maxLoopDepth})) to depth ${after.maxLoopDepth} (O(N^${after.maxLoopDepth}))`
            );
            if (after.maxLoopDepth >= 2) {
                severity = 'high';
                warnings.push(
                    `Quadratic/polynomial loop nesting (depth ${after.maxLoopDepth}) risks latency spikes on large inputs.`
                );
            } else if (severity === 'low') {
                severity = 'medium';
            }
        }

        if (branchDelta !== 0 || before.returnCount !== after.returnCount) {
            if (!signatureChanged && !loopDepthIncreased) kind = 'control_flow_alteration';
            explanations.push(
                `Control-flow topology shifted (${before.branchCount} → ${after.branchCount} branches, ${before.returnCount} → ${after.returnCount} return paths)`
            );
        }

        if (before.nullCheckCount > after.nullCheckCount) {
            severity = severity === 'low' ? 'medium' : severity;
            warnings.push(
                `Removed ${before.nullCheckCount - after.nullCheckCount} null/undefined guard(s); potential NullPointer/TypeError regression.`
            );
        }

        if (!before.asyncBoundary && after.asyncBoundary) {
            severity = 'high';
            warnings.push('Synchronous symbol converted to async boundary; un-awaited callers will receive Promises.');
        }

        if (explanations.length === 0) {
            explanations.push(`Internal expression/operator semantics altered inside \`${name}\`.`);
        }

        mutations.push({
            id: `${input.filePath}::${name}`,
            filePath: input.filePath,
            symbolName: name,
            category: 'semantic',
            kind,
            severity,
            explanation: `${explanations.join('; ')}.`,
            beforeSignature: before.rawSignature,
            afterSignature: after.rawSignature,
            complexityDelta: {
                beforeDepth: before.maxLoopDepth,
                afterDepth: after.maxLoopDepth,
                beforeBranches: before.branchCount,
                afterBranches: after.branchCount,
            },
            regressionWarnings: warnings,
        });
    }

    for (const [name, before] of beforeMap.entries()) {
        if (!afterMap.has(name)) {
            mutations.push({
                id: `${input.filePath}::${name}`,
                filePath: input.filePath,
                symbolName: name,
                category: 'semantic',
                kind: 'symbol_removed',
                severity: before.exported ? 'high' : 'medium',
                explanation: `Removed ${before.exported ? 'exported ' : ''}symbol \`${name}\`.`,
                beforeSignature: before.rawSignature,
                complexityDelta: {
                    beforeDepth: before.maxLoopDepth,
                    afterDepth: 0,
                    beforeBranches: before.branchCount,
                    afterBranches: 0,
                },
                regressionWarnings: before.exported
                    ? [`Deleted exported symbol \`${name}\` will break external imports.`]
                    : [],
            });
        }
    }

    return mutations;
}

/**
 * Synthesize natural language commit summaries and build an interactive
 * before -> after Code Evolution Graph highlighting regression paths.
 */
export async function generateSemanticDiffReport(
    files: SemanticDiffFileInput[]
): Promise<SemanticDiffReport> {
    const allMutations = (
        await Promise.all(files.map((file) => analyzeFileSemanticDiff(file)))
    ).flat();

    const semanticMutations = allMutations.filter((m) => m.category === 'semantic');
    const cosmeticMutations = allMutations.filter((m) => m.category === 'cosmetic');
    const highRiskMutations = semanticMutations.filter((m) => m.severity === 'high');

    // Synthesize natural language commit title & structured breakdown
    let commitTitle = 'chore: apply cosmetic formatting and identifier cleanup';
    if (semanticMutations.length > 0) {
        const primary = highRiskMutations[0] || semanticMutations[0];
        const scope = path.basename(primary.filePath, path.extname(primary.filePath));
        const prefix =
            primary.kind === 'api_contract_change'
                ? 'refactor!'
                : primary.kind === 'complexity_modification'
                    ? 'perf'
                    : 'feat';
        commitTitle = `${prefix}(${scope}): update ${primary.symbolName} (${semanticMutations.length} semantic change${semanticMutations.length > 1 ? 's' : ''})`;
    }

    const commitBullets: string[] = [];
    for (const m of semanticMutations) {
        const riskTag = m.severity === 'high' ? '[HIGH RISK] ' : m.severity === 'medium' ? '[REVIEW] ' : '';
        commitBullets.push(`${riskTag}${m.explanation}`);
    }
    if (cosmeticMutations.length > 0) {
        commitBullets.push(
            `Filtered ${cosmeticMutations.length} cosmetic transformation(s) (formatting, comments, or local identifier renames) with zero behavioral impact.`
        );
    }

    // Construct Code Evolution Graph (Before Snapshot -> After Snapshot + Call/Contract Links)
    const nodes: EvolutionGraphNode[] = [];
    const edges: EvolutionGraphEdge[] = [];

    for (const m of allMutations) {
        const beforeNodeId = `before:${m.id}`;
        const afterNodeId = `after:${m.id}`;

        const state: EvolutionGraphNode['state'] =
            m.category === 'cosmetic'
                ? 'cosmetic'
                : m.severity === 'high' || m.severity === 'medium'
                    ? 'regression_risk'
                    : 'semantic_safe';

        if (m.kind !== 'symbol_added') {
            nodes.push({
                id: beforeNodeId,
                label: `${m.symbolName} (v1)`,
                filePath: m.filePath,
                state: 'unchanged',
                severity: 'none',
                loopDepthAfter: m.complexityDelta.beforeDepth,
                branchesAfter: m.complexityDelta.beforeBranches,
                summary: m.beforeSignature || m.symbolName,
            });
        }

        if (m.kind !== 'symbol_removed') {
            nodes.push({
                id: afterNodeId,
                label: `${m.symbolName} (v2)`,
                filePath: m.filePath,
                state,
                severity: m.severity,
                loopDepthAfter: m.complexityDelta.afterDepth,
                branchesAfter: m.complexityDelta.afterBranches,
                summary: m.explanation,
            });
        }

        if (m.kind !== 'symbol_added' && m.kind !== 'symbol_removed') {
            edges.push({
                id: `edge:${m.id}`,
                source: beforeNodeId,
                target: afterNodeId,
                relation: m.kind === 'api_contract_change' ? 'impacts_contract' : 'transforms_to',
                isRegressionPath: m.severity === 'high' || m.severity === 'medium',
            });
        }
    }

    return {
        generatedAt: new Date().toISOString(),
        commitTitle,
        commitBullets,
        stats: {
            filesAnalyzed: files.length,
            semanticCount: semanticMutations.length,
            cosmeticCount: cosmeticMutations.length,
            highRiskCount: highRiskMutations.length,
        },
        mutations: allMutations,
        evolutionGraph: { nodes, edges },
    };
}