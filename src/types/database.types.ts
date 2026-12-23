export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ProcessingStatus = 'uploading' | 'processing' | 'ready' | 'failed';
export type MessageRole = 'user' | 'assistant';
export type SummaryStyle = 'concise' | 'detailed' | 'bullets' | 'study_guide';
export type StudyMode =
  | 'ask'
  | 'summarize'
  | 'key_points'
  | 'explain_simple'
  | 'revision_questions'
  | 'flashcards'
  | 'examples';

export interface NotificationPrefs {
  documentProcessed: boolean;
  summaryReady: boolean;
  weeklyDigest: boolean;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          avatar_url: string | null;
          theme_preference: 'light' | 'dark' | 'system';
          notification_preferences: NotificationPrefs;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          avatar_url?: string | null;
          theme_preference?: 'light' | 'dark' | 'system';
          notification_preferences?: NotificationPrefs;
        };
        Update: {
          full_name?: string;
          avatar_url?: string | null;
          theme_preference?: 'light' | 'dark' | 'system';
          notification_preferences?: NotificationPrefs;
        };
      };
      documents: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          original_filename: string;
          storage_path: string;
          file_type: string;
          file_size: number;
          page_count: number;
          chunk_count: number;
          processing_status: ProcessingStatus;
          error_message: string | null;
          error_code: string | null;
          is_favourite: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          original_filename?: string;
          storage_path: string;
          file_type?: string;
          file_size: number;
          page_count?: number;
          chunk_count?: number;
          processing_status?: ProcessingStatus;
          error_message?: string | null;
          error_code?: string | null;
          is_favourite?: boolean;
        };
        Update: {
          title?: string;
          page_count?: number;
          chunk_count?: number;
          processing_status?: ProcessingStatus;
          error_message?: string | null;
          error_code?: string | null;
          is_favourite?: boolean;
        };
      };
      document_chunks: {
        Row: {
          id: string;
          document_id: string;
          user_id: string;
          content: string;
          page_number: number;
          chunk_index: number;
          embedding: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          user_id: string;
          content: string;
          page_number: number;
          chunk_index: number;
          embedding?: string | null;
        };
        Update: {
          content?: string;
          embedding?: string | null;
        };
      };
      notes: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          content: string;
          is_favourite: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title?: string;
          content?: string;
          is_favourite?: boolean;
        };
        Update: {
          title?: string;
          content?: string;
          is_favourite?: boolean;
        };
      };
      conversations: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          document_ids: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title?: string;
          document_ids?: string[];
        };
        Update: {
          title?: string;
          document_ids?: string[];
        };
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          user_id: string;
          role: MessageRole;
          content: string;
          mode: StudyMode | null;
          sources: Json;
          grounded: boolean;
          is_favourite: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          user_id: string;
          role: MessageRole;
          content: string;
          mode?: StudyMode | null;
          sources?: Json;
          grounded?: boolean;
          is_favourite?: boolean;
        };
        Update: {
          is_favourite?: boolean;
        };
      };
      summaries: {
        Row: {
          id: string;
          user_id: string;
          document_id: string;
          title: string;
          style: SummaryStyle;
          content: string;
          is_favourite: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          document_id: string;
          title: string;
          style?: SummaryStyle;
          content: string;
          is_favourite?: boolean;
        };
        Update: {
          is_favourite?: boolean;
        };
      };
    };
  };
}
