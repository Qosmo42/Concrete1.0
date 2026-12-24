export type PublicMeta = {
    title: string;
    description: string;
    canonical: string;
    robots: string;
};

export type PublicEvent = {
    name: string;
    slug: string;
    year: number;
    organizer: string | null;
    description: string | null;
    venue: string | null;
    startsAt: string | null;
    endsAt: string | null;
};

export type PublicCompetitionContent = {
    sections: { id: string; title: string; items: string[] }[];
    judging: {
        id: string;
        title: string;
        finalized: boolean;
        criteria: { id: string; label: string; weight: number }[];
    }[];
};

export type PublicCompetition = {
    name: string;
    slug: string;
    shortDescription: string | null;
    status: 'published' | 'closed' | 'cancelled';
    registrationStatus: string;
    eligibleLevels: string[];
    registrationFeeIdr: number;
    registrationAvailable: boolean;
    registrationUnavailableReason: string | null;
    registrationStartUrl: string | null;
    registrationOpensAt: string | null;
    registrationClosesAt: string | null;
    startsAt: string | null;
    endsAt: string | null;
};

export type CategoryPreview = {
    slug: string;
    name: string;
    eyebrow: string;
    description: string;
    tone: 'purple' | 'gold' | 'lavender' | 'blue';
    symbol: string;
};

export type PublicTimelineItem = {
    title: string;
    syncKey: string | null;
    description: string | null;
    startsAt: string | null;
    endsAt: string | null;
    location: string | null;
    status: 'upcoming' | 'ongoing' | 'completed' | null;
    dateOnly: boolean;
    competition: { name: string; slug: string } | null;
};

export type PublicAnnouncement = {
    title: string;
    slug: string;
    excerpt: string;
    content?: string;
    publishedAt: string | null;
    competition: { name: string; slug: string } | null;
    summary?: string | null;
    category?: string;
    isImportant?: boolean;
    isPinned?: boolean;
};

export type PartnerTile = {
    name: string;
    logo: string;
    website: string | null;
    description: string | null;
};

export type PartnerGroup = {
    name: string;
    priority: number;
    partners: PartnerTile[];
};
export type GalleryPhoto = {
    src: string;
    alt: string;
    caption: string;
    width: number;
    height: number;
};

export type CompetitionNavigation = {
    preview: boolean;
    items: Pick<PublicCompetition, 'slug' | 'name' | 'shortDescription'>[];
};
