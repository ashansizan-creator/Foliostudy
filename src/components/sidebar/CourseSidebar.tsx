"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Folder,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CreateCourseModal } from "@/components/courses/CreateCourseModal";

export interface SidebarCourse {
  id: string;
  name: string;
  code: string | null;
  color: string;
  documentCount: number;
}

interface CourseSidebarProps {
  userEmail: string;
  courses: SidebarCourse[];
}

export function CourseSidebar({ userEmail, courses }: CourseSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-stone-200/90">
      <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5"
        >
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="font-bold text-base tracking-tight text-zinc-900">
            FolioStudy
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1 text-zinc-400 hover:bg-stone-100"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-3">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
            pathname === "/"
              ? "bg-indigo-50 text-indigo-700"
              : "text-zinc-600 hover:bg-stone-100 hover:text-zinc-900"
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>All Courses</span>
        </Link>
      </div>

      <div className="px-4 pt-2 pb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Course Folders
        </span>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          title="New course folder"
          className="rounded-lg p-1 text-zinc-500 hover:bg-stone-100 hover:text-indigo-600 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-0.5">
        {courses.length === 0 ? (
          <div className="px-3 py-4 text-xs text-zinc-400 leading-relaxed">
            No course folders yet. Click{" "}
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="text-indigo-600 font-medium hover:underline cursor-pointer"
            >
              + New
            </button>{" "}
            to create your first folder.
          </div>
        ) : (
          courses.map((course) => {
            const active = pathname === `/courses/${course.id}`;
            return (
              <Link
                key={course.id}
                href={`/courses/${course.id}`}
                onClick={() => setMobileOpen(false)}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-stone-100 text-zinc-900 font-medium"
                    : "text-zinc-600 hover:bg-stone-50 hover:text-zinc-900"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Folder
                    className="w-4 h-4 shrink-0"
                    style={{ color: course.color }}
                    fill={active ? course.color : "none"}
                    fillOpacity={0.18}
                  />
                  <span className="truncate">{course.name}</span>
                </div>
                <span className="text-[11px] font-medium text-zinc-400 tabular-nums shrink-0">
                  {course.documentCount}
                </span>
              </Link>
            );
          })
        )}
      </nav>

      <div className="p-3 border-t border-stone-100">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-800 truncate">
              {userEmail}
            </p>
            <p className="text-[11px] text-zinc-400">Personal Workspace</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white hover:text-rose-600 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between bg-white/90 backdrop-blur border-b border-stone-200 px-4 py-3">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="rounded-lg p-1.5 text-zinc-600 hover:bg-stone-100"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Link href="/" className="flex items-center gap-2 font-bold text-sm">
          <BookOpen className="w-4 h-4 text-indigo-600" />
          <span>FolioStudy</span>
        </Link>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/35 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop static sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      <CreateCourseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => router.refresh()}
      />
    </>
  );
}
