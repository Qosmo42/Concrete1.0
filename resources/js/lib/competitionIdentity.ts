type Identity = {
    artwork: string;
    category: string;
    discipline: string;
    invitation: string;
    aliases: string[];
};

const identities: Identity[] = [
    {
        artwork: 'ctf',
        category: 'Keamanan siber',
        discipline: 'Capture The Flag',
        invitation: 'Pecahkan tantangan keamanan siber.',
        aliases: [
            'ctf',
            'plai-flaghunt',
            'capture-the-flag',
            'capture-the-flag-ctf',
        ],
    },
    {
        artwork: 'hackathon',
        category: 'Inovasi teknologi',
        discipline: 'Hackathon',
        invitation: 'Wujudkan ide menjadi inovasi.',
        aliases: ['hackathon', 'plaithon'],
    },
    {
        artwork: 'band',
        category: 'Musik',
        discipline: 'Band Competition',
        invitation: 'Ekspresikan kreativitas lewat musik.',
        aliases: ['band', 'band-competition', 'plai-sonic', 'plaisonic'],
    },
    {
        artwork: 'mlbb',
        category: 'Esports',
        discipline: 'Mobile Legends: Bang Bang',
        invitation: 'Tunjukkan strategi dan kerja sama tim.',
        aliases: ['mlbb', 'plai-clash', 'mobile-legends-bang-bang'],
    },
];

export function competitionIdentity(competition: {
    slug: string;
    name: string;
}) {
    const name = competition.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    return identities.find(
        (item) =>
            item.aliases.includes(competition.slug) ||
            item.aliases.includes(name),
    );
}
