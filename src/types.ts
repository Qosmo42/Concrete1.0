export type DocumentProcessingStatus = 'uploading' | 'processing' | 'ready' | 'failed';

export interface UserPreferences {
  theme: 'light' | 'dark' | 'system';
  notifications: {
    documentProcessed: boolean;
    summaryReady: boolean;
    weeklyDigest: boolean;
  };
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  createdAt: string;
  preferences: UserPreferences;
}

export interface DocumentRecord {
  documentId: string;
  ownerId: string;
  title: string;
  originalFileName: string;
  fileType: string;
  fileSize: number;
  processingStatus: DocumentProcessingStatus;
  processingError: string | null;
  processingErrorCode: string | null;
  pageCount: number;
  chunkCount: number;
  charCount: number;
  isFavourite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunkRecord {
  chunkId: string;
  documentId: string;
  ownerId: string;
  text: string;
  pageNumber: number;
  chunkIndex: number;
  embedding: number[];
}

export interface NoteRecord {
  noteId: string;
  ownerId: string;
  title: string;
  content: string;
  isFavourite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SourceCitation {
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  excerpt: string;
  score: number;
}

export interface ConversationRecord {
  conversationId: string;
  ownerId: string;
  title: string;
  documentIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type ChatStudyMode =
  | 'ask'
  | 'summarize'
  | 'key_points'
  | 'explain_simple'
  | 'revision_questions'
  | 'flashcards'
  | 'examples';

export interface MessageRecord {
  messageId: string;
  conversationId: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: ChatStudyMode;
  sources: SourceCitation[];
  grounded: boolean;
  isFavourite: boolean;
  createdAt: string;
}

export interface SummaryRecord {
  summaryId: string;
  ownerId: string;
  documentId: string;
  documentTitle: string;
  style: 'concise' | 'detailed' | 'bullets' | 'study_guide';
  content: string;
  isFavourite: boolean;
  createdAt: string;
}

export interface ActivityRecord {
  activityId: string;
  ownerId: string;
  type:
    | 'document_uploaded'
    | 'document_processed'
    | 'document_failed'
    | 'document_deleted'
    | 'note_created'
    | 'note_updated'
    | 'chat_started'
    | 'summary_created'
    | 'profile_updated';
  label: string;
  detail: string;
  entityId?: string;
  createdAt: string;
}

export interface DashboardData {
  stats: {
    totalDocuments: number;
    readyDocuments: number;
    totalNotes: number;
    totalConversations: number;
    totalFavourites: number;
    totalSummaries: number;
  };
  recentDocuments: DocumentRecord[];
  recentActivity: ActivityRecord[];
}

export interface FavouritesData {
  documents: DocumentRecord[];
  notes: NoteRecord[];
  messages: Array<MessageRecord & { conversationTitle: string }>;
  summaries: SummaryRecord[];
}

export interface SearchResults {
  query: string;
  documents: DocumentRecord[];
  notes: NoteRecord[];
  summaries: SummaryRecord[];
}

export interface AppConfigInfo {
  maxUploadMb: number;
  storageMode: 'supabase';
  aiConfigured: boolean;
}
