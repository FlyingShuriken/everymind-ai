/**
 * Parse JSON from AI responses, handling common issues like
 * invalid escape sequences (\alpha, \partial from LaTeX math),
 * unescaped newlines/tabs inside string values, and markdown fences.
 */
export function parseAIJson<T>(raw: string): T {
  // Strip markdown code fences if present
  let text = raw.trim();
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
  }

  // First try direct parse
  try {
    return JSON.parse(text) as T;
  } catch {
    // Attempt to fix common AI JSON issues via a character-by-character pass
    const fixed = fixAIJson(text);
    try {
      return JSON.parse(fixed) as T;
    } catch {
      // Last-ditch: try to close a truncated response (e.g., Gemini cut off
      // mid-string due to max output tokens). Salvages a partial section
      // rather than losing the entire generation.
      const repaired = repairTruncatedJson(fixed);
      try {
        return JSON.parse(repaired) as T;
      } catch (e) {
        console.error("Failed to parse AI JSON. Preview:", raw.slice(0, 500));
        throw e;
      }
    }
  }
}

/**
 * Best-effort closure of a truncated JSON document.
 * Walks the string tracking string/object/array state; on EOF, emits the
 * tokens needed to make the document syntactically valid. Useful when a
 * model hits its output-token cap mid-response.
 */
function repairTruncatedJson(text: string): string {
  let inString = false;
  let escaped = false;
  const stack: Array<"{" | "["> = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" && stack[stack.length - 1] === "{") stack.pop();
    else if (ch === "]" && stack[stack.length - 1] === "[") stack.pop();
  }

  let out = text;
  // Drop a trailing comma that would be illegal once we close the container.
  out = out.replace(/,\s*$/, "");
  if (inString) out += '"';
  // If we ended on a key with no value, drop back to last comma or open brace.
  // Cheap heuristic: if we just closed a string but no `:` followed yet, append null.
  if (/"\s*$/.test(out) && !/:\s*"[^"]*"\s*$/.test(out)) {
    // Looks like a value-string we just closed; OK. Skip.
  }
  while (stack.length) {
    out += stack.pop() === "{" ? "}" : "]";
  }
  return out;
}

/**
 * Walk through JSON text character-by-character to fix:
 * 1. Invalid escape sequences (e.g. \alpha → \\alpha, \partial → \\partial)
 * 2. Unescaped control characters inside strings (literal \n, \r, \t)
 */
function fixAIJson(text: string): string {
  const VALID_ESCAPE_CHARS = new Set([
    '"',
    "\\",
    "/",
    "b",
    "f",
    "n",
    "r",
    "t",
    "u",
  ]);
  let result = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (escaped) {
      if (VALID_ESCAPE_CHARS.has(ch)) {
        // Valid JSON escape sequence — keep as-is
        result += ch;
      } else {
        // Invalid escape (e.g. \a from \alpha, \p from \partial)
        // Escape the leading backslash so it becomes a literal backslash
        result += "\\" + ch;
      }
      escaped = false;
      continue;
    }

    if (ch === "\\") {
      result += ch;
      if (inString) {
        escaped = true;
      }
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      result += ch;
      continue;
    }

    if (inString) {
      // Escape unescaped control characters inside string values
      if (ch === "\n") {
        result += "\\n";
        continue;
      }
      if (ch === "\r") {
        result += "\\r";
        continue;
      }
      if (ch === "\t") {
        result += "\\t";
        continue;
      }
    }

    result += ch;
  }

  return result;
}

/**
 * Parse JSON with a typed fallback. Use for malformed-tolerant client/UI
 * code where you'd otherwise repeat a `try { JSON.parse(x) } catch { fallback }`.
 *
 * Distinct from parseAIJson — this one does NOT attempt to repair AI-style
 * malformations. It is for trusted-but-defensive parsing of stored JSON strings.
 */
export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
