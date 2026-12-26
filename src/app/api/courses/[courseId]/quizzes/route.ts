import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: quizzes, error: quizErr }, { data: attempts, error: attErr }] =
    await Promise.all([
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
    ]);

  if (quizErr || attErr) {
    return NextResponse.json(
      { error: quizErr?.message ?? attErr?.message ?? "Failed to load quizzes" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    quizzes: quizzes ?? [],
    attempts: attempts ?? [],
  });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const quizId = searchParams.get("quizId");
  if (!quizId) {
    return NextResponse.json({ error: "quizId is required" }, { status: 400 });
  }

  const { error } = await supabase.from("quizzes").delete().eq("id", quizId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
