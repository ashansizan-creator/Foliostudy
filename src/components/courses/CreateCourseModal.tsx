"use client";

import { useState, useEffect } from "react";
import { X, Loader2 } from "lucide-react";
import { COURSE_COLORS } from "@/types/app";
import { safeFetchJson } from "@/lib/http";

interface CourseFormValues {
  id?: string;
  name: string;
  code: string;
  description: string;
  color: string;
}

interface CreateCourseModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialCourse?: CourseFormValues | null;
}

export function CreateCourseModal({
  open,
  onClose,
  onSaved,
  initialCourse,
}: CreateCourseModalProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<string>(COURSE_COLORS[0].value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(initialCourse?.name ?? "");
      setCode(initialCourse?.code ?? "");
      setDescription(initialCourse?.description ?? "");
      setColor(initialCourse?.color ?? COURSE_COLORS[0].value);
      setError(null);
    }
  }, [open, initialCourse]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const endpoint = initialCourse?.id
        ? `/api/courses/${initialCourse.id}`
        : "/api/courses";
      const method = initialCourse?.id ? "PATCH" : "POST";

      await safeFetchJson(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim() || null,
          description: description.trim() || null,
          color,
        }),
      });

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save course");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-stone-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100">
          <h3 className="text-base font-semibold text-zinc-900">
            {initialCourse?.id ? "Edit Course Folder" : "New Course Folder"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-stone-100 hover:text-zinc-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-zinc-600 mb-1.5">
              Course Name *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Operating Systems"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-zinc-600 mb-1.5">
              Course Code <span className="text-zinc-400 normal-case">(optional)</span>
            </label>
            <input
              type="text"
              maxLength={32}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g., CS 320"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-zinc-600 mb-1.5">
              Description <span className="text-zinc-400 normal-case">(optional)</span>
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Lecture slides, textbook chapters, and midterm review sheets..."
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-zinc-600 mb-2">
              Folder Color
            </label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {COURSE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.name}
                  onClick={() => setColor(c.value)}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    color === c.value
                      ? "ring-2 ring-offset-2 ring-zinc-900 scale-110"
                      : "hover:scale-105"
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-stone-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{initialCourse?.id ? "Save Changes" : "Create Folder"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
