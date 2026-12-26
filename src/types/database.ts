export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      chat_messages: {
        Row: {
          citations: NonNullable<Json>;
          content: string;
          created_at: string;
          id: string;
          role: string;
          session_id: string;
          user_id: string;
          visual: Json | null;
        };
        Insert: {
          citations?: NonNullable<Json>;
          content: string;
          created_at?: string;
          id?: string;
          role: string;
          session_id: string;
          user_id: string;
          visual?: Json | null;
        };
        Update: {
          citations?: NonNullable<Json>;
          content?: string;
          created_at?: string;
          id?: string;
          role?: string;
          session_id?: string;
          user_id?: string;
          visual?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "chat_messages_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "chat_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_sessions: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          selected_document_ids: string[] | null;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          selected_document_ids?: string[] | null;
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          selected_document_ids?: string[] | null;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_sessions_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      courses: {
        Row: {
          code: string | null;
          color: string;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          code?: string | null;
          color?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          code?: string | null;
          color?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      document_chunks: {
        Row: {
          chunk_index: number;
          content: string;
          course_id: string;
          created_at: string;
          document_id: string;
          fts: unknown;
          id: string;
          page_number: number;
          user_id: string;
        };
        Insert: {
          chunk_index?: number;
          content: string;
          course_id: string;
          created_at?: string;
          document_id: string;
          id?: string;
          page_number?: number;
          user_id: string;
        };
        Update: {
          chunk_index?: number;
          content?: string;
          course_id?: string;
          created_at?: string;
          document_id?: string;
          id?: string;
          page_number?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_chunks_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_chunks_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          },
        ];
      };
      documents: {
        Row: {
          category: string;
          course_id: string;
          created_at: string;
          error_message: string | null;
          file_name: string;
          file_size: number;
          gemini_file_expires_at: string | null;
          gemini_file_name: string | null;
          gemini_file_uri: string | null;
          id: string;
          is_scanned: boolean;
          page_count: number;
          status: string;
          storage_path: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          category?: string;
          course_id: string;
          created_at?: string;
          error_message?: string | null;
          file_name: string;
          file_size?: number;
          gemini_file_expires_at?: string | null;
          gemini_file_name?: string | null;
          gemini_file_uri?: string | null;
          id?: string;
          is_scanned?: boolean;
          page_count?: number;
          status?: string;
          storage_path?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          category?: string;
          course_id?: string;
          created_at?: string;
          error_message?: string | null;
          file_name?: string;
          file_size?: number;
          gemini_file_expires_at?: string | null;
          gemini_file_name?: string | null;
          gemini_file_uri?: string | null;
          id?: string;
          is_scanned?: boolean;
          page_count?: number;
          status?: string;
          storage_path?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "documents_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_attempts: {
        Row: {
          answers: NonNullable<Json>;
          completed_at: string;
          course_id: string;
          feedback: NonNullable<Json>;
          id: string;
          quiz_id: string;
          score: number;
          total_questions: number;
          user_id: string;
        };
        Insert: {
          answers?: NonNullable<Json>;
          completed_at?: string;
          course_id: string;
          feedback?: NonNullable<Json>;
          id?: string;
          quiz_id: string;
          score?: number;
          total_questions?: number;
          user_id: string;
        };
        Update: {
          answers?: NonNullable<Json>;
          completed_at?: string;
          course_id?: string;
          feedback?: NonNullable<Json>;
          id?: string;
          quiz_id?: string;
          score?: number;
          total_questions?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
        ];
      };
      quizzes: {
        Row: {
          course_id: string;
          created_at: string;
          difficulty: string;
          id: string;
          mode: string;
          past_exam_style_used: boolean;
          question_types: string[];
          questions: NonNullable<Json>;
          source_document_ids: string[];
          title: string;
          user_id: string;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          difficulty?: string;
          id?: string;
          mode?: string;
          past_exam_style_used?: boolean;
          question_types?: string[];
          questions?: NonNullable<Json>;
          source_document_ids?: string[];
          title: string;
          user_id: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          difficulty?: string;
          id?: string;
          mode?: string;
          past_exam_style_used?: boolean;
          question_types?: string[];
          questions?: NonNullable<Json>;
          source_document_ids?: string[];
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quizzes_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      study_materials: {
        Row: {
          content: string;
          course_id: string;
          created_at: string;
          id: string;
          source_document_ids: string[];
          source_scope: string;
          title: string;
          topic: string | null;
          type: string;
          user_id: string;
        };
        Insert: {
          content: string;
          course_id: string;
          created_at?: string;
          id?: string;
          source_document_ids?: string[];
          source_scope?: string;
          title: string;
          topic?: string | null;
          type: string;
          user_id: string;
        };
        Update: {
          content?: string;
          course_id?: string;
          created_at?: string;
          id?: string;
          source_document_ids?: string[];
          source_scope?: string;
          title?: string;
          topic?: string | null;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "study_materials_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      weak_spots: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          last_user_answer: string | null;
          miss_count: number;
          question: NonNullable<Json>;
          quiz_id: string | null;
          resolved: boolean;
          source_document: string | null;
          source_page: number | null;
          topic: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          last_user_answer?: string | null;
          miss_count?: number;
          question: NonNullable<Json>;
          quiz_id?: string | null;
          resolved?: boolean;
          source_document?: string | null;
          source_page?: number | null;
          topic?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          last_user_answer?: string | null;
          miss_count?: number;
          question?: NonNullable<Json>;
          quiz_id?: string | null;
          resolved?: boolean;
          source_document?: string | null;
          source_page?: number | null;
          topic?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "weak_spots_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "weak_spots_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      search_course_chunks: {
        Args: {
          filter_document_ids?: string[];
          match_count?: number;
          match_course_id: string;
          query_text: string;
        };
        Returns: {
          chunk_index: number;
          content: string;
          document_id: string;
          document_title: string;
          file_name: string;
          id: string;
          page_number: number;
          rank: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Course = Database["public"]["Tables"]["courses"]["Row"];
export type CourseDocument = Database["public"]["Tables"]["documents"]["Row"];
export type ChatSession = Database["public"]["Tables"]["chat_sessions"]["Row"];
export type ChatMessageRow = Database["public"]["Tables"]["chat_messages"]["Row"];
export type QuizRow = Database["public"]["Tables"]["quizzes"]["Row"];
export type QuizAttemptRow = Database["public"]["Tables"]["quiz_attempts"]["Row"];
export type WeakSpotRow = Database["public"]["Tables"]["weak_spots"]["Row"];
export type StudyMaterialRow = Database["public"]["Tables"]["study_materials"]["Row"];
