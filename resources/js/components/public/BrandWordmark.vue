<template>
    <span
        class="brand-wordmark inline-flex items-center gap-3"
        aria-label="PLAI COLLECTIVA"
    >
        <span class="brand-wordmark__logo-window" aria-hidden="true">
            <picture>
                <source srcset="/images/plai-logo-160.webp" type="image/webp" />
                <img
                    src="/images/plai-logo.png"
                    alt=""
                    width="68"
                    height="68"
                    decoding="async"
                    fetchpriority="high"
                    class="brand-wordmark__logo"
                />
            </picture>
        </span>
        <span class="flex flex-col leading-none">
            <span
                class="brand-wordmark__primary font-display text-[0.78rem] tracking-wide"
                >PLAI</span
            >
            <span
                class="brand-wordmark__secondary mt-1 text-[0.64rem] font-extrabold tracking-[0.18em]"
                >COLLECTIVA</span
            >
        </span>
    </span>
</template>
