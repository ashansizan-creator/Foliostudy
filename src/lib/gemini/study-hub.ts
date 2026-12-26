import { Type } from "@google/genai";
import {
  GEMINI_CHAT_MODEL,
  getGeminiClient,
  STRICT_LATEX_RULES,
} from "./client";
import { normalizeMathMarkdown } from "@/lib/markdown/normalize-math";
import type { StudyMaterialType } from "@/types/app";

interface GenerateStudyMaterialInput {
  courseName: string;
  type: StudyMaterialType;
  sourceScope: string;
  focusTopic?: string;
  contextBlocks: string[];
}

export async function generateStudyMaterial(
  input: GenerateStudyMaterialInput
): Promise<{ title: string; content: string }> {
  const ai = getGeminiClient();

  const isFormulaSheet = input.type === "formula_sheet";

  const instructions = isFormulaSheet
    ? [
        `Create a comprehensive, exam-ready **Formula & Derivation Sheet** in clean Markdown with LaTeX math.`,
        `Formatting & Content Requirements:`,
        `1. Group equations logically by subtopic using \`##\` headings.`,
        `2. For EVERY key formula or theorem:`,
        `   - Write the equation clearly on its own display math block using \`$$ ... $$\`.`,
        `   - Define EVERY symbol/variable (and units if applicable) in a crisp bullet list or compact table right below it.`,
        `   - Add a **When & How to Apply** line explaining conditions, assumptions, and typical exam triggers.`,
        `   - Where relevant, include concise **Key Derivation Steps** showing how the formula follows from first principles.`,
        `3. Cite source pages inline using the exact format \`[Document Title, p. X]\`.`,
        `4. Use proper LaTeX syntax (\`$...$\` inline, \`$$...$$\` display) and never invent equations absent from the provided excerpts.`,
      ].join("\n")
    : [
        `Create a crisp, high-yield **Concept Summary** in clean Markdown (with LaTeX math where relevant).`,
        `Formatting & Content Requirements:`,
        `1. Start with a brief **Overview** (2-3 sentences capturing the big picture).`,
        `2. Organize the core material under clear \`##\` topic headings with concise bullet points.`,
        `3. Include a **Key Definitions & Terminology** section with bold terms and precise meanings.`,
        `4. End with **Exam Takeaways & Common Pitfalls** highlighting high-value concepts and frequent student mistakes.`,
        `5. Cite source pages inline using the exact format \`[Document Title, p. X]\` throughout.`,
        `6. Ground every point strictly in the provided course excerpts.`,
      ].join("\n");

  const prompt = [
    `You are an expert university study coach creating a study guide for "${input.courseName}".`,
    `Source scope: ${input.sourceScope}.`,
    input.focusTopic
      ? `Focus specifically on: ${input.focusTopic}.`
      : "Synthesize the most important material across the provided excerpts.",
    instructions,
    STRICT_LATEX_RULES,
    `\n--- COURSE MATERIAL EXCERPTS ---\n${input.contextBlocks.join("\n\n")}`,
  ].join("\n\n");

  const response = await ai.models.generateContent({
    model: GEMINI_CHAT_MODEL,
    contents: prompt,
    config: {
      temperature: 0.25,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: "Concise, descriptive title for this study guide",
          },
          content: {
            type: Type.STRING,
            description:
              "Complete Markdown document with LaTeX math and [Document Title, p. X] citations",
          },
        },
        required: ["title", "content"],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response while generating the study guide.");
  }

  const parsed = JSON.parse(rawText) as { title: string; content: string };
  if (!parsed.content?.trim()) {
    throw new Error("Generated study guide content was empty.");
  }

  return {
    title:
      parsed.title?.trim() ||
      (isFormulaSheet
        ? `${input.focusTopic || input.courseName} — Formula Sheet`
        : `${input.focusTopic || input.courseName} — Concept Summary`),
    content: normalizeMathMarkdown(parsed.content.trim()),
  };
}
