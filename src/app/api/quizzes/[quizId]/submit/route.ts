import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { gradeShortAnswers } from "@/lib/gemini/quizzes";
import type { QuizFeedbackItem, QuizQuestion } from "@/types/app";
import type { Json } from "@/types/database";

const submitSchema = z.object({
  answers: z.record(z.string(), z.string()),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  try {
    const { quizId } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid answers payload" },
        { status: 400 }
      );
    }

    const { data: quiz, error: quizErr } = await supabase
      .from("quizzes")
      .select("*")
      .eq("id", quizId)
      .single();

    if (quizErr || !quiz) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
    }

    const questions = (quiz.questions as unknown as QuizQuestion[]) ?? [];
    const answers = parsed.data.answers;

    // Collect written items (short_answer + exam_problem) for AI mark-scheme grading
    const writtenItems = questions
      .filter((q) => q.type === "short_answer" || q.type === "exam_problem")
      .map((q) => ({
        questionId: q.id,
        question: q.question,
        modelAnswer: q.correctAnswer,
        rubric: q.rubric,
        userAnswer: (answers[q.id] ?? "").trim(),
        isExamProblem: q.type === "exam_problem",
      }));

    let aiGrades = new Map<
      string,
      { questionId: string; isCorrect: boolean; score: number; feedback: string }
    >();

    try {
      if (writtenItems.length > 0) {
        aiGrades = await gradeShortAnswers(writtenItems);
      }
    } catch {
      for (const item of writtenItems) {
        const answered = item.userAnswer.length > 0;
        aiGrades.set(item.questionId, {
          questionId: item.questionId,
          isCorrect: false,
          score: 0,
          feedback: answered
            ? "Automatic AI grading was unavailable. Compare your solution against the mark scheme below."
            : "No answer provided.",
        });
      }
    }

    const feedback: QuizFeedbackItem[] = [];
    let totalScore = 0;

    for (const q of questions) {
      const userAnswer = (answers[q.id] ?? "").trim();

      if (q.type === "short_answer" || q.type === "exam_problem") {
        const grade = aiGrades.get(q.id);
        const score = grade?.score ?? 0;
        totalScore += score;
        feedback.push({
          questionId: q.id,
          userAnswer,
          correctAnswer: q.correctAnswer,
          isCorrect: grade?.isCorrect ?? false,
          score,
          feedback:
            grade?.feedback ??
            (userAnswer
              ? "Compare your solution against the model answer below."
              : "Skipped — no answer provided."),
          explanation: q.explanation,
          topic: q.topic,
          sourceDocument: q.sourceDocument,
          sourcePage: q.sourcePage,
        });
      } else {
        const isCorrect =
          userAnswer.toLowerCase() === q.correctAnswer.trim().toLowerCase();
        const score = isCorrect ? 1 : 0;
        totalScore += score;
        feedback.push({
          questionId: q.id,
          userAnswer,
          correctAnswer: q.correctAnswer,
          isCorrect,
          score,
          feedback: isCorrect
            ? "Correct!"
            : userAnswer
              ? `Incorrect. The right answer is "${q.correctAnswer}".`
              : `Skipped. The right answer is "${q.correctAnswer}".`,
          explanation: q.explanation,
          topic: q.topic,
          sourceDocument: q.sourceDocument,
          sourcePage: q.sourcePage,
        });
      }
    }

    const roundedScore = Number(totalScore.toFixed(2));

    const { data: attempt, error: saveErr } = await supabase
      .from("quiz_attempts")
      .insert({
        quiz_id: quiz.id,
        course_id: quiz.course_id,
        user_id: user.id,
        answers: answers as unknown as NonNullable<Json>,
        score: roundedScore,
        total_questions: questions.length,
        feedback: feedback as unknown as NonNullable<Json>,
      })
      .select()
      .single();

    if (saveErr || !attempt) {
      return NextResponse.json(
        { error: saveErr?.message ?? "Failed to record quiz attempt" },
        { status: 500 }
      );
    }

    // Sync weak_spots: record missed/skipped questions, resolve mastered ones
    let weakSpotsSaved = 0;
    try {
      const { data: existingSpots } = await supabase
        .from("weak_spots")
        .select("id, question, miss_count")
        .eq("course_id", quiz.course_id)
        .eq("resolved", false);

      const spotByPrompt = new Map<
        string,
        { id: string; miss_count: number }
      >();
      for (const s of existingSpots ?? []) {
        const qObj = s.question as unknown as QuizQuestion | null;
        if (qObj?.question) {
          spotByPrompt.set(qObj.question.trim().toLowerCase(), {
            id: s.id,
            miss_count: s.miss_count,
          });
        }
      }

      const toInsert: {
        course_id: string;
        user_id: string;
        quiz_id: string;
        question: NonNullable<Json>;
        topic: string;
        source_document: string | null;
        source_page: number | null;
        last_user_answer: string | null;
      }[] = [];

      const resolvedIds: string[] = [];

      for (const q of questions) {
        const fb = feedback.find((f) => f.questionId === q.id);
        const key = q.question.trim().toLowerCase();
        const existing = spotByPrompt.get(key);

        if (!fb?.isCorrect) {
          weakSpotsSaved += 1;
          if (existing) {
            await supabase
              .from("weak_spots")
              .update({
                miss_count: existing.miss_count + 1,
                last_user_answer: fb?.userAnswer || null,
              })
              .eq("id", existing.id);
          } else {
            toInsert.push({
              course_id: quiz.course_id,
              user_id: user.id,
              quiz_id: quiz.id,
              question: q as unknown as NonNullable<Json>,
              topic: q.topic || "General Concept",
              source_document: q.sourceDocument || null,
              source_page: q.sourcePage ?? null,
              last_user_answer: fb?.userAnswer || null,
            });
          }
        } else if (existing) {
          resolvedIds.push(existing.id);
        }
      }

      if (toInsert.length > 0) {
        await supabase.from("weak_spots").insert(toInsert);
      }

      if (resolvedIds.length > 0) {
        await supabase
          .from("weak_spots")
          .update({ resolved: true })
          .in("id", resolvedIds);
      }
    } catch {
      // Do not fail quiz submission if weak-spot bookkeeping encounters an issue
    }

    return NextResponse.json(
      { attempt, feedback, weakSpotsSaved },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to submit quiz.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
