export interface Post {
  text: string;
  mediaUrls?: string[];
  replyTo?: string;
  metadata?: Record<string, unknown>;
}

export interface PostResult {
  id: string;
  url?: string;
  publishedAt: Date;
}

export interface Analytics {
  views?: number;
  likes?: number;
  replies?: number;
  reposts?: number;
}

export interface EngageAction {
  type: 'like' | 'reply' | 'repost' | 'dm';
  targetId: string;
  content?: string;
}

export interface SocialAdapter {
  name: string;
  authenticate(credentials: Record<string, string>): Promise<void>;
  publish(post: Post): Promise<PostResult>;
  schedule(post: Post, when: Date): Promise<string>;
  fetchAnalytics(postId: string): Promise<Analytics>;
  engage?(action: EngageAction): Promise<void>;
}

export interface VoiceProfile {
  id: string;
  source: 'upload' | 'fetch' | 'seed';
  traits: {
    avgSentenceLength: number;
    vocabularyLevel: 'casual' | 'professional' | 'technical';
    recurringPhrases: string[];
    topics: string[];
    tone: string;
  };
  examples: string[];
}
