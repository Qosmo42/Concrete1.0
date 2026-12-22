export type MembershipTier = "guest" | "free" | "pro_monthly" | "pro_yearly";

export type BillingCycle = "monthly" | "yearly";

export type ContentType = "article" | "video" | "template";

export type ContentAccess = "free" | "pro";

export interface PlanFeature {
  label: string;
  free: boolean | string;
  proMonthly: boolean | string;
  proYearly: boolean | string;
}

export interface PlanItem {
  id: Exclude<MembershipTier, "guest">;
  name: string;
  tagline: string;
  monthlyPrice: number;
  yearlyMonthlyEquivalent: number;
  yearlyTotalPrice: number;
  badge?: string;
  highlighted?: boolean;
  ctaLabel: string;
  features: string[];
}

export interface PlanFaq {
  id: string;
  question: string;
  answer: string;
}

export interface PlansDataset {
  discountPercent: number;
  plans: PlanItem[];
  comparison: PlanFeature[];
  faqs: PlanFaq[];
}

export interface MemberProfile {
  id: string;
  name: string;
  handle: string;
  email: string;
  role: string;
  city: string;
  bio: string;
  avatar: string;
  tier: Exclude<MembershipTier, "guest">;
  isMentor?: boolean;
  joinedAt: string;
  validUntil: string | null;
  skills: string[];
  threadsCount: number;
  repliesCount: number;
  savedCount: number;
}

export interface DemoAccountOption {
  id: string;
  tier: MembershipTier;
  label: string;
  description: string;
  memberId: string | null;
}

export interface MembersDataset {
  demoAccounts: DemoAccountOption[];
  members: MemberProfile[];
}

export interface ContentResource {
  label: string;
  fileName: string;
  format: string;
  size: string;
  summary: string;
}

export interface ContentItem {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  type: ContentType;
  category: string;
  access: ContentAccess;
  cover: string;
  authorId: string;
  publishedAt: string;
  durationOrReadTime: string;
  previewParagraphs: string[];
  fullBody: string[];
  keyTakeaways: string[];
  resources: ContentResource[];
  tags: string[];
}

export interface ForumChannel {
  id: string;
  slug: string;
  name: string;
  description: string;
}

export interface ForumReply {
  id: string;
  threadId: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorTier: MembershipTier;
  authorIsMentor?: boolean;
  body: string;
  createdAt: string;
  upvotes: number;
}

export interface ForumThread {
  id: string;
  channelId: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorTier: MembershipTier;
  authorIsMentor?: boolean;
  createdAt: string;
  upvotes: number;
  pinned?: boolean;
  tags: string[];
}

export interface ForumDataset {
  channels: ForumChannel[];
  threads: ForumThread[];
  replies: ForumReply[];
}

export interface CommunityBenefit {
  id: string;
  title: string;
  description: string;
  icon: "book" | "users" | "video" | "shield";
}

export interface CommunityTestimonial {
  id: string;
  name: string;
  role: string;
  city: string;
  avatar: string;
  tier: Exclude<MembershipTier, "guest">;
  quote: string;
}

export interface CommunityEvent {
  id: string;
  title: string;
  dateLabel: string;
  timeLabel: string;
  host: string;
  format: string;
  access: ContentAccess;
}

export interface CommunityDataset {
  stats: Array<{ label: string; value: string }>;
  benefits: CommunityBenefit[];
  testimonials: CommunityTestimonial[];
  events: CommunityEvent[];
}

export interface AuthSession {
  tier: MembershipTier;
  memberId: string | null;
  name: string;
  email: string;
  role: string;
  city: string;
  bio: string;
  avatar: string;
  isMentor?: boolean;
  validUntil: string | null;
  savedContentIds: string[];
}

export interface ForumState {
  threads: ForumThread[];
  replies: ForumReply[];
  upvotedThreadIds: string[];
  upvotedReplyIds: string[];
}

export type ForumSortOption = "latest" | "popular" | "most_discussed";
