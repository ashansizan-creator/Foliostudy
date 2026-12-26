import Link from "next/link";
import { BookOpen } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-[#f8f8f6]">
      <div className="text-center max-w-md">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4">
          <BookOpen className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-zinc-900">Page not found</h1>
        <p className="text-sm text-zinc-500 mt-1.5 mb-6">
          That course folder or page doesn&apos;t exist or you don&apos;t have access to it.
        </p>
        <Link
          href="/"
          className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Back to Courses
        </Link>
      </div>
    </div>
  );
}
