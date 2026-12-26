"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpenCheck,
  FileText,
  Folder,
  GraduationCap,
  MessageSquare,
  Pencil,
} from "lucide-react";
import type {
  ChatSession,
  Course,
  CourseDocument,
  QuizAttemptRow,
  QuizRow,
  StudyMaterialRow,
  WeakSpotRow,
} from "@/types/database";
import { CourseFilesPanel } from "@/components/files/CourseFilesPanel";
import { CourseChatPanel } from "@/components/chat/CourseChatPanel";
import { CourseQuizzesPanel } from "@/components/quizzes/CourseQuizzesPanel";
import { CourseStudyHubPanel } from "@/components/study-hub/CourseStudyHubPanel";
import { CreateCourseModal } from "@/components/courses/CreateCourseModal";

type TabId = "files" | "chat" | "quizzes" | "study_hub";

interface CourseWorkspaceProps {
  course: Course;
  initialDocuments: CourseDocument[];
  initialSessions: ChatSession[];
  initialQuizzes: QuizRow[];
  initialAttempts: QuizAttemptRow[];
  initialWeakSpots: WeakSpotRow[];
  initialStudyMaterials: StudyMaterialRow[];
}

export function CourseWorkspace({
  course,
  initialDocuments,
  initialSessions,
  initialQuizzes,
  initialAttempts,
  initialWeakSpots,
  initialStudyMaterials,
}: CourseWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>("files");
  const [documents, setDocuments] =
    useState<CourseDocument[]>(initialDocuments);
  const [editOpen, setEditOpen] = useState(false);

  const readyCount = documents.filter((d) => d.status === "ready").length;

  const tabs: {
    id: TabId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: "files",
      label: "PDFs",
      icon: <FileText className="w-4 h-4" />,
      badge: documents.length,
    },
    {
      id: "chat",
      label: "AI Chat",
      icon: <MessageSquare className="w-4 h-4" />,
    },
    {
      id: "quizzes",
      label: "Practice Quizzes",
      icon: <GraduationCap className="w-4 h-4" />,
      badge: initialQuizzes.length,
    },
    {
      id: "study_hub",
      label: "Study Hub",
      icon: <BookOpenCheck className="w-4 h-4" />,
      badge: initialStudyMaterials.length,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-5 sm:py-6">
      {/* Breadcrumb & Header */}
      <div className="mb-5 sm:mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Course Folders</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 mt-0.5"
              style={{
                backgroundColor: `${course.color}18`,
                color: course.color,
              }}
            >
              <Folder className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 break-words">
                  {course.name}
                </h1>
                {course.code && (
                  <span className="rounded-lg bg-stone-200/70 px-2 py-0.5 text-xs font-semibold text-zinc-700">
                    {course.code}
                  </span>
                )}
              </div>
              {course.description && (
                <p className="text-sm text-zinc-500 mt-0.5">
                  {course.description}
                </p>
              )}
              <p className="text-xs text-zinc-400 mt-1">
                {readyCount} indexed PDF{readyCount === 1 ? "" : "s"} ready for AI
                chat, exam drills &amp; study guides
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-50 cursor-pointer self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit Folder</span>
          </button>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="border-b border-stone-200 mb-5 sm:mb-6 flex items-center gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                active
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-zinc-500 hover:text-zinc-900"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.badge === "number" && tab.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                    active
                      ? "bg-indigo-100 text-indigo-700"
                      : "bg-stone-100 text-zinc-500"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === "files" && (
        <CourseFilesPanel
          courseId={course.id}
          documents={documents}
          onDocumentsChange={(next) => {
            setDocuments(next);
            router.refresh();
          }}
        />
      )}

      {activeTab === "chat" && (
        <CourseChatPanel
          courseId={course.id}
          courseName={course.name}
          documents={documents}
          initialSessions={initialSessions}
        />
      )}

      {activeTab === "quizzes" && (
        <CourseQuizzesPanel
          courseId={course.id}
          documents={documents}
          initialQuizzes={initialQuizzes}
          initialAttempts={initialAttempts}
          initialWeakSpots={initialWeakSpots}
        />
      )}

      {activeTab === "study_hub" && (
        <CourseStudyHubPanel
          courseId={course.id}
          documents={documents}
          initialMaterials={initialStudyMaterials}
        />
      )}

      <CreateCourseModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={() => router.refresh()}
        initialCourse={{
          id: course.id,
          name: course.name,
          code: course.code ?? "",
          description: course.description ?? "",
          color: course.color,
        }}
      />
    </div>
  );
}
