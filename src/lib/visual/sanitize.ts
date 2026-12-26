/**
 * Defense-in-depth SVG & CSS sanitizer (works on both server and client).
 * Preserves clean vector primitives and CSS @keyframes animations while
 * stripping scripts, event handlers, foreignObject, external URLs, and unsafe CSS.
 */

function sanitizeSvgStyleBlock(css: string): string {
  return css
    .replace(/@import[\s\S]*?;/gi, "")
    .replace(/@charset[\s\S]*?;/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/url\s*\(\s*(['"]?)(?!#)[^)]*\1\s*\)/gi, "none")
    .replace(/javascript\s*:/gi, "")
    .replace(/-moz-binding\s*:[^;]+;?/gi, "")
    .replace(/behavior\s*:[^;]+;?/gi, "")
    .trim();
}

export function sanitizeSvgServer(rawSvg: string): string | null {
  let svg = rawSvg.trim();

  // Strip accidental markdown code fences
  svg = svg.replace(/^```(?:svg|xml|html)?\s*/i, "").replace(/\s*```$/i, "").trim();

  // Extract the <svg ...>...</svg> fragment if wrapped in extra prose
  const startIdx = svg.search(/<svg[\s>]/i);
  const endIdx = svg.search(/<\/svg\s*>/i);
  if (startIdx === -1 || endIdx === -1) {
    return null;
  }
  svg = svg.slice(startIdx, endIdx + 6);

  // Strip dangerous elements completely
  const dangerousTagPattern =
    /<(script|foreignObject|iframe|object|embed|applet|meta|link|base|form|input|button|textarea|select|audio|video)\b[^>]*>[\s\S]*?<\/\1\s*>|<(script|foreignObject|iframe|object|embed|applet|meta|link|base|input)\b[^>]*\/?>/gi;
  svg = svg.replace(dangerousTagPattern, "");

  // Sanitize inline <style> blocks while preserving @keyframes animations
  svg = svg.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi,
    (_match, cssContent: string) => {
      const safeCss = sanitizeSvgStyleBlock(cssContent);
      return safeCss ? `<style>${safeCss}</style>` : "";
    }
  );

  // Strip all inline event handlers (onclick, onload, onerror, etc.)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Strip javascript: / data: / vbscript: or external http(s) href/xlink:href attributes
  svg = svg.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_m, dq: string | undefined, sq: string | undefined) => {
      const val = (dq ?? sq ?? "").trim();
      // Only allow internal fragment links like #grad1 or #arrow
      if (val.startsWith("#")) {
        return ` href="${val.replace(/"/g, "")}"`;
      }
      return "";
    }
  );

  // Strip any remaining javascript: or external url() inside style="" attributes
  svg = svg.replace(
    /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_m, dq: string | undefined, sq: string | undefined) => {
      const safe = sanitizeSvgStyleBlock(dq ?? sq ?? "");
      return safe ? ` style="${safe.replace(/"/g, "'")}"` : "";
    }
  );

  // Ensure xmlns and responsive viewBox on root <svg>
  svg = svg.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    let nextAttrs = attrs;
    if (!/xmlns\s*=/i.test(nextAttrs)) {
      nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/viewBox\s*=/i.test(nextAttrs)) {
      nextAttrs += ' viewBox="0 0 640 360"';
    }
    // Remove fixed pixel width/height attributes so CSS controls responsive scaling
    nextAttrs = nextAttrs
      .replace(/\s+width\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/\s+height\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
    return `<svg${nextAttrs} width="100%" height="auto">`;
  });

  return svg;
}

/**
 * Cleans Mermaid code by removing accidental markdown fences.
 */
export function cleanMermaidCode(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:mermaid)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}
