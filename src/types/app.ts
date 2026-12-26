export interface ChatCitation {
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  excerpt: string;
  similarity?: number;
}

export interface ConceptVisual {
  format: "mermaid" | "svg";
  title: string;
  code: string;
  caption: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  citations: ChatCitation[];
  visual?: ConceptVisual | null;
  created_at: string;
}

export type QuizDifficulty = "easy" | "medium" | "hard";
export type QuizMode = "quick_drill" | "uni_exam";
export type QuestionType = "mcq" | "true_false" | "short_answer" | "exam_problem";
export type StudyMaterialType = "summary" | "formula_sheet";

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  sourceDocument: string;
  sourcePage?: number;
  topic: string;
  marks?: number;
  rubric?: string;
}

export interface QuizFeedbackItem {
  questionId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  score: number; // 0 to 1
  feedback: string;
  explanation: string;
  topic: string;
  sourceDocument: string;
  sourcePage?: number;
}

export interface CourseWithCounts {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  color: string;
  created_at: string;
  updated_at: string;
  documentCount: number;
  quizCount: number;
  averageScore: number | null;
}

export type DocumentCategory = "textbook" | "slides" | "past_exam" | "notes";

export const DOCUMENT_CATEGORIES: {
  value: DocumentCategory;
  label: string;
  pluralLabel: string;
  badgeClass: string;
}[] = [
  {
    value: "textbook",
    label: "Textbook",
    pluralLabel: "Textbooks",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  {
    value: "slides",
    label: "Slides",
    pluralLabel: "Slides",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    value: "past_exam",
    label: "Past Exam",
    pluralLabel: "Past Exams",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  {
    value: "notes",
    label: "Notes",
    pluralLabel: "Notes",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
];

export function getCategoryMeta(category?: string | null) {
  return (
    DOCUMENT_CATEGORIES.find((c) => c.value === category) ??
    DOCUMENT_CATEGORIES[0]
  );
}

export const COURSE_COLORS = [
  { name: "Indigo", value: "#4f46e5" },
  { name: "Emerald", value: "#059669" },
  { name: "Amber", value: "#d97706" },
  { name: "Rose", value: "#e11d48" },
  { name: "Sky", value: "#0284c7" },
  { name: "Violet", value: "#7c3aed" },
  { name: "Teal", value: "#0d9488" },
  { name: "Slate", value: "#475569" },
] as const;
