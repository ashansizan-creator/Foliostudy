"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  FileText,
  Folder,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { CourseWithCounts } from "@/types/app";
import { CreateCourseModal } from "./CreateCourseModal";

interface CoursesDashboardProps {
  courses: CourseWithCounts[];
  totalDocuments: number;
  totalAttempts: number;
  overallAverageScore: number | null;
}

export function CoursesDashboard({
  courses,
  totalDocuments,
  totalAttempts,
  overallAverageScore,
}: CoursesDashboardProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseWithCounts | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = courses.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.code ?? "").toLowerCase().includes(q) ||
      (c.description ?? "").toLowerCase().includes(q)
    );
  });

  async function handleDelete(course: CourseWithCounts) {
    const ok = window.confirm(
      `Delete "${course.name}" and all its uploaded PDFs, chat history, and quizzes? This cannot be undone.`
    );
    if (!ok) return;

    setDeletingId(course.id);
    try {
      const res = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 mb-1">
            Personal AI Study Space
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
            Your Course Folders
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Upload lecture slides and textbooks, chat with page citations, and drill with practice quizzes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingCourse(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Course Folder</span>
        </button>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="rounded-2xl bg-white border border-stone-200/90 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Folder className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-500">Course Folders</p>
            <p className="text-2xl font-bold text-zinc-900 tabular-nums">
              {courses.length}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-500">Uploaded PDFs</p>
            <p className="text-2xl font-bold text-zinc-900 tabular-nums">
              {totalDocuments}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-500">
              Avg Quiz Score {totalAttempts > 0 ? `(${totalAttempts} taken)` : ""}
            </p>
            <p className="text-2xl font-bold text-zinc-900 tabular-nums">
              {overallAverageScore !== null ? `${overallAverageScore}%` : "—"}
            </p>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      {courses.length > 0 && (
        <div className="relative mb-6 max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter courses by name or code..."
            className="w-full rounded-xl border border-stone-200 bg-white pl-10 pr-4 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      )}

      {/* Course Grid or Empty State */}
      {courses.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white/70 px-6 py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4">
            <BookOpen className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-semibold text-zinc-900">
            Create your first course folder
          </h2>
          <p className="text-sm text-zinc-500 max-w-md mx-auto mt-1.5 mb-6">
            Group your syllabus, lecture PDFs, and readings by subject so Gemini can answer questions with citations and generate tailored practice quizzes.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingCourse(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Course Folder</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center text-sm text-zinc-500">
          No courses match &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((course) => (
            <div
              key={course.id}
              className="group relative rounded-2xl bg-white border border-stone-200/90 hover:border-stone-300 hover:shadow-md transition-all flex flex-col overflow-hidden"
            >
              <div
                className="h-1.5 w-full"
                style={{ backgroundColor: course.color }}
              />
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${course.color}18`,
                        color: course.color,
                      }}
                    >
                      <Folder className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      {course.code && (
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
                          {course.code}
                        </span>
                      )}
                      <Link
                        href={`/courses/${course.id}`}
                        className="font-semibold text-zinc-900 hover:text-indigo-600 transition-colors truncate block"
                      >
                        {course.name}
                      </Link>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      title="Edit folder"
                      onClick={() => {
                        setEditingCourse(course);
                        setModalOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-stone-100 hover:text-zinc-700 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete folder"
                      disabled={deletingId === course.id}
                      onClick={() => handleDelete(course)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-zinc-500 line-clamp-2 mb-5 min-h-[2rem]">
                  {course.description || "Upload PDFs to chat and generate quizzes."}
                </p>

                <div className="mt-auto pt-3.5 border-t border-stone-100 flex items-center justify-between text-xs text-zinc-500">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-zinc-400" />
                      {course.documentCount} PDF{course.documentCount === 1 ? "" : "s"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
                      {course.quizCount} quiz{course.quizCount === 1 ? "" : "zes"}
                    </span>
                  </div>
                  <Link
                    href={`/courses/${course.id}`}
                    className="font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    Open →
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateCourseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => router.refresh()}
        initialCourse={
          editingCourse
            ? {
                id: editingCourse.id,
                name: editingCourse.name,
                code: editingCourse.code ?? "",
                description: editingCourse.description ?? "",
                color: editingCourse.color,
              }
            : null
        }
      />
    </div>
  );
}
