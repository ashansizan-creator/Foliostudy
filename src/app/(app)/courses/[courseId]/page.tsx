import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CourseWorkspace } from "@/components/courses/CourseWorkspace";

export default async function CoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const supabase = await createClient();

  const { data: course, error } = await supabase
    .from("courses")
    .select("*")
    .eq("id", courseId)
    .single();

  if (error || !course) {
    notFound();
  }

  const [
    { data: documents },
    { data: sessions },
    { data: quizzes },
    { data: attempts },
    { data: weakSpots },
    { data: studyMaterials },
  ] = await Promise.all([
    supabase
      .from("documents")
      .select("*")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false }),
    supabase
      .from("chat_sessions")
      .select("*")
      .eq("course_id", courseId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("quizzes")
      .select("*")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false }),
    supabase
      .from("quiz_attempts")
      .select("*")
      .eq("course_id", courseId)
      .order("completed_at", { ascending: false }),
    supabase
      .from("weak_spots")
      .select("*")
      .eq("course_id", courseId)
      .eq("resolved", false)
      .order("miss_count", { ascending: false })
      .order("updated_at", { ascending: false }),
    supabase
      .from("study_materials")
      .select("*")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <CourseWorkspace
      course={course}
      initialDocuments={documents ?? []}
      initialSessions={sessions ?? []}
      initialQuizzes={quizzes ?? []}
      initialAttempts={attempts ?? []}
      initialWeakSpots={weakSpots ?? []}
      initialStudyMaterials={studyMaterials ?? []}
    />
  );
}
