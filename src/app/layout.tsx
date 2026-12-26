import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FolioStudy — Personal AI Course Workspace",
  description:
    "Organize course PDFs into folders, chat with grounded page citations, and generate adaptive practice quizzes powered by Gemini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased min-h-screen bg-[#f8f8f6] text-zinc-900">
        {children}
      </body>
    </html>
  );
}
