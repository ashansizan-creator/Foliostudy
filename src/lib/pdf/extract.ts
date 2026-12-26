import { extractText, getDocumentProxy } from "unpdf";

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedPdfResult {
  totalPages: number;
  pages: ExtractedPage[];
  totalCharacters: number;
  isScanned: boolean;
}

export async function extractPdfPages(
  buffer: ArrayBuffer | Uint8Array
): Promise<ExtractedPdfResult> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const pdf = await getDocumentProxy(bytes);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });

  const pageTexts = Array.isArray(text) ? text : [String(text ?? "")];
  const pages: ExtractedPage[] = pageTexts.map((raw, idx) => ({
    pageNumber: idx + 1,
    text: raw.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").trim(),
  }));

  const totalCharacters = pages.reduce((acc, p) => acc + p.text.length, 0);
  // If average text per page is very small, treat as scanned/image-heavy PDF
  const avgCharsPerPage = totalPages > 0 ? totalCharacters / totalPages : 0;
  const isScanned = totalCharacters < 80 || avgCharsPerPage < 40;

  return {
    totalPages: totalPages || pages.length,
    pages,
    totalCharacters,
    isScanned,
  };
}
