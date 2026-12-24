import { competitionIdentity } from '@/lib/competitionIdentity';
import { show } from '@/routes/competitions';
import type { CategoryPreview, PublicCompetition } from '@/types/public';

const arenaKeys = {
    ctf: 'flaghunt',
    hackathon: 'plaithon',
    band: 'sonic',
    mlbb: 'clash',
} as const;

export type ArenaKey = (typeof arenaKeys)[keyof typeof arenaKeys];

export function resolveArenas(
    competitions: PublicCompetition[],
    previews: CategoryPreview[],
) {
    const entries = competitions.length ? competitions : previews;
    return entries.map((entry) => {
        const identity = competitionIdentity(entry);
        const artwork = identity?.artwork;
        return {
            key:
                artwork && Object.hasOwn(arenaKeys, artwork)
                    ? arenaKeys[artwork as keyof typeof arenaKeys]
                    : null,
            slug: entry.slug,
            name: entry.name,
            category:
                identity?.category ??
                ('eyebrow' in entry ? entry.eyebrow : 'Perlombaan'),
            description:
                ('shortDescription' in entry
                    ? entry.shortDescription
                    : entry.description) || identity?.invitation,
            detailHref: show.url(encodeURIComponent(entry.slug)),
        };
    });
}
