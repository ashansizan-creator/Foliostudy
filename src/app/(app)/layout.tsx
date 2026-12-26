import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  CourseSidebar,
  type SidebarCourse,
} from "@/components/sidebar/CourseSidebar";

export default async function AppShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: courses }, { data: docs }] = await Promise.all([
    supabase
      .from("courses")
      .select("id, name, code, color")
      .order("updated_at", { ascending: false }),
    supabase.from("documents").select("course_id"),
  ]);

  const countByCourse = new Map<string, number>();
  for (const d of docs ?? []) {
    countByCourse.set(d.course_id, (countByCourse.get(d.course_id) ?? 0) + 1);
  }

  const sidebarCourses: SidebarCourse[] = (courses ?? []).map((c) => ({
    ...c,
    documentCount: countByCourse.get(c.id) ?? 0,
  }));

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <CourseSidebar
        userEmail={user.email ?? "Student"}
        courses={sidebarCourses}
      />
      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
