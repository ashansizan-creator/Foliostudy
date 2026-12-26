import { createClient } from "@/lib/supabase/server";
import { CoursesDashboard } from "@/components/courses/CoursesDashboard";
import type { CourseWithCounts } from "@/types/app";

export default async function HomePage() {
  const supabase = await createClient();

  const [
    { data: courses },
    { data: documents },
    { data: quizzes },
    { data: attempts },
  ] = await Promise.all([
    supabase
      .from("courses")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase.from("documents").select("id, course_id"),
    supabase.from("quizzes").select("id, course_id"),
    supabase
      .from("quiz_attempts")
      .select("course_id, score, total_questions"),
  ]);

  const docCountByCourse = new Map<string, number>();
  for (const d of documents ?? []) {
    docCountByCourse.set(d.course_id, (docCountByCourse.get(d.course_id) ?? 0) + 1);
  }

  const quizCountByCourse = new Map<string, number>();
  for (const q of quizzes ?? []) {
    quizCountByCourse.set(
      q.course_id,
      (quizCountByCourse.get(q.course_id) ?? 0) + 1
    );
  }

  const scorePctByCourse = new Map<string, number[]>();
  const allPcts: number[] = [];

  for (const a of attempts ?? []) {
    if (a.total_questions > 0) {
      const pct = (Number(a.score) / a.total_questions) * 100;
      allPcts.push(pct);
      const list = scorePctByCourse.get(a.course_id) ?? [];
      list.push(pct);
      scorePctByCourse.set(a.course_id, list);
    }
  }

  const enriched: CourseWithCounts[] = (courses ?? []).map((c) => {
    const pcts = scorePctByCourse.get(c.id) ?? [];
    const avg =
      pcts.length > 0
        ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length)
        : null;

    return {
      ...c,
      documentCount: docCountByCourse.get(c.id) ?? 0,
      quizCount: quizCountByCourse.get(c.id) ?? 0,
      averageScore: avg,
    };
  });

  const overallAverageScore =
    allPcts.length > 0
      ? Math.round(allPcts.reduce((s, v) => s + v, 0) / allPcts.length)
      : null;

  return (
    <CoursesDashboard
      courses={enriched}
      totalDocuments={documents?.length ?? 0}
      totalAttempts={attempts?.length ?? 0}
      overallAverageScore={overallAverageScore}
    />
  );
}
