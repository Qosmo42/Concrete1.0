<template>
    <!-- A folded festival ticket, drawn as two offset screen-print plates. -->
    <svg
        class="festival-print"
        viewBox="0 0 640 440"
        fill="none"
        aria-hidden="true"
        focusable="false"
    >
        <defs>
            <pattern
                id="print-halftone"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
            >
                <circle
                    cx="2"
                    cy="2"
                    r="1.7"
                    fill="var(--color-brand-deep-purple)"
                />
            </pattern>
            <pattern
                id="print-bars"
                width="13"
                height="10"
                patternUnits="userSpaceOnUse"
            >
                <path
                    d="M1 0v10m4-10v10m7-10v10"
                    stroke="currentColor"
                    stroke-width="2"
                />
            </pattern>
        </defs>
        <ellipse
            cx="335"
            cy="222"
            rx="292"
            ry="102"
            transform="rotate(-23 335 222)"
            stroke="var(--color-brand-lavender)"
            opacity=".7"
        />
        <g transform="rotate(10 330 230)">
            <path
                fill="var(--color-brand-blue)"
                d="M96 120h430v74a18 18 0 0 0 0 36v72H96v-72a18 18 0 0 0 0-36z"
            />
            <path
                fill="url(#print-halftone)"
                d="M96 120h430v74a18 18 0 0 0 0 36v72H96v-72a18 18 0 0 0 0-36z"
            />
        </g>
        <g transform="rotate(-16 320 230)" stroke="currentColor">
            <path
                fill="var(--color-brand-gold)"
                stroke-width="4"
                d="M71 115h498v80a21 21 0 0 0 0 42v82H71v-82a21 21 0 0 0 0-42z"
            />
            <path d="M450 118v198" stroke-width="3" stroke-dasharray="6 8" />
            <path d="M99 138h326m-326 155h326" stroke-width="3" />
            <g fill="currentColor" stroke="none">
                <path
                    d="m172 150 12 31 31-12-16 29 30 15-34 3 6 36-27-23-22 29-1-36-35 3 25-24-25-19 34 3z"
                />
                <path
                    d="M242 155h86l-25 26h-86zm-1 40h116l-25 26H216zm0 40h155l-25 26H216z"
                />
                <rect
                    x="476"
                    y="149"
                    width="65"
                    height="97"
                    fill="url(#print-bars)"
                />
                <circle cx="486" cy="274" r="8" />
                <circle cx="512" cy="274" r="8" />
                <circle cx="538" cy="274" r="8" />
            </g>
        </g>
        <g class="festival-spark" fill="var(--color-brand-white)">
            <path d="m488 17 7 27 27 7-27 7-7 27-7-27-27-7 27-7z" />
            <path d="m118 343 6 19 19 6-19 6-6 19-6-19-20-6 20-6z" />
        </g>
    </svg>
</template>
