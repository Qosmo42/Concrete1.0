export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audio_job_results: {
        Row: {
          action: string
          attempt_id: string
          created_at: string
          idempotency_key: string
          job_id: string
          lease_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          attempt_id: string
          created_at?: string
          idempotency_key: string
          job_id: string
          lease_hash: string
          user_id: string
        }
        Update: {
          action?: string
          attempt_id?: string
          created_at?: string
          idempotency_key?: string
          job_id?: string
          lease_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audio_job_results_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "audio_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_job_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audio_jobs: {
        Row: {
          attempt_count: number
          attempt_id: string | null
          claimed_at: string | null
          created_at: string
          deadline_at: string | null
          episode_id: string
          failures: number
          id: string
          kind: string
          last_error: string | null
          lease_expires_at: string | null
          lease_hash: string | null
          priority: string
          queued_at: string
          speed: number
          state: string
          storage_path: string | null
          user_id: string
          voice: string
          worker_token_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          attempt_id?: string | null
          claimed_at?: string | null
          created_at?: string
          deadline_at?: string | null
          episode_id: string
          failures?: number
          id?: string
          kind?: string
          last_error?: string | null
          lease_expires_at?: string | null
          lease_hash?: string | null
          priority: string
          queued_at?: string
          speed?: number
          state?: string
          storage_path?: string | null
          user_id: string
          voice?: string
          worker_token_id?: string | null
        }
        Update: {
          attempt_count?: number
          attempt_id?: string | null
          claimed_at?: string | null
          created_at?: string
          deadline_at?: string | null
          episode_id?: string
          failures?: number
          id?: string
          kind?: string
          last_error?: string | null
          lease_expires_at?: string | null
          lease_hash?: string | null
          priority?: string
          queued_at?: string
          speed?: number
          state?: string
          storage_path?: string | null
          user_id?: string
          voice?: string
          worker_token_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audio_jobs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_jobs_worker_token_id_fkey"
            columns: ["worker_token_id"]
            isOneToOne: false
            referencedRelation: "worker_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      chapter_walk_book_positions: {
        Row: {
          book_slug: string
          chapter_number: number
          mode: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_slug: string
          chapter_number: number
          mode: string
          updated_at?: string
          user_id: string
        }
        Update: {
          book_slug?: string
          chapter_number?: number
          mode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapter_walk_book_positions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      episodes: {
        Row: {
          artwork_url: string | null
          audio_error: string | null
          audio_path: string | null
          audio_status: string
          audio_url: string | null
          created_at: string
          description: string
          duration_seconds: number
          id: string
          inbox_state: string
          is_sample: boolean
          podcast_feed_id: string | null
          privacy: string
          published_at: string | null
          publisher: string | null
          script_final: boolean
          source_guid: string | null
          source_url: string | null
          station_id: string
          title: string
          transcript: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artwork_url?: string | null
          audio_error?: string | null
          audio_path?: string | null
          audio_status?: string
          audio_url?: string | null
          created_at?: string
          description?: string
          duration_seconds?: number
          id?: string
          inbox_state?: string
          is_sample?: boolean
          podcast_feed_id?: string | null
          privacy?: string
          published_at?: string | null
          publisher?: string | null
          script_final?: boolean
          source_guid?: string | null
          source_url?: string | null
          station_id: string
          title: string
          transcript?: string
          user_id: string
        }
        Update: {
          artwork_url?: string | null
          audio_error?: string | null
          audio_path?: string | null
          audio_status?: string
          audio_url?: string | null
          created_at?: string
          description?: string
          duration_seconds?: number
          id?: string
          inbox_state?: string
          is_sample?: boolean
          podcast_feed_id?: string | null
          privacy?: string
          published_at?: string | null
          publisher?: string | null
          script_final?: boolean
          source_guid?: string | null
          source_url?: string | null
          station_id?: string
          title?: string
          transcript?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episodes_podcast_feed_id_fkey"
            columns: ["podcast_feed_id"]
            isOneToOne: false
            referencedRelation: "podcast_feeds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episodes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_jobs: {
        Row: {
          created_at: string
          episode_id: string | null
          error_message: string | null
          id: string
          script: string
          station_id: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id?: string | null
          error_message?: string | null
          id?: string
          script: string
          station_id: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          episode_id?: string | null
          error_message?: string | null
          id?: string
          script?: string
          station_id?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_jobs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generation_jobs_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
        ]
      }
      listener_capture_claims: {
        Row: {
          capture_id: string
          lease_id: string
          lease_until: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capture_id: string
          lease_id: string
          lease_until: string
          user_id: string
        }
        Update: {
          capture_id?: string
          lease_id?: string
          lease_until?: string
          user_id?: string
        }
        Relationships: []
      }
      listener_devices: {
        Row: {
          created_at: string
          id: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_used_at?: string | null
          name: string
          revoked_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      listener_link_codes: {
        Row: {
          code_hash: string
          created_at: string
          expires_at: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          expires_at?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          expires_at?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      listener_link_limits: {
        Row: {
          attempts: number
          ip_hash: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          ip_hash: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          ip_hash?: string
          window_started_at?: string
        }
        Relationships: []
      }
      listening_clip_segments: {
        Row: {
          audio_version: string
          claim: string
          clip_id: string
          created_at: string
          end_seconds: number
          segment_index: number
          start_seconds: number
          state: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audio_version: string
          claim: string
          clip_id: string
          created_at?: string
          end_seconds: number
          segment_index: number
          start_seconds: number
          state?: string
          text?: string
          user_id: string
        }
        Update: {
          audio_version?: string
          claim?: string
          clip_id?: string
          created_at?: string
          end_seconds?: number
          segment_index?: number
          start_seconds?: number
          state?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listening_clip_segments_clip_id_fkey"
            columns: ["clip_id"]
            isOneToOne: false
            referencedRelation: "listening_clips"
            referencedColumns: ["id"]
          },
        ]
      }
      listening_clips: {
        Row: {
          archived_at: string | null
          context_text: string
          created_at: string
          episode_id: string
          id: string
          note: string
          position_seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          context_text?: string
          created_at?: string
          episode_id: string
          id?: string
          note?: string
          position_seconds: number
          user_id: string
        }
        Update: {
          archived_at?: string | null
          context_text?: string
          created_at?: string
          episode_id?: string
          id?: string
          note?: string
          position_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listening_clips_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      listening_states: {
        Row: {
          episode_id: string | null
          last_source: string | null
          last_source_at: string | null
          playback_writer: string | null
          queue_ids: string[]
          queue_updated_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          episode_id?: string | null
          last_source?: string | null
          last_source_at?: string | null
          playback_writer?: string | null
          queue_ids?: string[]
          queue_updated_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          episode_id?: string | null
          last_source?: string | null
          last_source_at?: string | null
          playback_writer?: string | null
          queue_ids?: string[]
          queue_updated_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      morning_programs: {
        Row: {
          daily_ids: string[]
          day: string
          drive_ids: string[]
          drive_seconds: number
          playback_speed: number
          station_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          daily_ids?: string[]
          day: string
          drive_ids?: string[]
          drive_seconds?: number
          playback_speed?: number
          station_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          daily_ids?: string[]
          day?: string
          drive_ids?: string[]
          drive_seconds?: number
          playback_speed?: number
          station_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      morning_source_jobs: {
        Row: {
          attempts: number
          day: string
          episode_id: string | null
          lease: string | null
          lease_until: string | null
          source: string
          state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          day: string
          episode_id?: string | null
          lease?: string | null
          lease_until?: string | null
          source: string
          state?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          day?: string
          episode_id?: string | null
          lease?: string | null
          lease_until?: string | null
          source?: string
          state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "morning_source_jobs_user_id_day_fkey"
            columns: ["user_id", "day"]
            isOneToOne: false
            referencedRelation: "morning_programs"
            referencedColumns: ["user_id", "day"]
          },
        ]
      }
      music_candidates: {
        Row: {
          album: string
          artist: string
          category: string
          created_at: string
          decade: number | null
          duration_ms: number | null
          excluded: boolean
          explicit_content: boolean | null
          genres: string[]
          id: string
          last_selected_at: string | null
          loved: boolean
          moods: string[]
          normalized_key: string
          resolution_status: string
          resolved_at: string | null
          selected_count: number
          snoozed_until: string | null
          source: string
          source_id: string | null
          spotify_duration_ms: number | null
          spotify_explicit: boolean | null
          spotify_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          album?: string
          artist: string
          category?: string
          created_at?: string
          decade?: number | null
          duration_ms?: number | null
          excluded?: boolean
          explicit_content?: boolean | null
          genres?: string[]
          id?: string
          last_selected_at?: string | null
          loved?: boolean
          moods?: string[]
          normalized_key: string
          resolution_status?: string
          resolved_at?: string | null
          selected_count?: number
          snoozed_until?: string | null
          source?: string
          source_id?: string | null
          spotify_duration_ms?: number | null
          spotify_explicit?: boolean | null
          spotify_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          album?: string
          artist?: string
          category?: string
          created_at?: string
          decade?: number | null
          duration_ms?: number | null
          excluded?: boolean
          explicit_content?: boolean | null
          genres?: string[]
          id?: string
          last_selected_at?: string | null
          loved?: boolean
          moods?: string[]
          normalized_key?: string
          resolution_status?: string
          resolved_at?: string | null
          selected_count?: number
          snoozed_until?: string | null
          source?: string
          source_id?: string | null
          spotify_duration_ms?: number | null
          spotify_explicit?: boolean | null
          spotify_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      music_connections: {
        Row: {
          connected_at: string
          expires_at: string
          last_error: string | null
          refresh_lock_until: string | null
          refreshed_at: string | null
          scopes: string[]
          spotify_user_id: string
          tokens_ciphertext: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          expires_at: string
          last_error?: string | null
          refresh_lock_until?: string | null
          refreshed_at?: string | null
          scopes?: string[]
          spotify_user_id: string
          tokens_ciphertext: string
          user_id: string
        }
        Update: {
          connected_at?: string
          expires_at?: string
          last_error?: string | null
          refresh_lock_until?: string | null
          refreshed_at?: string | null
          scopes?: string[]
          spotify_user_id?: string
          tokens_ciphertext?: string
          user_id?: string
        }
        Relationships: []
      }
      music_discovery_decisions: {
        Row: {
          created_at: string
          decision: string
          source_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision: string
          source_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          decision?: string
          source_id?: string
          user_id?: string
        }
        Relationships: []
      }
      music_feedback: {
        Row: {
          action: string
          candidate_id: string | null
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          candidate_id?: string | null
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          action?: string
          candidate_id?: string | null
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "music_feedback_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "music_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      music_mixes: {
        Row: {
          created_at: string
          diagnostics: NonNullable<Json>
          duration_ms: number
          id: string
          name: string
          station_id: string | null
          tracks: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          diagnostics?: NonNullable<Json>
          duration_ms?: number
          id?: string
          name: string
          station_id?: string | null
          tracks?: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          diagnostics?: NonNullable<Json>
          duration_ms?: number
          id?: string
          name?: string
          station_id?: string | null
          tracks?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "music_mixes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "music_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      music_oauth_flows: {
        Row: {
          code_ciphertext: string | null
          created_at: string
          expires_at: string
          origin: string
          state_hash: string
          status: string
          user_id: string
          verifier_ciphertext: string
        }
        ComputedFields: never
        Insert: {
          code_ciphertext?: string | null
          created_at?: string
          expires_at: string
          origin: string
          state_hash: string
          status?: string
          user_id: string
          verifier_ciphertext: string
        }
        Update: {
          code_ciphertext?: string | null
          created_at?: string
          expires_at?: string
          origin?: string
          state_hash?: string
          status?: string
          user_id?: string
          verifier_ciphertext?: string
        }
        Relationships: []
      }
      music_playlist_mappings: {
        Row: {
          auto_delivery: boolean
          id: string
          mix_id: string | null
          radio_applied_revision: number
          radio_claim_id: string | null
          radio_claim_revision: number | null
          radio_enabled: boolean
          radio_error: string | null
          radio_revision: number
          radio_tail_track: string | null
          spotify_playlist_id: string | null
          station_id: string | null
          sync_status: string
          synced_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_delivery?: boolean
          id?: string
          mix_id?: string | null
          radio_applied_revision?: number
          radio_claim_id?: string | null
          radio_claim_revision?: number | null
          radio_enabled?: boolean
          radio_error?: string | null
          radio_revision?: number
          radio_tail_track?: string | null
          spotify_playlist_id?: string | null
          station_id?: string | null
          sync_status?: string
          synced_at?: string | null
          user_id: string
        }
        Update: {
          auto_delivery?: boolean
          id?: string
          mix_id?: string | null
          radio_applied_revision?: number
          radio_claim_id?: string | null
          radio_claim_revision?: number | null
          radio_enabled?: boolean
          radio_error?: string | null
          radio_revision?: number
          radio_tail_track?: string | null
          spotify_playlist_id?: string | null
          station_id?: string | null
          sync_status?: string
          synced_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "music_playlist_mappings_mix_id_fkey"
            columns: ["mix_id"]
            isOneToOne: false
            referencedRelation: "music_mixes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "music_playlist_mappings_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "music_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      music_preferences: {
        Row: {
          config: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      music_stations: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          description: string
          favorite: boolean
          id: string
          last_refresh_at: string | null
          name: string
          next_refresh_at: string | null
          preset: string | null
          refresh_days: number | null
          refresh_error: string | null
          refresh_lock_until: string | null
          refresh_status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          description?: string
          favorite?: boolean
          id?: string
          last_refresh_at?: string | null
          name: string
          next_refresh_at?: string | null
          preset?: string | null
          refresh_days?: number | null
          refresh_error?: string | null
          refresh_lock_until?: string | null
          refresh_status?: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          description?: string
          favorite?: boolean
          id?: string
          last_refresh_at?: string | null
          name?: string
          next_refresh_at?: string | null
          preset?: string | null
          refresh_days?: number | null
          refresh_error?: string | null
          refresh_lock_until?: string | null
          refresh_status?: string
          user_id?: string
        }
        Relationships: []
      }
      playback_progress: {
        Row: {
          completed: boolean
          episode_id: string
          position_seconds: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          episode_id: string
          position_seconds?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          episode_id?: string
          position_seconds?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      podcast_feeds: {
        Row: {
          created_at: string
          id: string
          last_refreshed_at: string | null
          title: string
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_refreshed_at?: string | null
          title: string
          url: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_refreshed_at?: string | null
          title?: string
          url?: string
          user_id?: string
        }
        Relationships: []
      }
      podcast_refresh_tasks: {
        Row: {
          day: string
          dispatch_attempts: number
          expires_at: string
          finished_at: string | null
          id: string
          lease: string | null
          podcast_feed_id: string
          state: string
          token_hash: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          dispatch_attempts?: number
          expires_at?: string
          finished_at?: string | null
          id?: string
          lease?: string | null
          podcast_feed_id: string
          state?: string
          token_hash?: string | null
          user_id: string
        }
        Update: {
          day?: string
          dispatch_attempts?: number
          expires_at?: string
          finished_at?: string | null
          id?: string
          lease?: string | null
          podcast_feed_id?: string
          state?: string
          token_hash?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_refresh_tasks_podcast_feed_id_fkey"
            columns: ["podcast_feed_id"]
            isOneToOne: false
            referencedRelation: "podcast_feeds"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          interests: string
          playback_speed: number
          podcast_playback_speed: number
          preferred_drive_minutes: number
          spanish_level: string
          theme: string
          worker_paused: boolean
          worker_preload_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          interests?: string
          playback_speed?: number
          podcast_playback_speed?: number
          preferred_drive_minutes?: number
          spanish_level?: string
          theme?: string
          worker_paused?: boolean
          worker_preload_count?: number
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          interests?: string
          playback_speed?: number
          podcast_playback_speed?: number
          preferred_drive_minutes?: number
          spanish_level?: string
          theme?: string
          worker_paused?: boolean
          worker_preload_count?: number
        }
        Relationships: []
      }
      radio_content_feedback: {
        Row: {
          dimension: string
          episode_id: string
          station_id: string
          updated_at: string
          user_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          dimension: string
          episode_id: string
          station_id: string
          updated_at?: string
          user_id: string
          value: string
        }
        Update: {
          dimension?: string
          episode_id?: string
          station_id?: string
          updated_at?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "radio_content_feedback_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "radio_content_feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      radio_generation_runs: {
        Row: {
          attempts: number
          claim: string
          day: string
          error_code: string | null
          id: string
          state: string
          station_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claim: string
          day: string
          error_code?: string | null
          id: string
          state: string
          station_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          claim?: string
          day?: string
          error_code?: string | null
          id?: string
          state?: string
          station_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "radio_generation_runs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      radio_preparation_preferences: {
        Row: {
          minutes: number[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          minutes?: number[]
          updated_at?: string
          user_id: string
        }
        Update: {
          minutes?: number[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "radio_preparation_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_episodes: {
        Row: {
          created_at: string
          episode_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          user_id?: string
        }
        Relationships: []
      }
      source_drafts: {
        Row: {
          fetched_at: string
          id: string
          privacy: string
          script: string
          source: string
          source_links: NonNullable<Json>
          station_id: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          id?: string
          privacy: string
          script: string
          source: string
          source_links?: NonNullable<Json>
          station_id: string
          title: string
          user_id: string
        }
        Update: {
          fetched_at?: string
          id?: string
          privacy?: string
          script?: string
          source?: string
          source_links?: NonNullable<Json>
          station_id?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_drafts_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
        ]
      }
      stations: {
        Row: {
          accent: string
          description: string
          id: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          accent: string
          description: string
          id: string
          name: string
          sort_order: number
        }
        Update: {
          accent?: string
          description?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      telegram_links: {
        Row: {
          chat_id: number | null
          pairing_code: string | null
          pairing_expires_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chat_id?: number | null
          pairing_code?: string | null
          pairing_expires_at?: string | null
          user_id: string
        }
        Update: {
          chat_id?: number | null
          pairing_code?: string | null
          pairing_expires_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      telegram_messages: {
        Row: {
          chat_id: number
          created_at: string
          text: string
          update_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          created_at?: string
          text: string
          update_id: number
          user_id: string
        }
        Update: {
          chat_id?: number
          created_at?: string
          text?: string
          update_id?: number
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      voice_note_drafts: {
        Row: {
          capture_source: string
          captured_at: string
          created_at: string
          delivered_at: string | null
          delivery_attempts: number
          delivery_lease_id: string | null
          delivery_lease_until: string | null
          delivery_started_at: string
          delivery_status: string
          id: string
          last_delivery_error: string | null
          mickeynotes_note_id: string | null
          next_delivery_at: string
          transcript: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capture_source?: string
          captured_at?: string
          created_at?: string
          delivered_at?: string | null
          delivery_attempts?: number
          delivery_lease_id?: string | null
          delivery_lease_until?: string | null
          delivery_started_at?: string
          delivery_status?: string
          id: string
          last_delivery_error?: string | null
          mickeynotes_note_id?: string | null
          next_delivery_at?: string
          transcript: string
          user_id: string
        }
        Update: {
          capture_source?: string
          captured_at?: string
          created_at?: string
          delivered_at?: string | null
          delivery_attempts?: number
          delivery_lease_id?: string | null
          delivery_lease_until?: string | null
          delivery_started_at?: string
          delivery_status?: string
          id?: string
          last_delivery_error?: string | null
          mickeynotes_note_id?: string | null
          next_delivery_at?: string
          transcript?: string
          user_id?: string
        }
        Relationships: []
      }
      worker_tokens: {
        Row: {
          app_version: string | null
          created_at: string
          id: string
          last_seen_at: string | null
          model: string | null
          revoked_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_seen_at?: string | null
          model?: string | null
          revoked_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_seen_at?: string | null
          model?: string | null
          revoked_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_podcast_refresh: {
        Args: { p_id: string; p_lease: string; p_token: string }
        Returns: {
          feed_id: string
          feed_url: string
          owner_id: string
        }[]
      }
      claim_radio_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      curate_podcast_episode: {
        Args: { _action: string; _episode_id: string }
        Returns: string
      }
      curate_podcast_episode_internal: {
        Args: { _action: string; _episode_id: string; _owner: string }
        Returns: string
      }
      drive_queue_prepend: {
        Args: { p_ids: string[]; p_owner: string }
        Returns: string[]
      }
      finish_podcast_refresh: {
        Args: { p_id: string; p_lease: string; p_ok: boolean }
        Returns: boolean
      }
      is_radio_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      launch_daily_podcast_refresh: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      listener_authenticate: { Args: { p_hash: string }; Returns: Json }
      listener_claim_capture: {
        Args: { p_id: string; p_lease: string; p_user: string }
        Returns: boolean
      }
      listener_curate_podcast: {
        Args: { p_action: string; p_device: string; p_episode: string }
        Returns: string
      }
      listener_enqueue: {
        Args: { p_device: string; p_episode: string }
        Returns: string
      }
      listener_exchange_code: {
        Args: { p_hash: string; p_name: string; p_token_hash: string }
        Returns: string
      }
      listener_issue_code: { Args: { p_hash: string }; Returns: undefined }
      listener_link_limit: { Args: { p_ip_hash: string }; Returns: boolean }
      listener_progress: {
        Args: {
          p_completed: boolean
          p_device: string
          p_episode: string
          p_position: number
        }
        Returns: boolean
      }
      listener_progress_handoff: {
        Args: {
          p_completed: boolean
          p_device: string
          p_episode: string
          p_position: number
          p_takeover: boolean
        }
        Returns: string
      }
      listener_progress_state: {
        Args: {
          p_completed: boolean
          p_device: string
          p_episode: string
          p_playing: boolean
          p_position: number
          p_takeover: boolean
        }
        Returns: string
      }
      listener_queue_save: {
        Args: { p_base?: string; p_device: string; p_queue: string[] }
        Returns: string
      }
      listener_station_counts: {
        Args: { p_device: string }
        Returns: {
          episode_count: number
          latest_episode_at: string
          playable_count: number
          podcast: boolean
          station_id: string
        }[]
      }
      morning_claim: {
        Args: {
          p_day: string
          p_lease: string
          p_owner: string
          p_source: string
        }
        Returns: boolean
      }
      morning_finish: {
        Args: {
          p_day: string
          p_episode?: string
          p_lease: string
          p_owner: string
          p_source: string
        }
        Returns: boolean
      }
      morning_refresh: {
        Args: { p_day: string; p_owner: string }
        Returns: undefined
      }
      morning_set_stations: {
        Args: { p_day: string; p_ids: string[]; p_owner: string }
        Returns: undefined
      }
      music_apply_feedback: {
        Args: {
          p_action: string
          p_candidate: string
          p_days?: number
          p_user: string
        }
        Returns: undefined
      }
      music_claim_refresh: { Args: { p_user: string }; Returns: string }
      music_disconnect: { Args: { p_user: string }; Returns: undefined }
      music_radio_activate: {
        Args: { p_mix: string; p_user: string }
        Returns: undefined
      }
      music_radio_claim: { Args: { p_user: string }; Returns: Json }
      music_radio_dirty: { Args: { p_user: string }; Returns: undefined }
      music_save_mix: {
        Args: {
          p_diagnostics: Json
          p_duration: number
          p_name: string
          p_station?: string
          p_tracks: Json
          p_user: string
        }
        Returns: string
      }
      music_store_mix: {
        Args: {
          p_diagnostics: Json
          p_duration: number
          p_name: string
          p_station: string
          p_tracks: Json
          p_user: string
        }
        Returns: string
      }
      playback_save: {
        Args: {
          p_completed: boolean
          p_episode: string
          p_position: number
          p_queue?: string[]
          p_takeover?: boolean
          p_writer: string
        }
        Returns: boolean
      }
      playback_save_internal: {
        Args: {
          p_completed: boolean
          p_episode: string
          p_owner: string
          p_position: number
          p_queue: string[]
          p_takeover: boolean
          p_writer: string
        }
        Returns: boolean
      }
      playback_save_state: {
        Args: {
          p_completed: boolean
          p_episode: string
          p_playing: boolean
          p_position: number
          p_queue?: string[]
          p_takeover?: boolean
          p_writer: string
        }
        Returns: boolean
      }
      radio_generation_claim: {
        Args: {
          p_claim: string
          p_day: string
          p_id: string
          p_manual?: boolean
          p_owner: string
          p_station: string
        }
        Returns: boolean
      }
      radio_generation_finish: {
        Args: {
          p_claim: string
          p_code?: string
          p_id: string
          p_owner: string
          p_state: string
        }
        Returns: boolean
      }
      radio_google_identity_verified: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      voice_note_delivery_claim: {
        Args: { p_id: string; p_manual?: boolean; p_user: string }
        Returns: Json
      }
      worker_enqueue: {
        Args: { p_episode: string; p_priority: string; p_remake?: boolean }
        Returns: string
      }
      worker_enqueue_internal: {
        Args: { eid: string; p_priority: string; p_remake?: boolean; u: string }
        Returns: string
      }
      worker_finalize_script: {
        Args: {
          p_privacy: string
          p_script: string
          p_station: string
          p_title: string
        }
        Returns: string
      }
      worker_finalize_script_internal: {
        Args: {
          p_privacy: string
          p_request?: string
          p_script: string
          p_station: string
          p_title: string
          u: string
        }
        Returns: string
      }
      worker_operate: {
        Args: { p_action: string; p_data: Json; p_token: string }
        Returns: Json
      }
      worker_preload: { Args: Record<PropertyKey, never>; Returns: undefined }
      worker_preload_internal: { Args: { u: string }; Returns: undefined }
      worker_sweep: { Args: { u: string }; Returns: undefined }
      worker_token_manage: {
        Args: { p_action: string; p_hash?: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "source_owner"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["source_owner"],
    },
  },
} as const
