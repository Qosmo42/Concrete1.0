export type InfoPageSlug =
  | 'about'
  | 'how-it-works'
  | 'safety'
  | 'blog'
  | 'faq'
  | 'terms'
  | 'privacy'
  | 'contact';

export interface BlogArticle {
  id: string;
  slug: string;
  category: 'Product Updates' | 'Safety' | 'Guides';
  title: string;
  excerpt: string;
  date: string;
  readTime: string;
  badge?: string;
  coverType: 'sunset' | 'night' | 'hero';
  body: string[];
}

export const BLOG_ARTICLES: BlogArticle[] = [
  {
    id: 'art-1',
    slug: 'v1-hd-opus-voice-and-ephemeral-chat',
    category: 'Product Updates',
    title: 'Introducing Talk2Stranger v1.0: Studio-Clear P2P Voice & Ephemeral Chat',
    excerpt:
      'Connect worldwide in under 1.5 seconds with adaptive 32kbps Opus voice, smart interest matching, and zero-log privacy.',
    date: 'Dec 20, 2026',
    readTime: '3 min read',
    badge: 'Latest Release',
    coverType: 'hero',
    body: [
      'Talk2Stranger was built with one goal: making spontaneous global conversations feel as natural, calm, and clean as calling a close friend.',
      'Unlike legacy random chat sites cluttered with pop-ups, broken layouts, and spam bots, our engine pairs a modern phone-app interface with WebRTC DTLS-SRTP encrypted voice calls and sub-50ms text messaging.',
      'In this release, you can switch seamlessly between Voice Call and Text Chat without dropping your call ("On call" mode), filter by global interest tags, and enjoy both Warm Sunset Light Mode and Night Lake Dark Mode on mobile and desktop.',
    ],
  },
  {
    id: 'art-2',
    slug: 'privacy-first-turn-relay-and-shadow-queue',
    category: 'Safety',
    title: 'How Our Hide-IP Relay & Shadow Trust System Keep Every Call Safe',
    excerpt:
      'A behind-the-scenes look at how we protect user IP addresses, filter toxic behavior automatically, and keep conversations respectful.',
    date: 'Dec 14, 2026',
    readTime: '4 min read',
    badge: 'Security',
    coverType: 'night',
    body: [
      'True safety on a random talk platform requires architecture-level defense, not just a report button.',
      'When Hide-IP Relay Mode is enabled in Settings, your voice audio routes through encrypted ephemeral TURN relays so your direct IP address is never exposed to peers. All audio streams use mandatory DTLS-SRTP encryption.',
      'Behind the scenes, our Trust Score engine rewards positive conversations and isolates repeated offenders into a separate low-trust queue before they ever reach respectful users.',
    ],
  },
  {
    id: 'art-3',
    slug: '7-icebreakers-for-global-conversations',
    category: 'Guides',
    title: '7 Effortless Icebreakers That Spark Great Global Conversations',
    excerpt:
      'Not sure what to say after "Hey"? Try these proven conversation starters loved by travelers, musicians, and night owls.',
    date: 'Dec 08, 2026',
    readTime: '2 min read',
    coverType: 'sunset',
    body: [
      'The hardest part of meeting someone new from across the world is always the first ten seconds.',
      'Instead of starting with generic small talk, ask something vivid and light: "What does the weather look like outside your window right now?" or "What song has been on repeat for you this week?"',
      'Inside Talk2Stranger text chat, you can also tap one-click Icebreaker chips right above the message bar whenever you want an instant spark.',
    ],
  },
];

export const FAQ_ITEMS = [
  {
    q: 'Is Talk2Stranger free to use?',
    a: 'Yes! Random voice calls, real-time text chat, interest matching, and dark/light themes are completely free to use on both mobile and desktop browsers.',
  },
  {
    q: 'Do I need to create an account or share my phone number?',
    a: 'No. You can start talking anonymously in one click. Optional sign-in is only needed if you want to keep a persistent Friends list and Trust Score across devices.',
  },
  {
    q: 'Are my chats or voice calls recorded or saved?',
    a: 'No. Voice calls are end-to-end encrypted via WebRTC DTLS-SRTP and never recorded. Text messages live in ephemeral session memory and disappear automatically when the chat ends.',
  },
  {
    q: 'Can the other person see my IP address?',
    a: 'With Privacy Relay ("Hide IP Relay") enabled in Settings, your audio routes exclusively through encrypted TURN relays so peers never see your real IP address.',
  },
  {
    q: 'What happens when I tap Next or Report during a call?',
    a: 'Tapping Next disconnects your current session and immediately searches for a fresh stranger. Tapping Report disconnects, permanently blocks that user from rematching with you, and flags them for automated Trust & Safety action.',
  },
  {
    q: 'Can I install Talk2Stranger on my phone like WhatsApp?',
    a: 'Yes! Talk2Stranger is built as a fast Progressive Web App (PWA). Tap "Install App" on the landing page to add it straight to your iOS, Android, or Desktop home screen.',
  },
];
