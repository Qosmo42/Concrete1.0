import type { IntegrationDescriptor } from '@/types';
import { integrationConfigStatus } from '@/config/env';

export interface NavItem {
  label: string;
  href: string;
}

export interface FeatureItem {
  id: string;
  title: string;
  description: string;
  tag: string;
  icon: 'sparkles' | 'wallet' | 'clock' | 'salad' | 'mapPin' | 'shieldCheck';
}

export interface WorkflowStep {
  step: string;
  title: string;
  description: string;
  detail: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Preview', href: '#preview' },
  { label: 'Architecture', href: '#architecture' },
];

export const HERO_HIGHLIGHTS: readonly string[] = [
  'Dietary-aware discovery',
  'Campus budget filters',
  'Prepared for Swiggy MCP',
];

export const FEATURES: readonly FeatureItem[] = [
  {
    id: 'intent-search',
    title: 'Plain-language meal discovery',
    description:
      'Designed so students can describe what they feel like eating—spicy, filling, light, or late-night—without digging through endless menus.',
    tag: 'AI Layer',
    icon: 'sparkles',
  },
  {
    id: 'budget-clarity',
    title: 'Student-first budget framing',
    description:
      'Architecture includes structured price-range preferences so recommendations stay grounded in a student’s everyday meal budget.',
    tag: 'Planned',
    icon: 'wallet',
  },
  {
    id: 'dietary-fit',
    title: 'Dietary & preference filters',
    description:
      'Typed domain models support vegetarian, vegan, eggetarian, and non-vegetarian preferences from the ground up.',
    tag: 'Core Model',
    icon: 'salad',
  },
  {
    id: 'campus-zones',
    title: 'Campus zone awareness',
    description:
      'Ready to scope searches around hostels, libraries, or academic blocks once live location and backend APIs are connected.',
    tag: 'Backend API',
    icon: 'mapPin',
  },
  {
    id: 'schedule-ready',
    title: 'Built for tight class breaks',
    description:
      'Clean, fast interface engineered to surface clear choices quickly so deciding between lectures feels effortless.',
    tag: 'Experience',
    icon: 'clock',
  },
  {
    id: 'honest-handoff',
    title: 'Transparent MCP handoff',
    description:
      'Zero fake checkouts or simulated menus. Live restaurant discovery and ordering workflows will only activate via verified MCP servers.',
    tag: 'Trust & Safety',
    icon: 'shieldCheck',
  },
];

export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  {
    step: '01',
    title: 'Share your craving & constraints',
    description:
      'Enter what you are in the mood for along with dietary preferences, campus zone, and target budget.',
    detail: 'Structured via typed MealQueryRequest contracts',
  },
  {
    step: '02',
    title: 'AI structures the recommendation query',
    description:
      'The future AI service will interpret natural language intent and prepare focused search parameters.',
    detail: 'Routed through src/services/ai/assistant.ts',
  },
  {
    step: '03',
    title: 'Live catalog lookup via Swiggy MCP',
    description:
      'Once a secured backend proxy is connected, real menu availability will flow back into the interface.',
    detail: 'Isolated behind src/services/mcp/swiggyClient.ts',
  },
];

export const INTEGRATION_LAYERS: readonly IntegrationDescriptor[] = [
  {
    key: 'backend-api',
    title: 'Backend API Layer',
    subtitle: 'REST / JSON Gateway',
    statusLabel: integrationConfigStatus.backendApi ? 'Endpoint Configured' : 'Not Connected',
    state: integrationConfigStatus.backendApi ? 'unavailable' : 'not-configured',
    description:
      'Handles authentication, campus zone configuration, user preferences, and secure server-side orchestration.',
    envKey: 'VITE_API_BASE_URL',
    responsibilities: [
      'Centralized request client with typed error handling',
      'Keeps API keys and user tokens off the client bundle',
      'Validates payloads before passing queries to downstream tools',
    ],
  },
  {
    key: 'ai-assistant',
    title: 'AI Recommendation Layer',
    subtitle: 'Intent & Ranking Service',
    statusLabel: integrationConfigStatus.aiService ? 'Endpoint Configured' : 'Not Connected',
    state: integrationConfigStatus.aiService ? 'unavailable' : 'not-configured',
    description:
      'Transforms conversational student prompts into structured dietary, budget, and timing constraints.',
    envKey: 'VITE_AI_SERVICE_URL',
    responsibilities: [
      'Typed MealQueryRequest and MealRecommendationResult interfaces',
      'Strict separation between UI components and AI prompts',
      'Zero fallback mock answers when unconfigured',
    ],
  },
  {
    key: 'swiggy-mcp',
    title: 'Swiggy MCP Connector',
    subtitle: 'Backend-Proxied MCP Bridge',
    statusLabel: integrationConfigStatus.swiggyMcp ? 'Proxy Configured' : 'Not Connected',
    state: integrationConfigStatus.swiggyMcp ? 'unavailable' : 'not-configured',
    description:
      'Prepared to connect to a real server-side MCP bridge for verified restaurant discovery and menu context.',
    envKey: 'VITE_SWIGGY_MCP_PROXY_URL',
    responsibilities: [
      'Browser never calls Swiggy credentials directly',
      'Health accessor reports real configuration status only',
      'No simulated menus, ratings, or fake ordering flows',
    ],
  },
];
