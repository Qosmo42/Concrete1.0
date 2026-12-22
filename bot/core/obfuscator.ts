import { lex } from '../../src/lexer/Lexer.js';
import { parse } from '../../src/parser/Parser.js';
import { obfuscate } from '../../src/obfuscator/Obfuscator.js';
import { encodeStrings } from '../../src/obfuscator/StringEncoder.js';
import { scrambleControlFlow } from '../../src/obfuscator/ControlFlowScrambler.js';
import { printChunk } from '../../src/obfuscator/Printer.js';
import { compile } from '../../src/vm/Compiler.js';
import { generateVM } from '../../src/vm/vm-gen.js';
import type { VMGenLevel } from '../../src/vm/vm-gen.js';
import { regCompile } from '../../src/vm/RegCompiler.js';
import { generateRegVM } from '../../src/vm/reg-vm-gen.js';
import type { RegVMLevel } from '../../src/vm/reg-vm-gen.js';

export interface ProtectionOptions {
    vmArchitecture: 'none' | 'stack' | 'register';
    vmLevel: 'debug' | 'normal' | 'max';
    renameIdentifiers: boolean;
    encodeStrings: boolean;
    scrambleControlFlow: boolean;
    nestingLayers: number;
    polymorphic: boolean;
    watermark: boolean;
    antiTamper: boolean;
    antiDebug: boolean;
    opaquePredicates: boolean;
}

export class ObfuscatorError extends Error {
    constructor(
        message: string,
        public readonly kind: 'syntax' | 'generator' | 'unexpected' = 'unexpected'
    ) {
        super(message);
        this.name = 'ObfuscatorError';
    }
}

export function protectCode(source: string, options: ProtectionOptions): string {
    const { tokens, errors: lexErrors } = lex(source);
    if (lexErrors.length > 0) {
        throw new ObfuscatorError(
            `Syntax error: ${lexErrors[0]?.message ?? 'Unknown lexer error'}`,
            'syntax'
        );
    }

    let ast = parse(tokens);

    if (options.encodeStrings) {
        ast = encodeStrings(ast, { enabled: true });
    }

    if (options.scrambleControlFlow) {
        ast = scrambleControlFlow(ast, { enabled: true });
    }

    const obfuscated = obfuscate(ast, {
        renameLocals: options.renameIdentifiers,
        preserveGlobals: true,
    });

    if (options.vmArchitecture === 'none') {
        return printChunk(obfuscated);
    }

    const forceFeatures: any[] = [];
    if (options.antiTamper) forceFeatures.push('antiTamper');
    if (options.antiDebug) forceFeatures.push('antiDebug');
    if (options.opaquePredicates) forceFeatures.push('opaquePredicates');

    if (options.vmArchitecture === 'register') {
        const bytecode = regCompile(obfuscated);
        return generateRegVM(bytecode, {
            level: options.vmLevel as RegVMLevel,
            executorGlobals: true,
            polymorphicSeed: options.polymorphic ? Math.floor(Math.random() * 1000000) : undefined,
            _noWatermark: !options.watermark,
            forceFeatures: forceFeatures as any,
        });
    }

    const bytecode = compile(obfuscated);
    return generateVM(bytecode, {
        level: options.vmLevel as VMGenLevel,
        executorGlobals: true,
        nesting: options.nestingLayers,
        polymorphicSeed: options.polymorphic ? Math.floor(Math.random() * 1000000) : undefined,
        _noWatermark: !options.watermark,
        forceFeatures: forceFeatures as any,
    });
}
