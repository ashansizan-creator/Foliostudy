/**
 * Normalizes LLM-generated Markdown + LaTeX before passing to
 * react-markdown + remark-math + rehype-katex.
 *
 * Fixes:
 * 1. Accidental backslash + Unicode symbols (`\ħ` -> `\hbar`, `\ψ` -> `\psi`, etc.)
 * 2. Bare Unicode math/physics symbols inside `$...$`/`$$...$$` (`ħ`, `Ĥ`, `ψ`, `∂`, `∞`, `≤`, Greek)
 * 3. Control characters caused by unescaped JSON LaTeX (`\f` from `\frac`, `\t` from `\theta`/`\times`, `\b` from `\beta`/`\bar`, `\r` from `\rho`/`\right`)
 * 4. Standard LaTeX `\[...\]` and `\(...\)` delimiters converted to `$$...$$` and `$...$` for remark-math
 */

const BACKSLASH_UNICODE_MAP: [RegExp, string][] = [
  [/\\ħ/g, "\\hbar"],
  [/\\Ĥ/g, "\\hat{H}"],
  [/\\ĥ/g, "\\hat{h}"],
  [/\\ψ/g, "\\psi"],
  [/\\Ψ/g, "\\Psi"],
  [/\\∂/g, "\\partial"],
  [/\\∞/g, "\\infty"],
  [/\\π/g, "\\pi"],
  [/\\Π/g, "\\Pi"],
  [/\\α/g, "\\alpha"],
  [/\\β/g, "\\beta"],
  [/\\γ/g, "\\gamma"],
  [/\\Γ/g, "\\Gamma"],
  [/\\δ/g, "\\delta"],
  [/\\Δ/g, "\\Delta"],
  [/\\ε/g, "\\varepsilon"],
  [/\\ϵ/g, "\\epsilon"],
  [/\\ζ/g, "\\zeta"],
  [/\\η/g, "\\eta"],
  [/\\θ/g, "\\theta"],
  [/\\Θ/g, "\\Theta"],
  [/\\κ/g, "\\kappa"],
  [/\\λ/g, "\\lambda"],
  [/\\Λ/g, "\\Lambda"],
  [/\\μ/g, "\\mu"],
  [/\\ν/g, "\\nu"],
  [/\\ξ/g, "\\xi"],
  [/\\ρ/g, "\\rho"],
  [/\\σ/g, "\\sigma"],
  [/\\Σ/g, "\\Sigma"],
  [/\\τ/g, "\\tau"],
  [/\\φ/g, "\\phi"],
  [/\\ϕ/g, "\\varphi"],
  [/\\Φ/g, "\\Phi"],
  [/\\χ/g, "\\chi"],
  [/\\ω/g, "\\omega"],
  [/\\Ω/g, "\\Omega"],
  [/\\∇/g, "\\nabla"],
  [/\\≤/g, "\\le"],
  [/\\≥/g, "\\ge"],
  [/\\≠/g, "\\neq"],
  [/\\≈/g, "\\approx"],
  [/\\±/g, "\\pm"],
  [/\\∓/g, "\\mp"],
  [/\\×/g, "\\times"],
  [/\\·/g, "\\cdot"],
  [/\\÷/g, "\\div"],
  [/\\∫/g, "\\int"],
  [/\\∑/g, "\\sum"],
  [/\\∏/g, "\\prod"],
  [/\\√/g, "\\sqrt"],
  [/\\→/g, "\\to"],
  [/\\⇒/g, "\\Rightarrow"],
  [/\\⇔/g, "\\Leftrightarrow"],
  [/\\⟨/g, "\\langle"],
  [/\\⟩/g, "\\rangle"],
];

const UNICODE_INSIDE_MATH_MAP: Record<string, string> = {
  "ħ": "\\hbar ",
  "Ĥ": "\\hat{H}",
  "ĥ": "\\hat{h}",
  "ψ": "\\psi ",
  "Ψ": "\\Psi ",
  "∂": "\\partial ",
  "∞": "\\infty ",
  "π": "\\pi ",
  "Π": "\\Pi ",
  "α": "\\alpha ",
  "β": "\\beta ",
  "γ": "\\gamma ",
  "Γ": "\\Gamma ",
  "δ": "\\delta ",
  "Δ": "\\Delta ",
  "ε": "\\varepsilon ",
  "ϵ": "\\epsilon ",
  "ζ": "\\zeta ",
  "η": "\\eta ",
  "θ": "\\theta ",
  "Θ": "\\Theta ",
  "κ": "\\kappa ",
  "λ": "\\lambda ",
  "Λ": "\\Lambda ",
  "μ": "\\mu ",
  "ν": "\\nu ",
  "ξ": "\\xi ",
  "ρ": "\\rho ",
  "σ": "\\sigma ",
  "Σ": "\\Sigma ",
  "τ": "\\tau ",
  "φ": "\\phi ",
  "ϕ": "\\varphi ",
  "Φ": "\\Phi ",
  "χ": "\\chi ",
  "ω": "\\omega ",
  "Ω": "\\Omega ",
  "∇": "\\nabla ",
  "≤": "\\le ",
  "≥": "\\ge ",
  "≠": "\\neq ",
  "≈": "\\approx ",
  "±": "\\pm ",
  "∓": "\\mp ",
  "×": "\\times ",
  "·": "\\cdot ",
  "÷": "\\div ",
  "∫": "\\int ",
  "∑": "\\sum ",
  "∏": "\\prod ",
  "√": "\\sqrt ",
  "→": "\\to ",
  "⇒": "\\Rightarrow ",
  "⇔": "\\Leftrightarrow ",
  "⟨": "\\langle ",
  "⟩": "\\rangle ",
  "−": "-",
};

const UNICODE_MATH_CHAR_REGEX = new RegExp(
  `[${Object.keys(UNICODE_INSIDE_MATH_MAP).join("")}]`,
  "g"
);

/**
 * Repairs control characters created when an LLM forgets to double-escape
 * `\frac`, `\beta`, `\bar`, `\theta`, `\times`, `\text`, `\rho`, `\right` in JSON.
 */
export function repairJsonControlCharLatex(text: string): string {
  return text
    .replace(/\u000C(rac|orall|lat|rown)/g, "\\f$1")
    .replace(/\u0008(eta|ar|inom|egin|oldsymbol|ig|igg|igl|igr|ullet|ot|oxed|matrix|ackslash)/g, "\\b$1")
    .replace(/\u0009(heta|imes|ext|extbf|extit|extrm|au|o\b|an\b|anh|riangle|ilde|op|herefore)/g, "\\t$1")
    .replace(/\u000D(ho|ight|angle|eal|m\b|ound)/g, "\\r$1");
}

function replaceBackslashUnicode(text: string): string {
  let out = text;
  for (const [pattern, replacement] of BACKSLASH_UNICODE_MAP) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function normalizeMathBody(expr: string): string {
  let out = repairJsonControlCharLatex(expr);
  out = replaceBackslashUnicode(out);
  // Convert any remaining bare Unicode math symbols inside math expressions to ASCII KaTeX
  out = out.replace(UNICODE_MATH_CHAR_REGEX, (ch) => UNICODE_INSIDE_MATH_MAP[ch] ?? ch);
  return out;
}

export function normalizeMathMarkdown(markdown: string): string {
  if (!markdown) return markdown;

  // Never touch fenced code blocks or inline code spans
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);

  return segments
    .map((segment, index) => {
      if (index % 2 === 1) return segment;

      let out = repairJsonControlCharLatex(segment);
      out = replaceBackslashUnicode(out);

      // Convert LaTeX display math \[ ... \] -> $$ ... $$
      out = out.replace(/\\\[([\s\S]*?)\\\]/g, (_m, body: string) => {
        return `\n$$\n${normalizeMathBody(body.trim())}\n$$\n`;
      });

      // Convert LaTeX inline math \( ... \) -> $...$
      out = out.replace(/\\\(([\s\S]*?)\\\)/g, (_m, body: string) => {
        return `$${normalizeMathBody(body.trim())}$`;
      });

      // Normalize inside existing $$...$$ blocks
      out = out.replace(/\$\$([\s\S]*?)\$\$/g, (_m, body: string) => {
        return `$$${normalizeMathBody(body)}$$`;
      });

      // Normalize inside existing single-line $...$ inline math (avoiding currency like $5 and $10)
      out = out.replace(
        /(?<!\$)\$(?!\$|\s)([^$\n]+?)(?<!\s|\$)\$(?!\$)/g,
        (_m, body: string) => {
          return `$${normalizeMathBody(body)}$`;
        }
      );

      return out;
    })
    .join("");
}
