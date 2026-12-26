import { Type, type Part } from "@google/genai";
import {
  GEMINI_CHAT_MODEL,
  getGeminiClient,
  STRICT_LATEX_RULES,
} from "./client";
import { normalizeMathMarkdown } from "@/lib/markdown/normalize-math";
import type {
  QuestionType,
  QuizDifficulty,
  QuizMode,
  QuizQuestion,
} from "@/types/app";

interface GenerateQuizInput {
  courseName: string;
  mode: QuizMode;
  difficulty: QuizDifficulty;
  questionCount: number;
  questionTypes: QuestionType[];
  focusTopic?: string;
  contextBlocks: string[];
  pastExamStyleBlocks?: string[];
  fileParts?: Part[];
}

export async function generatePracticeQuiz(
  input: GenerateQuizInput
): Promise<{ title: string; questions: QuizQuestion[] }> {
  const ai = getGeminiClient();
  const hasPastExams = (input.pastExamStyleBlocks?.length ?? 0) > 0;

  const pastExamDirective = hasPastExams
    ? [
        `--- PAST EXAM STYLE & DIFFICULTY CALIBRATION ---`,
        `Below are real past exam excerpts from this university course.`,
        `Study their EXACT phrasing style, academic rigor, notation conventions, multi-part structure, and mark-scheme depth.`,
        `CRITICAL: Do NOT copy or reuse questions verbatim from these past exams. Instead, author BRAND-NEW, original questions strictly grounded in the factual COURSE MATERIAL EXCERPTS below, while matching the university's exact exam tone and difficulty.`,
        "",
        input.pastExamStyleBlocks!.join("\n\n"),
      ].join("\n")
    : "";

  const isUniExam = input.mode === "uni_exam";

  const modeInstructions = isUniExam
    ? [
        `MODE: UNIVERSITY EXAM MODE (multi-part, derivation, analytical & problem-solving questions).`,
        `- Every question MUST use type='exam_problem' and options=[].`,
        `- Craft realistic university exam questions with clear sub-parts (e.g., **(a)**, **(b)**, **(c)**) involving derivations, proofs, worked numerical/symbolic problems, or deep conceptual analysis.`,
        `- Assign realistic integer 'marks' per question (e.g., 8, 10, 12, or 15 marks) and show sub-part marks inside the question prompt like "(a) [4 marks] ...".`,
        `- Use clean Markdown and LaTeX math ($...$ inline, $$...$$ display) in 'question', 'correctAnswer', and 'explanation'.`,
        `- 'correctAnswer' MUST be a thorough, step-by-step mark-scheme model solution covering every sub-part cleanly.`,
        `- 'rubric' MUST specify concise point-by-point marking criteria (e.g., "2 marks for stating formula, 4 marks for derivation steps, 4 marks for final simplified expression & physical interpretation").`,
      ].join("\n")
    : [
        `MODE: QUICK DRILL.`,
        `Allowed question types (distribute evenly across the requested types): ${input.questionTypes
          .map((t) =>
            t === "mcq"
              ? "multiple-choice (type='mcq', exactly 4 distinct options in 'options', 'correctAnswer' must match one of the 4 options verbatim)"
              : t === "true_false"
                ? "true/false (type='true_false', options=['True', 'False'], correctAnswer must be 'True' or 'False')"
                : "short answer (type='short_answer', options=[], correctAnswer is a concise 1-3 sentence model answer)"
          )
          .join("; ")}.`,
        `- Set 'marks' to 1 and 'rubric' to "" for Quick Drill items.`,
      ].join("\n");

  const prompt = [
    `You are a senior university professor creating a practice assessment for "${input.courseName}".`,
    `Generate exactly ${input.questionCount} high-quality study questions strictly grounded in the provided COURSE MATERIAL EXCERPTS.`,
    `Difficulty level: ${input.difficulty.toUpperCase()}.`,
    modeInstructions,
    input.focusTopic
      ? `Focus specifically on these chapters, concepts, or topics: ${input.focusTopic}.`
      : "Cover diverse high-yield concepts across the provided course materials.",
    `General Rules:`,
    `1. Never invent facts, theorems, or numbers not supported by the course materials.`,
    `2. Every question MUST include 'explanation', 'sourceDocument' (exact document title from the excerpts), 'sourcePage' (integer page number, default 1), and a short 'topic' label (2-4 words).`,
    `3. Give each question a unique short id like "q1", "q2", etc.`,
    STRICT_LATEX_RULES,
    pastExamDirective,
    input.contextBlocks.length > 0
      ? `\n--- COURSE MATERIAL EXCERPTS (FACTUAL SOURCE) ---\n${input.contextBlocks.join("\n\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const contents: Part[] = [...(input.fileParts ?? []), { text: prompt }];

  const response = await ai.models.generateContent({
    model: GEMINI_CHAT_MODEL,
    contents,
    config: {
      temperature: isUniExam ? 0.35 : 0.4,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: "Concise descriptive title for this quiz or practice exam",
          },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: ["mcq", "true_false", "short_answer", "exam_problem"],
                },
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctAnswer: { type: Type.STRING },
                explanation: { type: Type.STRING },
                sourceDocument: { type: Type.STRING },
                sourcePage: { type: Type.INTEGER },
                topic: { type: Type.STRING },
                marks: { type: Type.INTEGER },
                rubric: { type: Type.STRING },
              },
              required: [
                "id",
                "type",
                "question",
                "options",
                "correctAnswer",
                "explanation",
                "sourceDocument",
                "sourcePage",
                "topic",
              ],
            },
          },
        },
        required: ["title", "questions"],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error(
      "Gemini returned an empty response while generating the quiz."
    );
  }

  const parsed = JSON.parse(rawText) as {
    title: string;
    questions: QuizQuestion[];
  };

  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Gemini did not generate any valid quiz questions.");
  }

  const normalized: QuizQuestion[] = parsed.questions.map((q, idx) => {
    const resolvedType: QuestionType = isUniExam
      ? "exam_problem"
      : q.type === "exam_problem"
        ? "short_answer"
        : q.type;

    return {
      id: q.id || `q${idx + 1}`,
      type: resolvedType,
      question: normalizeMathMarkdown(q.question),
      options:
        resolvedType === "true_false"
          ? ["True", "False"]
          : resolvedType === "mcq"
            ? (q.options ?? []).map((opt) => normalizeMathMarkdown(opt))
            : [],
      correctAnswer: normalizeMathMarkdown(q.correctAnswer),
      explanation: normalizeMathMarkdown(q.explanation),
      sourceDocument: q.sourceDocument || "Course Material",
      sourcePage:
        typeof q.sourcePage === "number" && q.sourcePage > 0 ? q.sourcePage : 1,
      topic: q.topic || "General Concept",
      marks:
        resolvedType === "exam_problem"
          ? typeof q.marks === "number" && q.marks > 0
            ? q.marks
            : 10
          : 1,
      rubric: q.rubric ? normalizeMathMarkdown(q.rubric) : undefined,
    };
  });

  return {
    title:
      parsed.title ||
      (isUniExam
        ? `${input.courseName} Practice Exam`
        : `${input.courseName} Practice Quiz`),
    questions: normalized,
  };
}

export interface ShortAnswerGradeInput {
  questionId: string;
  question: string;
  modelAnswer: string;
  rubric?: string;
  userAnswer: string;
  isExamProblem?: boolean;
}

export interface ShortAnswerGradeResult {
  questionId: string;
  isCorrect: boolean;
  score: number;
  feedback: string;
}

export async function gradeShortAnswers(
  items: ShortAnswerGradeInput[]
): Promise<Map<string, ShortAnswerGradeResult>> {
  const resultMap = new Map<string, ShortAnswerGradeResult>();
  if (items.length === 0) return resultMap;

  const ai = getGeminiClient();

  const prompt = [
    "You are grading student written responses on a university practice quiz / exam.",
    "Grade each response fairly against the modelAnswer (and rubric when provided), rewarding sound conceptual understanding, derivations, and partial progress.",
    "Score each item on a normalized scale from 0.0 to 1.0 (0.0 for blank or completely incorrect, partial values like 0.25/0.5/0.75 for partial credit, 1.0 for fully correct).",
    "Set isCorrect to true if score >= 0.7.",
    "Provide clear, specific, constructive feedback (2-3 sentences) highlighting what earned credit and what steps or points were missed.",
    "",
    JSON.stringify(items, null, 2),
  ].join("\n");

  const response = await ai.models.generateContent({
    model: GEMINI_CHAT_MODEL,
    contents: prompt,
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          grades: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionId: { type: Type.STRING },
                isCorrect: { type: Type.BOOLEAN },
                score: { type: Type.NUMBER },
                feedback: { type: Type.STRING },
              },
              required: ["questionId", "isCorrect", "score", "feedback"],
            },
          },
        },
        required: ["grades"],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{"grades":[]}') as {
    grades: ShortAnswerGradeResult[];
  };

  for (const g of parsed.grades ?? []) {
    const clampedScore = Math.max(0, Math.min(1, Number(g.score) || 0));
    resultMap.set(g.questionId, {
      questionId: g.questionId,
      isCorrect: clampedScore >= 0.7,
      score: clampedScore,
      feedback: g.feedback,
    });
  }

  return resultMap;
}
