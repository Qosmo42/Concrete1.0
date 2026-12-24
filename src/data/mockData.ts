import type {
  ChatMessage,
  FriendRequestItem,
  HistoryItem,
  StrangerProfile,
} from '../types/app';
import { APP_IMAGES } from '../assets/images';

export const INTERNATIONAL_STRANGERS: StrangerProfile[] = [
  {
    id: 'stranger-1',
    name: 'Elena',
    anonymousLabel: 'Stranger',
    country: 'United Kingdom',
    flag: '🇬🇧',
    avatar: APP_IMAGES.avatar1,
    online: true,
    interests: ['Music', 'Travel', 'Late Night Talk'],
    trustScore: 98,
  },
  {
    id: 'stranger-2',
    name: 'Liam',
    anonymousLabel: 'Stranger',
    country: 'Canada',
    flag: '🇨🇦',
    avatar: APP_IMAGES.avatar2,
    online: true,
    interests: ['Tech', 'Coffee', 'Movies'],
    trustScore: 95,
  },
  {
    id: 'stranger-3',
    name: 'Hana',
    anonymousLabel: 'Stranger',
    country: 'Japan',
    flag: '🇯🇵',
    avatar: APP_IMAGES.avatar3,
    online: true,
    interests: ['Photography', 'Design', 'Music'],
    trustScore: 97,
  },
  {
    id: 'stranger-4',
    name: 'Lucas',
    anonymousLabel: 'Stranger',
    country: 'Sweden',
    flag: '🇸🇪',
    avatar: APP_IMAGES.avatar4,
    online: true,
    interests: ['Gaming', 'Travel', 'Startups'],
    trustScore: 94,
  },
];

export const INITIAL_FRIENDS: StrangerProfile[] = [
  {
    id: 'friend-1',
    name: 'Elena',
    anonymousLabel: 'Elena',
    country: 'United Kingdom',
    flag: '🇬🇧',
    avatar: APP_IMAGES.avatar1,
    online: true,
    interests: ['Music', 'Travel'],
    trustScore: 98,
  },
  {
    id: 'friend-2',
    name: 'Liam',
    anonymousLabel: 'Liam',
    country: 'Canada',
    flag: '🇨🇦',
    avatar: APP_IMAGES.avatar2,
    online: false,
    lastSeen: 'Last seen 1h ago',
    interests: ['Tech', 'Coffee'],
    trustScore: 95,
  },
  {
    id: 'friend-3',
    name: 'Lucas',
    anonymousLabel: 'Lucas',
    country: 'Sweden',
    flag: '🇸🇪',
    avatar: APP_IMAGES.avatar4,
    online: true,
    interests: ['Gaming', 'Startups'],
    trustScore: 94,
  },
  {
    id: 'friend-4',
    name: 'Hana',
    anonymousLabel: 'Hana',
    country: 'Japan',
    flag: '🇯🇵',
    avatar: APP_IMAGES.avatar3,
    online: false,
    lastSeen: 'Last seen 3h ago',
    interests: ['Design', 'Photography'],
    trustScore: 97,
  },
];

export const INITIAL_REQUESTS: FriendRequestItem[] = [
  {
    id: 'req-1',
    user: {
      id: 'req-u1',
      name: 'Clara',
      anonymousLabel: 'Clara',
      country: 'France',
      flag: '🇫🇷',
      avatar: APP_IMAGES.avatar1,
      online: true,
      interests: ['Books', 'Cinema'],
      trustScore: 96,
    },
    direction: 'received',
    timeAgo: '2m ago',
  },
  {
    id: 'req-2',
    user: {
      id: 'req-u2',
      name: 'Noah',
      anonymousLabel: 'Noah',
      country: 'Australia',
      flag: '🇦🇺',
      avatar: APP_IMAGES.avatar4,
      online: true,
      interests: ['Surfing', 'Music'],
      trustScore: 93,
    },
    direction: 'received',
    timeAgo: '10m ago',
  },
  {
    id: 'req-3',
    user: {
      id: 'req-u3',
      name: 'Sora',
      anonymousLabel: 'Sora',
      country: 'South Korea',
      flag: '🇰🇷',
      avatar: APP_IMAGES.avatar3,
      online: false,
      lastSeen: 'Last seen 40m ago',
      interests: ['Coffee', 'Art'],
      trustScore: 95,
    },
    direction: 'sent',
    timeAgo: '1h ago',
  },
];

export const INITIAL_HISTORY: HistoryItem[] = [
  {
    id: 'hist-1',
    user: INITIAL_FRIENDS[1],
    type: 'call',
    summary: 'Voice Call',
    duration: '12 min',
    dateLabel: 'Dec 20',
  },
  {
    id: 'hist-2',
    user: INITIAL_FRIENDS[0],
    type: 'chat',
    summary: 'Text Chat',
    duration: '8 min',
    dateLabel: 'Dec 18',
  },
  {
    id: 'hist-3',
    user: INITIAL_FRIENDS[2],
    type: 'call',
    summary: 'Voice Call',
    duration: '5 min',
    dateLabel: 'Dec 15',
  },
  {
    id: 'hist-4',
    user: INITIAL_FRIENDS[3],
    type: 'chat',
    summary: 'Text Chat',
    duration: '7 min',
    dateLabel: 'Dec 12',
  },
];

export const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'm-1',
    sender: 'stranger',
    text: 'Hey! 👋 Nice to meet you here!',
    time: '4:30 PM',
  },
  {
    id: 'm-2',
    sender: 'me',
    text: 'Hi! How are you doing today?',
    time: '4:31 PM',
    status: 'read',
  },
  {
    id: 'm-3',
    sender: 'stranger',
    text: "I'm doing great! Just watching the sunset by the lake. Where are you joining from?",
    time: '4:31 PM',
  },
  {
    id: 'm-4',
    sender: 'me',
    text: 'Awesome! Want to hop on a quick voice call too? 😊',
    time: '4:32 PM',
    status: 'read',
  },
];

export const INTEREST_OPTIONS = [
  'Music',
  'Travel',
  'Late Night Talk',
  'Tech & Coding',
  'Movies',
  'Photography',
  'Coffee',
  'Gaming',
  'English Practice',
  'Startups',
];

export const LANGUAGE_OPTIONS = [
  'Global (English)',
  'English',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Bengali',
  'Arabic',
];

export const ICEBREAKERS = [
  "What's the best city you've ever visited?",
  'Night owl or early bird?',
  'If you could teleport anywhere right now, where?',
  'What song is stuck in your head today?',
];

export const SIMULATED_REPLIES = [
  'Haha totally agree! Where in the world are you right now?',
  'That sounds amazing! The audio quality on voice calls here is super clear too.',
  'I love meeting random people globally like this—so refreshing compared to social media.',
  "No way, really? Tell me more about that! 😄",
  "If you want, hit the phone button up top and let's switch to a quick voice call!",
];
