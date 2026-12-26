import { GoogleGenAI } from "@google/genai";

export const GEMINI_CHAT_MODEL = "gemini-3.5-flash-lite";

/**
 * Shared strict LaTeX formatting directive for Chat, Quizzes, and Study Hub
 * so KaTeX renders physics & math equations cleanly without stripped backslashes
 * or invalid backslash-prefixed Unicode symbols.
 */
export const STRICT_LATEX_RULES = [
  `LaTeX & Math Formatting Rules (STRICT):`,
  `- Wrap ALL inline math in single dollar signs ($...$) and ALL display/block equations in double dollar signs ($$...$$ on their own lines). NEVER use \\(...\\) or \\[...\\] delimiters.`,
  `- Use ONLY pure ASCII LaTeX commands: \\hbar, \\hat{H}, \\psi, \\Psi, \\partial, \\infty, \\frac{a}{b}, \\le, \\ge, \\neq, \\approx, \\pi, \\alpha, \\beta, \\theta, \\lambda, \\omega, \\nabla, \\int, \\sum, \\sqrt{x}, \\times, \\cdot, \\langle, \\rangle.`,
  `- NEVER put a backslash before a Unicode character (NEVER write \\ħ, \\ψ, \\∂, \\∞, \\Ĥ, \\π, \\≤).`,
  `- Inside JSON string responses, ALWAYS double-escape every LaTeX backslash (e.g. "\\\\frac{n^2 \\\\pi^2 \\\\hbar^2}{2mL^2}", "\\\\le", "\\\\theta", "\\\\beta", "\\\\times") so JSON decoding never strips backslashes.`,
].join("\n");

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your key from Google AI Studio to .env.local and restart the dev server."
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}
