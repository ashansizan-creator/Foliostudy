# FolioStudy — Personal AI Study Workspace

A personal AI study web app built with **Next.js (App Router)**, **Google Gemini API (`@google/genai`)**, and **Supabase (Auth, Postgres + `pgvector`, Storage)**.

## Features

- **Course Folders**: Organize subjects with custom course codes, descriptions, and folder colors.
- **PDF Upload & Full-Text Indexing**:
  - Client-side PDF extraction using `pdfjs-dist` (supports textbooks up to 500 MB without uploading raw PDFs).
  - Chunked batch indexing directly into Supabase Postgres Full-Text Search (`tsvector` + GIN index) — zero embedding API rate limits.
- **Grounded Course Chat**:
  - Scope chat to an entire course folder or specific selected PDFs.
  - Streaming answers powered by `gemini-3.5-flash-lite` with Markdown + KaTeX math rendering.
  - Expandable source references showing document title, page number, and quoted excerpts.
  - Persistent chat threads per course.
- **Practice Quiz Generator & Runner**:
  - Generate quizzes with configurable PDF sources, question count (5/10/15), difficulty (`Easy`, `Medium`, `Hard`), question formats (`Multiple Choice`, `True/False`, `Short Answer`), and optional focus topic.
  - Deterministic grading for MCQ & True/False plus Gemini-assisted grading and feedback for Short Answer responses.
  - Saved quiz history, score tracking, explanations with PDF page citations, and one-click **"Practice Missed Topics"**.
- **Privacy & Security**: Supabase Email/Password authentication with Row-Level Security (RLS) across all database tables and Storage folders.

## Getting Started

1. **Add your Gemini API Key** to `.env.local` (Supabase URL and publishable key are already configured):

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://nlwyxvduknszdyvkrfzk.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
   GEMINI_API_KEY=your-google-ai-studio-api-key
   ```

   Get a key from [Google AI Studio](https://aistudio.google.com/apikey).

2. **Start the development server**:

   ```bash
   npm run dev
   ```

3. Open [http://localhost:3000](http://localhost:3000), create your personal account on `/signup`, create a course folder, and upload your PDFs!
