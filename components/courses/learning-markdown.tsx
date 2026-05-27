"use client";

import {
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { cn } from "@/lib/utils";

let mermaidInitialized = false;

async function getMermaid() {
  const mod = await import("mermaid");
  const mermaid = mod.default;
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      theme: "default",
      securityLevel: "strict",
    });
    mermaidInitialized = true;
  }
  return mermaid;
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      case "'":
        return "&apos;";
      default:
        return c;
    }
  });
}

function injectSvgTitle(svg: string, title: string): string {
  if (!title) return svg;
  return svg.replace(
    /<svg([^>]*)>/,
    `<svg$1><title>${escapeXml(title)}</title>`,
  );
}

export function MermaidDiagram({
  source,
  caption,
}: {
  source: string;
  caption?: string;
}) {
  const reactId = useId();
  const safeId = `mermaid-${reactId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [rendered, setRendered] = useState<{
    source: string;
    svg: string | null;
    error: string | null;
  }>({ source: "", svg: null, error: null });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const mermaid = await getMermaid();
        const { svg } = await mermaid.render(safeId, source);
        const titledSvg = injectSvgTitle(svg, caption ?? "Diagram");
        if (mountedRef.current) {
          setRendered({ source, svg: titledSvg, error: null });
        }
      } catch (e) {
        if (mountedRef.current) {
          setRendered({
            source,
            svg: null,
            error: e instanceof Error ? e.message : "Render failed",
          });
        }
      }
    })();
    return () => {
      mountedRef.current = false;
    };
  }, [source, safeId, caption]);

  const isCurrentRender = rendered.source === source;

  if (isCurrentRender && rendered.error) {
    return (
      <figure
        role="img"
        aria-label={
          caption ? `Diagram: ${caption}` : "Mermaid diagram render failed"
        }
        className="my-5 overflow-x-auto rounded-lg border border-[#EAD8BA] bg-[#FDF8F0] p-4"
      >
        <figcaption className="mb-2 text-sm font-semibold text-[#8B5F12]">
          Diagram could not render
        </figcaption>
        <pre className="overflow-x-auto whitespace-pre-wrap text-xs leading-relaxed text-[#3D3C3A]">
          {source}
        </pre>
      </figure>
    );
  }

  return (
    <figure
      className="my-5 overflow-x-auto rounded-lg border border-[#E5E4E1] bg-white p-4"
      role="img"
      aria-label={caption ? `Diagram: ${caption}` : "Mermaid diagram"}
    >
      {isCurrentRender && rendered.svg ? (
        <div
          className="mermaid-diagram flex min-w-min justify-center"
          dangerouslySetInnerHTML={{ __html: rendered.svg }}
        />
      ) : (
        <p className="text-sm text-[#6D6C6A]">Rendering diagram...</p>
      )}
      {caption && (
        <figcaption className="mt-3 text-center text-sm text-[#6D6C6A]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

type MarkdownSegment =
  | { type: "markdown"; content: string }
  | { type: "table"; headers: string[]; rows: string[][] };

function splitTableCells(row: string): string[] {
  let text = row.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|")) text = text.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "|" && text[i - 1] !== "\\") {
      cells.push(current.trim().replace(/\\\|/g, "|"));
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim().replace(/\\\|/g, "|"));
  return cells;
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableCells(line);
  return (
    cells.length >= 2 &&
    cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
  );
}

function isTableStart(lines: string[], index: number): boolean {
  const header = lines[index]?.trim() ?? "";
  const separator = lines[index + 1]?.trim() ?? "";
  return header.includes("|") && isTableSeparator(separator);
}

function segmentMarkdown(markdown: string): MarkdownSegment[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const segments: MarkdownSegment[] = [];
  const buffer: string[] = [];
  let inFence = false;

  const flushMarkdown = () => {
    const content = buffer.join("\n").trim();
    if (content) segments.push({ type: "markdown", content });
    buffer.length = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      buffer.push(lines[i]);
      continue;
    }

    if (!inFence && isTableStart(lines, i)) {
      flushMarkdown();
      const headers = splitTableCells(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      i -= 1;
      segments.push({ type: "table", headers, rows });
      continue;
    }

    buffer.push(lines[i]);
  }

  flushMarkdown();
  return segments;
}

function getLanguage(className?: string): string | null {
  const match = /language-([\w-]+)/.exec(className ?? "");
  return match?.[1] ?? null;
}

function childClassName(children: ReactNode): string | undefined {
  if (!isValidElement<{ className?: string }>(children)) return undefined;
  return children.props.className;
}

function markdownComponents(compact: boolean): Components {
  return {
    h1: ({ children, className, ...props }) => (
      <h1
        className={cn(
          "mb-5 text-balance text-3xl font-bold leading-tight tracking-normal text-[#171615]",
          compact && "mb-2 text-lg",
          className,
        )}
        {...props}
      >
        {children}
      </h1>
    ),
    h2: ({ children, className, ...props }) => (
      <h2
        className={cn(
          "mb-3 mt-9 border-t border-[#ECEAE6] pt-5 text-balance text-[1.35rem] font-bold leading-tight tracking-normal text-[#171615]",
          compact && "mb-1.5 mt-4 border-t-0 pt-0 text-base",
          className,
        )}
        {...props}
      >
        {children}
      </h2>
    ),
    h3: ({ children, className, ...props }) => (
      <h3
        className={cn(
          "mb-2.5 mt-7 text-balance text-lg font-bold leading-snug tracking-normal text-[#171615]",
          compact && "mb-1.5 mt-4 text-base",
          className,
        )}
        {...props}
      >
        {children}
      </h3>
    ),
    h4: ({ children, className, ...props }) => (
      <h4
        className={cn(
          "mb-2 mt-5 text-base font-bold leading-snug tracking-normal text-[#171615]",
          compact && "mb-1 mt-3 text-sm",
          className,
        )}
        {...props}
      >
        {children}
      </h4>
    ),
    p: ({ children, className, ...props }) => (
      <p
        className={cn(
          "my-4 leading-[1.78]",
          compact && "my-2 leading-relaxed",
          className,
        )}
        {...props}
      >
        {children}
      </p>
    ),
    a: ({ children, className, ...props }) => (
      <a
        className={cn(
          "font-semibold text-[#2F7650] underline decoration-[0.08em] underline-offset-[0.18em]",
          className,
        )}
        target="_blank"
        rel="noreferrer"
        {...props}
      >
        {children}
      </a>
    ),
    ul: ({ children, className, ...props }) => (
      <ul
        className={cn(
          "my-4 list-disc space-y-2 pl-6 marker:text-[#3D8A5A]",
          compact && "my-2 space-y-1.5",
          className,
        )}
        {...props}
      >
        {children}
      </ul>
    ),
    ol: ({ children, className, ...props }) => (
      <ol
        className={cn(
          "my-4 list-decimal space-y-2 pl-6 marker:font-bold marker:text-[#3D8A5A]",
          compact && "my-2 space-y-1.5",
          className,
        )}
        {...props}
      >
        {children}
      </ol>
    ),
    li: ({ children, className, ...props }) => (
      <li className={cn("pl-1 leading-[1.72]", className)} {...props}>
        {children}
      </li>
    ),
    blockquote: ({ children, className, ...props }) => (
      <blockquote
        className={cn(
          "my-5 rounded-r-lg border-l-4 border-[#3D8A5A] bg-[#EEF8F2] px-4 py-3 text-[#254635] [&_p]:my-1",
          compact && "my-3 px-3 py-2",
          className,
        )}
        {...props}
      >
        {children}
      </blockquote>
    ),
    hr: ({ className, ...props }) => (
      <hr className={cn("my-8 border-[#E5E4E1]", className)} {...props} />
    ),
    pre: ({ children }) => {
      if (isValidElement(children) && children.type === MermaidDiagram) {
        return children;
      }
      const language = getLanguage(childClassName(children));
      return (
        <div
          className={cn(
            "my-5 overflow-hidden rounded-lg border border-[#272A2F] bg-[#16191D]",
            compact && "my-3",
          )}
        >
          {language && (
            <div className="border-b border-[#30343A] bg-[#20242A] px-3 py-2 text-xs font-bold uppercase text-[#D4D8DD]">
              {language}
            </div>
          )}
          <pre className="m-0 overflow-x-auto p-4 text-sm leading-relaxed text-[#F1F4F7] [tab-size:2] [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit [&_code]:font-medium">
            {children}
          </pre>
        </div>
      );
    },
    code: ({ className, children, ...props }) => {
      const language = getLanguage(className);
      const text = String(children ?? "").replace(/\n$/, "");
      if (language === "mermaid") {
        return <MermaidDiagram source={text} />;
      }
      return (
        <code
          className={cn(
            "rounded-[5px] border border-[#E5E4E1] bg-[#F5F4F1] px-1.5 py-0.5 text-[0.92em] font-semibold text-[#1F5337]",
            className,
          )}
          {...props}
        >
          {children}
        </code>
      );
    },
  };
}

function MarkdownTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: string[][];
}) {
  return (
    <div className="my-5 overflow-x-auto rounded-lg border border-[#E5E4E1] bg-white">
      <table className="w-full min-w-[32rem] border-collapse text-sm leading-relaxed">
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th
                key={`${header}-${index}`}
                scope="col"
                className="border-b border-[#ECEAE6] bg-[#F5F4F1] px-3.5 py-3 text-left font-bold text-[#171615]"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {headers.map((_, cellIndex) => (
                <td
                  key={cellIndex}
                  className={cn(
                    "border-b border-[#ECEAE6] px-3.5 py-3 align-top",
                    rowIndex === rows.length - 1 && "border-b-0",
                  )}
                >
                  {row[cellIndex] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LearningMarkdown({
  children,
  className,
  compact = false,
}: {
  children: string;
  className?: string;
  compact?: boolean;
}) {
  const segments = segmentMarkdown(children);

  return (
    <div
      className={cn(
        "max-w-[78ch] text-base leading-[1.78] text-[#2F2E2B] [overflow-wrap:anywhere] [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1 [&>:first-child]:mt-0 [&>:last-child]:mb-0",
        compact && "max-w-none text-sm leading-relaxed",
        className,
      )}
    >
      {segments.map((segment, index) =>
        segment.type === "table" ? (
          <MarkdownTable
            key={index}
            headers={segment.headers}
            rows={segment.rows}
          />
        ) : (
          <ReactMarkdown
            key={index}
            remarkPlugins={[remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={markdownComponents(compact)}
          >
            {segment.content}
          </ReactMarkdown>
        ),
      )}
    </div>
  );
}
