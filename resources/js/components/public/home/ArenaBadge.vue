<script setup lang="ts">
import type { ArenaKey } from '@/lib/collectiva2027';

defineProps<{ arena: ArenaKey }>();
</script>

<template>
    <!-- Flaghunt: terminal window with a pixel flag -->
    <svg
        v-if="arena === 'flaghunt'"
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
    >
        <rect x="6" y="6" width="108" height="108" fill="#121d21" />
        <rect
            x="6"
            y="6"
            width="108"
            height="108"
            stroke="#b5e8f2"
            stroke-width="3"
        />
        <rect x="6" y="6" width="108" height="16" fill="#b5e8f2" />
        <rect x="14" y="11" width="6" height="6" fill="#121d21" />
        <rect x="24" y="11" width="6" height="6" fill="#121d21" />
        <rect x="42" y="38" width="6" height="52" fill="#ffffff" />
        <path
            d="M48 38h30v6H48zM48 44h36v6H48zM48 50h30v6H48zM48 56h36v6H48z"
            fill="#fbb83b"
        />
        <path d="M54 44h6v6h-6zM66 50h6v6h-6z" fill="#121d21" />
        <text
            x="16"
            y="104"
            font-family="ui-monospace, Menlo, Consolas, monospace"
            font-size="10"
            font-weight="700"
            fill="#b5e8f2"
        >
            &gt;_ flag{PLAI}
        </text>
    </svg>

    <!-- Clash: shield-hex with crossed blades and VS -->
    <svg
        v-else-if="arena === 'clash'"
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
    >
        <polygon
            points="60,5 109,32 109,88 60,115 11,88 11,32"
            fill="#8f1eae"
            stroke="#22353b"
            stroke-width="3"
        />
        <path
            d="M32 34L88 90M88 34L32 90"
            stroke="#ffffff"
            stroke-opacity=".38"
            stroke-width="7"
            stroke-linecap="round"
        />
        <text
            x="60"
            y="75"
            text-anchor="middle"
            font-family="var(--font-display)"
            font-size="44"
            fill="#fbb83b"
            stroke="#22353b"
            stroke-width="2"
            paint-order="stroke"
        >
            VS
        </text>
    </svg>

    <!-- Plaithon: idea bulb built from blocks -->
    <svg
        v-else-if="arena === 'plaithon'"
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
    >
        <circle
            cx="60"
            cy="60"
            r="54"
            fill="#b5e8f2"
            stroke="#22353b"
            stroke-width="3"
        />
        <circle
            cx="60"
            cy="50"
            r="22"
            fill="#fbb83b"
            stroke="#22353b"
            stroke-width="3"
        />
        <rect
            x="48"
            y="72"
            width="24"
            height="8"
            fill="#37265f"
            stroke="#22353b"
            stroke-width="2"
        />
        <rect x="52" y="80" width="16" height="6" fill="#37265f" />
        <path
            d="M60 16v-8M26 28l-6-6M94 28l6-6M18 52h-8M110 52h-8"
            stroke="#37265f"
            stroke-width="4"
            stroke-linecap="round"
        />
        <rect x="30" y="94" width="12" height="12" fill="#8f1eae" />
        <rect x="46" y="94" width="12" height="12" fill="#37265f" />
        <rect x="62" y="94" width="12" height="12" fill="#37265f" />
        <rect x="78" y="94" width="12" height="12" fill="#fbb83b" />
    </svg>

    <!-- Sonic: arched stage with equalizer -->
    <svg v-else viewBox="0 0 120 120" fill="none" aria-hidden="true">
        <path
            d="M8 114V60a52 52 0 0 1 104 0v54z"
            fill="#fbb83b"
            stroke="#22353b"
            stroke-width="3"
        />
        <g fill="#37265f">
            <rect x="22" y="64" width="9" height="40" />
            <rect x="35" y="44" width="9" height="60" />
            <rect x="48" y="56" width="9" height="48" />
            <rect x="61" y="30" width="9" height="74" />
            <rect x="74" y="50" width="9" height="54" />
            <rect x="87" y="68" width="9" height="36" />
        </g>
        <rect x="14" y="104" width="92" height="4" fill="#22353b" />
    </svg>
</template>
