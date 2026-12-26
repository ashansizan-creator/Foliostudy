import { GoogleGenAI } from "@google/genai";

export const GEMINI_CHAT_MODEL = "gemini-3.5-flash-lite";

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
