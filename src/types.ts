export type PostStatus = 'draft' | 'published' | 'scheduled' | 'unpublished';
export type StaffRole = 'admin' | 'editor';
export type MessageStatus = 'new' | 'read' | 'archived';
export type ActivityEntityType = 'post' | 'category' | 'tag' | 'settings' | 'staff' | 'message';

export interface PromptBlock {
  id: string;
  label: string;
  model: string;
  prompt: string;
  negativePrompt?: string;
}

export interface ResourceLink {
  id: string;
  label: string;
  url: string;
  fileType: string;
  sizeLabel: string;
}

export interface Post {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  contentHtml: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  tags: string[];
  featuredImage: string;
  featuredVideoUrl?: string;
  authorName: string;
  authorUid: string;
  status: PostStatus;
  isFeatured: boolean;
  showInRecent: boolean;
  views: number;
  readTimeMinutes: number;
  seoTitle?: string;
  seoDescription?: string;
  promptBlocks: PromptBlock[];
  resources: ResourceLink[];
  publishedAt: string;
  scheduledFor?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Tag {
  id: string;
  slug: string;
  name: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NavLinkItem {
  id: string;
  label: string;
  href: string;
}

export interface SocialLinkItem {
  id: string;
  platform: string;
  url: string;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  description: string;
  heroHeading: string;
  heroSubheading: string;
  contactEmail: string;
  navLinks: NavLinkItem[];
  footerLinks: NavLinkItem[];
  socialLinks: SocialLinkItem[];
  updatedBy: string;
  updatedAt?: unknown;
}

export interface StaffUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: MessageStatus;
  createdAt?: unknown;
}

export interface ActivityLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  entityType: ActivityEntityType;
  entityId: string;
  entityTitle: string;
  createdAt?: unknown;
}
