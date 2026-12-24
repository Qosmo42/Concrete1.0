import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { onBeforeUnmount, onMounted } from 'vue';
import type { Ref } from 'vue';

gsap.registerPlugin(ScrollTrigger);

type NavigatorWithDeviceHints = Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
};

function isLowTierEnvironment(): boolean {
    const nav = navigator as NavigatorWithDeviceHints;
    return (
        (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2) ||
        (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) ||
        Boolean(nav.connection?.saveData) ||
        ['slow-2g', '2g'].includes(nav.connection?.effectiveType ?? '')
    );
}

export function useHomeMotion(rootRef: Ref<HTMLElement | null>) {
    let media: gsap.MatchMedia | undefined;

    onMounted(() => {
        const root = rootRef.value;
        if (!root || isLowTierEnvironment()) return;
        media = gsap.matchMedia(root);
        media.add('(prefers-reduced-motion: no-preference)', () => {
            const style = getComputedStyle(root);
            const seconds = (token: string, fallback: number) => {
                const value = style.getPropertyValue(token).trim();
                return value.endsWith('ms')
                    ? parseFloat(value) / 1000
                    : value.endsWith('s')
                      ? parseFloat(value)
                      : fallback;
            };
            const duration = seconds('--motion-editorial', 0.62);
            const timeline = gsap.timeline({
                defaults: { ease: 'power3.out' },
            });
            timeline.from(root.querySelectorAll('.festival-headline-line'), {
                yPercent: 14,
                opacity: 0.8,
                duration,
                stagger: seconds('--motion-stagger', 0.06),
                clearProps: 'transform,opacity',
            });
            const cover = root.querySelector('.cover-art');
            if (cover)
                timeline.from(
                    cover,
                    {
                        rotation: -2,
                        y: 8,
                        duration,
                        clearProps: 'transform',
                    },
                    0,
                );
            root.querySelectorAll<HTMLElement>('.hf-arena__art').forEach(
                (art) => {
                    gsap.from(art, {
                        y: 12,
                        rotation: -4,
                        duration,
                        ease: 'power3.out',
                        clearProps: 'transform',
                        scrollTrigger: {
                            trigger: art,
                            start: 'top 94%',
                            once: true,
                        },
                    });
                },
            );
        });
    });
    onBeforeUnmount(() => media?.revert());
}
