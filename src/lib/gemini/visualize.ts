import { Type } from "@google/genai";
import { GEMINI_CHAT_MODEL, getGeminiClient } from "./client";
import { cleanMermaidCode, sanitizeSvgServer } from "@/lib/visual/sanitize";
import type { ConceptVisual } from "@/types/app";

interface GenerateVisualInput {
  courseName: string;
  messageContent: string;
  userQuestion?: string;
}

export async function generateConceptVisual(
  input: GenerateVisualInput
): Promise<ConceptVisual> {
  const ai = getGeminiClient();

  const prompt = [
    `You are an expert educational visual designer for the university course "${input.courseName}".`,
    `Create ONE clear, lightweight visual explainer that helps a student intuitively grasp the concept in the assistant message below.`,
    ``,
    `Choose the BEST format between:`,
    `1. "mermaid" — Best for processes, algorithms, workflows, hierarchies, cause-and-effect, cycles, decision trees, or concept relationships.`,
    `   Mermaid STRICT rules:`,
    `   - Use ONLY: \`flowchart TD\`, \`flowchart LR\`, \`sequenceDiagram\`, or \`stateDiagram-v2\`.`,
    `   - Keep it clean and readable on a mobile screen (5 to 11 nodes max; prefer \`flowchart TD\` for vertical mobile readability unless a short horizontal 3-5 step flow fits better).`,
    `   - ALWAYS wrap every node label in double quotes, e.g. \`A["Input Signal x(t)"] --> B["LTI System H"]\`.`,
    `   - NEVER use HTML tags like <br/>, <b>, or unescaped quotes inside labels.`,
    ``,
    `2. "svg" — Best for physical, mathematical, geometric, or spatial concepts (waves, frequency spectra, energy levels, particle interactions, vectors, graphs/curves, circuits, cell/membrane mechanics, coordinate systems).`,
    `   Animated SVG STRICT rules:`,
    `   - Return a complete, self-contained \`<svg viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg">...</svg>\`.`,
    `   - Include a crisp light background (\`<rect width="640" height="360" rx="12" fill="#f8fafc" />\`).`,
    `   - Use clean academic colors (#4f46e5 indigo, #0284c7 sky, #059669 emerald, #d97706 amber, #e11d48 rose, #1e293b ink, #64748b muted).`,
    `   - Add smooth, subtle CSS \`@keyframes\` animations inside a \`<style>\` tag inside the SVG (e.g., animated wave propagation via \`stroke-dashoffset\`, gently oscillating particle/vector, pulsing highlight, moving current/signal dots) that genuinely illustrate the concept.`,
    `   - Use crisp, legible labels (\`font-family="system-ui, sans-serif"\`, \`font-size="13"\` to \`16\`, high contrast, no overlapping text).`,
    `   - NEVER use \`<script>\`, \`<foreignObject>\`, inline event handlers, or external URLs.`,
    ``,
    `Also write a concise 1–2 sentence \`caption\` explaining what the visual shows and what to notice.`,
    input.userQuestion
      ? `\n--- STUDENT QUESTION ---\n${input.userQuestion.slice(0, 600)}`
      : "",
    `\n--- ASSISTANT EXPLANATION TO VISUALIZE ---\n${input.messageContent.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const response = await ai.models.generateContent({
    model: GEMINI_CHAT_MODEL,
    contents: prompt,
    config: {
      temperature: 0.35,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          format: {
            type: Type.STRING,
            enum: ["mermaid", "svg"],
          },
          title: {
            type: Type.STRING,
            description: "Short 3-6 word title for the visual",
          },
          code: {
            type: Type.STRING,
            description: "Valid Mermaid diagram code OR self-contained animated <svg> markup",
          },
          caption: {
            type: Type.STRING,
            description: "1-2 sentence explanation of what the visual illustrates",
          },
        },
        required: ["format", "title", "code", "caption"],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response while generating visual.");
  }

  const parsed = JSON.parse(rawText) as ConceptVisual;

  if (parsed.format === "svg") {
    const cleanSvg = sanitizeSvgServer(parsed.code || "");
    if (!cleanSvg) {
      throw new Error(
        "Generated SVG was invalid. Click Regenerate to try again."
      );
    }
    return {
      format: "svg",
      title: parsed.title?.trim() || "Animated Concept Visual",
      code: cleanSvg,
      caption:
        parsed.caption?.trim() ||
        "Visual illustration of the key concept explained above.",
    };
  }

  const cleanMermaid = cleanMermaidCode(parsed.code || "");
  if (!cleanMermaid) {
    throw new Error("Generated diagram was empty. Click Regenerate to try again.");
  }

  return {
    format: "mermaid",
    title: parsed.title?.trim() || "Concept Diagram",
    code: cleanMermaid,
    caption:
      parsed.caption?.trim() ||
      "Diagram summarizing the relationships and flow explained above.",
  };
}
