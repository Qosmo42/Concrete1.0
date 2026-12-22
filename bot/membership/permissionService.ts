import { MembershipTier, TierPermissions } from './types.js';
import { type ProtectionOptions } from '../core/obfuscator.js';

export const TIER_PERMISSIONS: Record<MembershipTier, TierPermissions> = {
    FREE: {
        ast: true,
        polymorphicSeed: true,
        watermark: true,
        nameObfuscation: true,
        controlFlow: false,
        stringEncryption: false,
        stackVm: false,
        registerVm: false,
        maxNesting: 0,
        antiTamper: false,
        antiDebug: false,
        opaquePredicates: false,
        vmLevels: [],
    },
    BASIC: {
        ast: true,
        polymorphicSeed: true,
        watermark: true,
        nameObfuscation: true,
        controlFlow: true,
        stringEncryption: true,
        stackVm: false,
        registerVm: false,
        maxNesting: 0,
        antiTamper: false,
        antiDebug: false,
        opaquePredicates: false,
        vmLevels: [],
    },
    PRO: {
        ast: true,
        polymorphicSeed: true,
        watermark: true,
        nameObfuscation: true,
        controlFlow: true,
        stringEncryption: true,
        stackVm: true,
        registerVm: false,
        maxNesting: 2,
        antiTamper: true,
        antiDebug: true,
        opaquePredicates: true,
        vmLevels: ['debug', 'normal', 'max'],
    },
    PREMIUM: {
        ast: true,
        polymorphicSeed: true,
        watermark: true,
        nameObfuscation: true,
        controlFlow: true,
        stringEncryption: true,
        stackVm: true,
        registerVm: true,
        maxNesting: 3,
        antiTamper: true,
        antiDebug: true,
        opaquePredicates: true,
        vmLevels: ['debug', 'normal', 'max'],
    },
    ADMIN: {
        ast: true,
        polymorphicSeed: true,
        watermark: true,
        nameObfuscation: true,
        controlFlow: true,
        stringEncryption: true,
        stackVm: true,
        registerVm: true,
        maxNesting: 3,
        antiTamper: true,
        antiDebug: true,
        opaquePredicates: true,
        vmLevels: ['debug', 'normal', 'max'],
    },
};

export const TIER_NAMES: Record<MembershipTier, string> = {
    FREE: 'FREE',
    BASIC: 'BASIC',
    PRO: 'PRO',
    PREMIUM: 'PREMIUM',
    ADMIN: 'ADMIN',
};

export function getTierPermissions(tier: MembershipTier): TierPermissions {
    return TIER_PERMISSIONS[tier] ?? TIER_PERMISSIONS.FREE;
}

export interface ValidationResult {
    valid: boolean;
    errorMessage?: string;
    requiredTier?: MembershipTier;
}

export function validateSettingsPermissions(options: ProtectionOptions, tier: MembershipTier): ValidationResult {
    const perm = getTierPermissions(tier);

    if (options.vmArchitecture === 'register') {
        if (!perm.registerVm) {
            return {
                valid: false,
                errorMessage: 'Register-Based VM is not available in your current plan. PREMIUM membership is required.',
                requiredTier: 'PREMIUM',
            };
        }
    } else if (options.vmArchitecture === 'stack') {
        if (!perm.stackVm) {
            return {
                valid: false,
                errorMessage: 'Stack-Based VM is not available in your current plan. At least PRO membership is required.',
                requiredTier: 'PRO',
            };
        }

        if (options.nestingLayers > perm.maxNesting) {
            const requiredTier = options.nestingLayers === 3 ? 'PREMIUM' : 'PRO';
            return {
                valid: false,
                errorMessage: `${options.nestingLayers}-Layer (Nesting) VM is not available in your current plan. ${requiredTier} membership is required.`,
                requiredTier,
            };
        }
    }

    if (options.encodeStrings && !perm.stringEncryption) {
        return {
            valid: false,
            errorMessage: 'String Encryption is not available in your current plan. At least BASIC membership is required.',
            requiredTier: 'BASIC',
        };
    }

    if (options.scrambleControlFlow && !perm.controlFlow) {
        return {
            valid: false,
            errorMessage: 'Control Flow Obfuscation is not available in your current plan. At least BASIC membership is required.',
            requiredTier: 'BASIC',
        };
    }

    if (options.antiTamper && !perm.antiTamper) {
        return {
            valid: false,
            errorMessage: 'Anti-Tamper is not available in your current plan. At least PRO membership is required.',
            requiredTier: 'PRO',
        };
    }

    if (options.antiDebug && !perm.antiDebug) {
        return {
            valid: false,
            errorMessage: 'Anti-Debug is not available in your current plan. At least PRO membership is required.',
            requiredTier: 'PRO',
        };
    }

    if (options.opaquePredicates && !perm.opaquePredicates) {
        return {
            valid: false,
            errorMessage: 'Opaque Predicates is not available in your current plan. At least PRO membership is required.',
            requiredTier: 'PRO',
        };
    }

    return { valid: true };
}

export function getFeatureList(tier: MembershipTier): { available: string[]; locked: string[] } {
    const perm = getTierPermissions(tier);
    const available: string[] = [
        'AST Obfuscation',
        'Polymorphic Seed',
        'Watermark',
        'Name Obfuscation (Renamer)',
    ];
    const locked: string[] = [];

    if (perm.stringEncryption) {
        available.push('String Encryption');
    } else {
        locked.push('String Encryption (BASIC Required)');
    }

    if (perm.controlFlow) {
        available.push('Control Flow Obfuscation');
    } else {
        locked.push('Control Flow Obfuscation (BASIC Required)');
    }

    if (perm.stackVm) {
        available.push('Stack VM');
        if (perm.maxNesting >= 2) available.push('2-Layer Nesting (Matryoshka)');
        if (perm.maxNesting >= 3) available.push('3-Layer Nesting (Extreme)');
        else locked.push('3-Layer Nesting (PREMIUM Required)');
    } else {
        locked.push('Stack VM (PRO Required)');
        locked.push('2-Layer Nesting (PRO Required)');
        locked.push('3-Layer Nesting (PREMIUM Required)');
    }

    if (perm.registerVm) {
        available.push('Register VM');
    } else {
        locked.push('Register VM (PREMIUM Required)');
    }

    if (perm.antiTamper) available.push('Anti-Tamper');
    else locked.push('Anti-Tamper (PRO Required)');

    if (perm.antiDebug) available.push('Anti-Debug');
    else locked.push('Anti-Debug (PRO Required)');

    if (perm.opaquePredicates) available.push('Opaque Predicates');
    else locked.push('Opaque Predicates (PRO Required)');

    return { available, locked };
}
