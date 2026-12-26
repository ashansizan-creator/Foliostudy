"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Flame,
  GraduationCap,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  CourseDocument,
  QuizAttemptRow,
  QuizRow,
  WeakSpotRow,
} from "@/types/database";
import type {
  QuestionType,
  QuizDifficulty,
  QuizFeedbackItem,
  QuizMode,
  QuizQuestion,
} from "@/types/app";
import { safeFetchJson } from "@/lib/http";
import { StudyMarkdown } from "@/components/ui/StudyMarkdown";

interface CourseQuizzesPanelProps {
  courseId: string;
  documents: CourseDocument[];
  initialQuizzes: QuizRow[];
  initialAttempts: QuizAttemptRow[];
  initialWeakSpots: WeakSpotRow[];
}

type StudyCategoryFilter = "all" | "textbook" | "slides" | "notes";

export function CourseQuizzesPanel({
  courseId,
  documents,
  initialQuizzes,
  initialAttempts,
  initialWeakSpots,
}: CourseQuizzesPanelProps) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const pastExamDocs = readyDocs.filter((d) => d.category === "past_exam");
  const studyContentDocs = readyDocs.filter((d) => d.category !== "past_exam");
  const selectableDocs =
    studyContentDocs.length > 0 ? studyContentDocs : readyDocs;

  const [quizzes, setQuizzes] = useState<QuizRow[]>(initialQuizzes);
  const [attempts, setAttempts] = useState<QuizAttemptRow[]>(initialAttempts);
  const [weakSpots, setWeakSpots] = useState<WeakSpotRow[]>(initialWeakSpots);
  const [showWeakSpotList, setShowWeakSpotList] = useState(false);
  const [drillingWeakSpots, setDrillingWeakSpots] = useState(false);

  // Generator state
  const [mode, setMode] = useState<QuizMode>("quick_drill");
  const [categoryFilter, setCategoryFilter] =
    useState<StudyCategoryFilter>("all");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("medium");
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>([
    "mcq",
    "true_false",
  ]);
  const [focusTopic, setFocusTopic] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Runner & Results state
  const [activeQuiz, setActiveQuiz] = useState<QuizRow | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [activeResult, setActiveResult] = useState<{
    quiz: QuizRow;
    attempt: QuizAttemptRow;
    feedback: QuizFeedbackItem[];
  } | null>(null);

  function switchMode(nextMode: QuizMode) {
    setMode(nextMode);
    if (nextMode === "uni_exam") {
      setQuestionCount(3);
      setDifficulty("hard");
    } else {
      setQuestionCount(5);
      setDifficulty("medium");
    }
  }

  function toggleDoc(id: string) {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleType(t: QuestionType) {
    setQuestionTypes((prev) => {
      if (prev.includes(t)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== t);
      }
      return [...prev, t];
    });
  }

  async function refreshWeakSpots() {
    try {
      const data = await safeFetchJson<{ weakSpots: WeakSpotRow[] }>(
        `/api/courses/${courseId}/weak-spots`
      );
      setWeakSpots(data.weakSpots ?? []);
    } catch {
      // Keep current list
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);

    try {
      const data = await safeFetchJson<{ quiz: QuizRow }>(
        `/api/courses/${courseId}/quizzes/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            categoryFilter,
            documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
            questionCount,
            difficulty,
            questionTypes:
              mode === "uni_exam" ? ["exam_problem"] : questionTypes,
            focusTopic: focusTopic.trim() || undefined,
          }),
        }
      );

      const created: QuizRow = data.quiz;
      setQuizzes((prev) => [created, ...prev]);
      setActiveQuiz(created);
      setAnswers({});
      setActiveResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate quiz");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDrillWeakSpots() {
    setError(null);
    setDrillingWeakSpots(true);
    try {
      const data = await safeFetchJson<{ quiz: QuizRow }>(
        `/api/courses/${courseId}/weak-spots`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ limit: 10 }),
        }
      );
      const created = data.quiz;
      setQuizzes((prev) => [created, ...prev]);
      setActiveQuiz(created);
      setAnswers({});
      setActiveResult(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to launch weak spots drill"
      );
    } finally {
      setDrillingWeakSpots(false);
    }
  }

  async function handleResolveWeakSpot(id: string) {
    setWeakSpots((prev) => prev.filter((w) => w.id !== id));
    try {
      await safeFetchJson(`/api/courses/${courseId}/weak-spots`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, resolved: true }),
      });
    } catch {
      await refreshWeakSpots();
    }
  }

  async function handleSubmitQuiz() {
    if (!activeQuiz) return;
    setSubmitting(true);
    setError(null);

    try {
      const data = await safeFetchJson<{
        attempt: QuizAttemptRow;
        feedback?: QuizFeedbackItem[];
      }>(`/api/quizzes/${activeQuiz.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });

      const attempt: QuizAttemptRow = data.attempt;
      const feedback: QuizFeedbackItem[] = data.feedback ?? [];
      setAttempts((prev) => [attempt, ...prev]);
      setActiveResult({ quiz: activeQuiz, attempt, feedback });
      setActiveQuiz(null);
      await refreshWeakSpots();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit quiz");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteQuiz(quizId: string) {
    const res = await fetch(
      `/api/courses/${courseId}/quizzes?quizId=${quizId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
      setAttempts((prev) => prev.filter((a) => a.quiz_id !== quizId));
    }
  }

  // ---- VIEW 1: RESULTS SCREEN ----
  if (activeResult) {
    const { quiz, attempt, feedback } = activeResult;
    const questions = (quiz.questions as unknown as QuizQuestion[]) ?? [];
    const pct =
      attempt.total_questions > 0
        ? Math.round((Number(attempt.score) / attempt.total_questions) * 100)
        : 0;
    const missedTopics = Array.from(
      new Set(feedback.filter((f) => !f.isCorrect).map((f) => f.topic))
    );
    const missedCount = feedback.filter((f) => !f.isCorrect).length;

    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveResult(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Quizzes</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setActiveQuiz(quiz);
                setAnswers({});
                setActiveResult(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retake</span>
            </button>

            {missedTopics.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFocusTopic(missedTopics.slice(0, 4).join(", "));
                  setActiveResult(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
              >
                <Target className="w-3.5 h-3.5" />
                <span>Practice Missed Topics</span>
              </button>
            )}
          </div>
        </div>

        {/* Score Banner */}
        <div className="rounded-2xl bg-white border border-stone-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                {quiz.mode === "uni_exam" ? "Uni Exam Results" : "Quiz Results"}
              </span>
              {quiz.past_exam_style_used && (
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  Past-Exam Calibrated
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-zinc-900 mt-1 break-words">
              {quiz.title}
            </h2>
            {missedCount > 0 ? (
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                {missedCount} missed question{missedCount === 1 ? "" : "s"} saved to{" "}
                <span className="font-semibold text-amber-700">Weak Spots</span> ·{" "}
                Focus areas: {missedTopics.join(" · ")}
              </p>
            ) : (
              <p className="text-xs text-emerald-700 font-medium mt-1">
                Outstanding! You mastered every question in this assessment.
              </p>
            )}
          </div>
          <div className="flex items-center sm:justify-end">
            <div className="sm:text-right">
              <p className="text-3xl font-bold text-zinc-900 tabular-nums">
                {pct}%
              </p>
              <p className="text-xs text-zinc-500">
                {Number(attempt.score)} / {attempt.total_questions} points
              </p>
            </div>
          </div>
        </div>

        {/* Question-by-Question Review (Mobile-first vertical stack) */}
        <div className="space-y-4">
          {questions.map((q, idx) => {
            const fb = feedback.find((f) => f.questionId === q.id);
            const correct = fb?.isCorrect ?? false;
            const isExamProblem = q.type === "exam_problem";

            return (
              <div
                key={q.id}
                className={`rounded-2xl bg-white border p-4 sm:p-5 space-y-3.5 ${
                  correct ? "border-emerald-200" : "border-rose-200"
                }`}
              >
                {/* Stacked Metadata Header */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    {correct ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                    )}
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Question {idx + 1} · {q.topic}
                    </span>
                    {isExamProblem && q.marks && (
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        {Math.round((fb?.score ?? 0) * q.marks)} / {q.marks} marks
                      </span>
                    )}
                  </div>

                  <span
                    title={`${q.sourceDocument}${q.sourcePage ? `, p. ${q.sourcePage}` : ""}`}
                    className="inline-flex items-center gap-1.5 self-start sm:self-auto max-w-full sm:max-w-[260px] rounded-full bg-stone-100 border border-stone-200/80 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600"
                  >
                    <BookOpen className="w-3 h-3 shrink-0 text-indigo-600" />
                    <span className="truncate">{q.sourceDocument}</span>
                    {q.sourcePage && (
                      <span className="shrink-0 font-semibold text-indigo-700">
                        p. {q.sourcePage}
                      </span>
                    )}
                  </span>
                </div>

                {/* Full-width Question Text */}
                <div className="w-full text-[15px] font-semibold text-zinc-900">
                  <StudyMarkdown content={q.question} />
                </div>

                {/* Full-width Answer Boxes */}
                <div
                  className={`grid grid-cols-1 ${
                    isExamProblem ? "" : "sm:grid-cols-2"
                  } gap-3 text-sm`}
                >
                  <div className="rounded-xl bg-stone-50 border border-stone-200/70 p-3.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 block mb-1">
                      Your Answer
                    </span>
                    <p className="text-zinc-900 whitespace-pre-wrap leading-relaxed break-words">
                      {fb?.userAnswer || (
                        <em className="text-zinc-400">Skipped / No answer</em>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 block mb-1.5">
                      {isExamProblem
                        ? "Mark-Scheme Model Solution"
                        : "Correct / Model Answer"}
                    </span>
                    <StudyMarkdown
                      content={q.correctAnswer}
                      className="text-emerald-950"
                    />
                  </div>
                </div>

                {q.rubric && (
                  <div className="rounded-xl bg-indigo-50/60 border border-indigo-200/70 p-3 text-xs text-indigo-950 leading-relaxed">
                    <span className="font-semibold text-indigo-800">
                      Mark Scheme Criteria:{" "}
                    </span>
                    {q.rubric}
                  </div>
                )}

                {fb?.feedback && (
                  <p className="text-sm font-medium text-zinc-800 leading-relaxed">
                    {fb.feedback}
                  </p>
                )}
                <div className="text-sm text-zinc-600 leading-relaxed">
                  <span className="font-semibold text-zinc-800">
                    Explanation:{" "}
                  </span>
                  <StudyMarkdown content={q.explanation} className="inline" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---- VIEW 2: ACTIVE QUIZ RUNNER ----
  if (activeQuiz) {
    const questions = (activeQuiz.questions as unknown as QuizQuestion[]) ?? [];
    const answeredCount = questions.filter(
      (q) => (answers[q.id] ?? "").trim().length > 0
    ).length;
    const totalMarks = questions.reduce((sum, q) => sum + (q.marks ?? 1), 0);

    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveQuiz(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Exit Quiz</span>
          </button>
          <span className="text-xs font-medium text-zinc-500">
            Answered {answeredCount} of {questions.length}
          </span>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5">
          <div className="mb-3 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  activeQuiz.mode === "uni_exam"
                    ? "bg-indigo-100 text-indigo-800"
                    : "bg-stone-100 text-zinc-700"
                }`}
              >
                {activeQuiz.mode === "uni_exam" ? "Uni Exam Mode" : "Quick Drill"}
              </span>
              {activeQuiz.past_exam_style_used && (
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Past-Exam Calibrated
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 break-words">
              {activeQuiz.title}
            </h2>
            <p className="text-xs text-zinc-500 capitalize">
              Difficulty: {activeQuiz.difficulty} · {questions.length} question
              {questions.length === 1 ? "" : "s"}
              {activeQuiz.mode === "uni_exam" ? ` · ${totalMarks} total marks` : ""}
            </p>
          </div>
          <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{
                width: `${
                  questions.length > 0
                    ? Math.round((answeredCount / questions.length) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {questions.map((q, idx) => {
            const isExamProblem = q.type === "exam_problem";
            return (
              <div
                key={q.id}
                className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                      Question {idx + 1} ·{" "}
                      {isExamProblem
                        ? "Exam Problem"
                        : q.type === "mcq"
                          ? "Multiple Choice"
                          : q.type === "true_false"
                            ? "True / False"
                            : "Short Answer"}
                    </span>
                    {isExamProblem && q.marks && (
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        {q.marks} marks
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-zinc-500">{q.topic}</span>
                </div>

                <div className="w-full text-[15px] font-medium text-zinc-900">
                  <StudyMarkdown content={q.question} />
                </div>

                {q.type === "short_answer" || isExamProblem ? (
                  <textarea
                    rows={isExamProblem ? 6 : 3}
                    value={answers[q.id] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder={
                      isExamProblem
                        ? "Write your full derivation, reasoning, and sub-part answers (a), (b), (c)..."
                        : "Write your concise explanation here..."
                    }
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-3 text-base sm:text-sm leading-relaxed focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                ) : (
                  <div className="space-y-2.5">
                    {(q.options ?? []).map((opt) => {
                      const selected = answers[q.id] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                          }
                          className={`w-full text-left rounded-xl border px-4 py-3 text-[15px] sm:text-sm leading-snug transition-all cursor-pointer ${
                            selected
                              ? "border-indigo-600 bg-indigo-50 text-indigo-900 font-medium ring-1 ring-indigo-600"
                              : "border-stone-200 bg-white text-zinc-700 hover:bg-stone-50"
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmitQuiz}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Grading Against Mark Scheme...</span>
              </>
            ) : (
              <>
                <ClipboardCheck className="w-4 h-4" />
                <span>Submit &amp; Grade</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // ---- VIEW 3: GENERATOR + WEAK SPOTS + SAVED QUIZZES ----
  return (
    <div className="space-y-6">
      {/* Weak Spots Banner */}
      {weakSpots.length > 0 && (
        <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  {weakSpots.length} Weak Spot
                  {weakSpots.length === 1 ? "" : "s"} Ready to Master
                </h3>
                <p className="text-xs text-amber-800/90 mt-0.5 leading-relaxed">
                  Questions you missed or skipped are saved automatically. Answer them correctly in a drill to clear them.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowWeakSpotList((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-50 cursor-pointer"
              >
                <span>{showWeakSpotList ? "Hide List" : "Inspect"}</span>
                {showWeakSpotList ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={drillingWeakSpots}
                onClick={handleDrillWeakSpots}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
              >
                {drillingWeakSpots ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Target className="w-3.5 h-3.5" />
                )}
                <span>Drill Weak Spots ({Math.min(10, weakSpots.length)})</span>
              </button>
            </div>
          </div>

          {showWeakSpotList && (
            <div className="pt-2 border-t border-amber-200/80 space-y-2">
              {weakSpots.slice(0, 12).map((spot) => {
                const q = spot.question as unknown as QuizQuestion;
                return (
                  <div
                    key={spot.id}
                    className="rounded-xl bg-white border border-amber-200/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-amber-800 font-semibold">
                        <span>{spot.topic}</span>
                        <span>·</span>
                        <span>
                          Missed {spot.miss_count} time
                          {spot.miss_count === 1 ? "" : "s"}
                        </span>
                        {spot.source_document && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-[180px] text-zinc-500 font-normal">
                              {spot.source_document}
                              {spot.source_page ? `, p. ${spot.source_page}` : ""}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-zinc-800 mt-1 line-clamp-2">
                        {q.question}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResolveWeakSpot(spot.id)}
                      className="inline-flex items-center gap-1 self-start sm:self-center shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Mastered</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Quiz Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 rounded-2xl bg-white border border-stone-200/90 p-4 sm:p-5 space-y-5 h-fit"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2 text-indigo-600">
                <Sparkles className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Exam &amp; Quiz Builder
                </span>
              </div>
              {pastExamDocs.length > 0 && (
                <span
                  title={`Using ${pastExamDocs.length} Past Exam PDF(s) to match your university's phrasing and rigor`}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                >
                  <Award className="w-3 h-3" />
                  <span>Past-Exam Calibrated</span>
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-zinc-900">
              Generate Practice Assessment
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
              {pastExamDocs.length > 0
                ? `Facts come from your textbooks/slides/notes while ${pastExamDocs.length} Past Exam PDF${pastExamDocs.length === 1 ? "" : "s"} calibrate university rigor & phrasing.`
                : "Upload a Past Exam PDF in the PDFs tab to automatically calibrate questions to your university's style."}
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Mode Toggle: Quick Drill vs Uni Exam Mode */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
              Assessment Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchMode("quick_drill")}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  mode === "quick_drill"
                    ? "bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500"
                    : "bg-white border-stone-200 hover:bg-stone-50"
                }`}
              >
                <span className="block text-xs font-bold text-zinc-900">
                  Quick Drill
                </span>
                <span className="block text-[11px] text-zinc-500 mt-0.5">
                  MCQ, True/False &amp; Short Answer
                </span>
              </button>
              <button
                type="button"
                onClick={() => switchMode("uni_exam")}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  mode === "uni_exam"
                    ? "bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500"
                    : "bg-white border-stone-200 hover:bg-stone-50"
                }`}
              >
                <span className="block text-xs font-bold text-zinc-900">
                  Uni Exam Mode
                </span>
                <span className="block text-[11px] text-zinc-500 mt-0.5">
                  Multi-part derivations &amp; problems
                </span>
              </button>
            </div>
          </div>

          {/* Scope: Category Filter + Specific PDFs */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Source Material Scope
            </label>

            {readyDocs.length === 0 ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                Upload at least one PDF in the PDFs tab to generate quizzes.
              </p>
            ) : (
              <>
                {/* Category Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { value: "all", label: "All Study Docs" },
                      { value: "textbook", label: "Textbooks" },
                      { value: "slides", label: "Slides" },
                      { value: "notes", label: "Notes" },
                    ] as const
                  ).map((cat) => {
                    const active =
                      selectedDocIds.length === 0 &&
                      categoryFilter === cat.value;
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => {
                          setSelectedDocIds([]);
                          setCategoryFilter(cat.value);
                        }}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          active
                            ? "bg-indigo-600 text-white"
                            : "bg-stone-100 text-zinc-600 hover:bg-stone-200"
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                {/* Individual PDF Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {selectableDocs.map((doc) => {
                    const active = selectedDocIds.includes(doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => toggleDoc(doc.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium max-w-[190px] cursor-pointer ${
                          active
                            ? "bg-indigo-100 text-indigo-800 border border-indigo-300"
                            : "bg-stone-50 border border-stone-200 text-zinc-600 hover:bg-stone-100"
                        }`}
                      >
                        <FileText className="w-3 h-3 shrink-0" />
                        <span className="truncate">{doc.title}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Question Count & Difficulty */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                Questions
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(mode === "uni_exam" ? [3, 5, 8] : [5, 10, 15]).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setQuestionCount(n)}
                    className={`rounded-xl py-2 text-xs font-semibold border cursor-pointer ${
                      questionCount === n
                        ? "bg-indigo-50 border-indigo-500 text-indigo-700"
                        : "bg-white border-stone-200 text-zinc-600 hover:bg-stone-50"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                Difficulty
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(["easy", "medium", "hard"] as QuizDifficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`rounded-xl py-2 text-xs font-semibold capitalize border cursor-pointer ${
                      difficulty === d
                        ? "bg-indigo-50 border-indigo-500 text-indigo-700"
                        : "bg-white border-stone-200 text-zinc-600 hover:bg-stone-50"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Question Types (Quick Drill only) */}
          {mode === "quick_drill" && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                Question Formats
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "mcq", label: "Multiple Choice" },
                    { id: "true_false", label: "True / False" },
                    { id: "short_answer", label: "Short Answer" },
                  ] as const
                ).map((item) => {
                  const checked = questionTypes.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleType(item.id)}
                      className={`rounded-xl px-2 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                        checked
                          ? "bg-indigo-50 border-indigo-500 text-indigo-700"
                          : "bg-white border-stone-200 text-zinc-600 hover:bg-stone-50"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Topic / Chapter Input */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
              Chapter / Concept Focus{" "}
              <span className="text-zinc-400 normal-case">(optional)</span>
            </label>
            <input
              type="text"
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              placeholder="e.g., Chapter 4 Fourier Series, LTI Stability"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={generating || readyDocs.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {mode === "uni_exam"
                    ? "Crafting Uni Exam..."
                    : "Generating Quiz..."}
                </span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>
                  {mode === "uni_exam"
                    ? "Generate Uni Exam"
                    : "Generate Quick Drill"}
                </span>
              </>
            )}
          </button>
        </form>

        {/* Right: Saved Quizzes & Attempt History */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900">
              Saved Practice Assessments ({quizzes.length})
            </h3>
          </div>

          {quizzes.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-10 text-center">
              <GraduationCap className="w-8 h-8 text-zinc-300 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-zinc-700">
                No practice quizzes or exams yet
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Try Quick Drill for fast recall or Uni Exam Mode for full multi-part derivations.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {quizzes.map((quiz) => {
                const qs = (quiz.questions as unknown as QuizQuestion[]) ?? [];
                const quizAttempts = attempts.filter(
                  (a) => a.quiz_id === quiz.id
                );
                const latest = quizAttempts[0];
                const latestPct =
                  latest && latest.total_questions > 0
                    ? Math.round(
                        (Number(latest.score) / latest.total_questions) * 100
                      )
                    : null;

                return (
                  <div
                    key={quiz.id}
                    className="rounded-2xl bg-white border border-stone-200/90 p-4 hover:border-stone-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              quiz.mode === "uni_exam"
                                ? "bg-indigo-100 text-indigo-800"
                                : "bg-stone-100 text-zinc-600"
                            }`}
                          >
                            {quiz.mode === "uni_exam"
                              ? "Uni Exam"
                              : "Quick Drill"}
                          </span>
                          {quiz.past_exam_style_used && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Past-Exam Style
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-semibold text-zinc-900 break-words">
                          {quiz.title}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 mt-1">
                          <span>{qs.length} questions</span>
                          <span>·</span>
                          <span className="capitalize">{quiz.difficulty}</span>
                          {latestPct !== null && (
                            <>
                              <span>·</span>
                              <span
                                className={`font-semibold ${
                                  latestPct >= 80
                                    ? "text-emerald-700"
                                    : latestPct >= 50
                                      ? "text-amber-700"
                                      : "text-rose-600"
                                }`}
                              >
                                Last score: {latestPct}%
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteQuiz(quiz.id)}
                        title="Delete quiz"
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-3.5 pt-3 border-t border-stone-100 flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuiz(quiz);
                          setAnswers({});
                          setActiveResult(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{latest ? "Retake" : "Start"}</span>
                      </button>

                      {latest && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveResult({
                              quiz,
                              attempt: latest,
                              feedback:
                                (latest.feedback as unknown as QuizFeedbackItem[]) ??
                                [],
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <span>Review Last Attempt</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
