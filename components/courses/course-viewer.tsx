"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { AudioPlayer } from "./audio-player";
import { VisualGallery } from "./visual-gallery";
import { VideoPlayer } from "./video-player";
import { InteractiveExercises } from "./interactive-exercises";

interface SectionData {
  title: string;
  body: string;
  summary: string;
  keyTerms: { term: string; definition: string }[];
  audioDescription?: string;
}

interface ContentItem {
  id: string;
  contentType: string;
  contentData: string;
  metadata: string;
}

interface CourseViewerProps {
  courseId: string;
  contents: ContentItem[];
  progress?: Record<string, { completed: boolean }>;
  onSectionComplete?: (contentId: string) => void;
  learnerDisabilities?: string[];
  /** Called after a failed section is successfully regenerated. */
  onSectionRegenerated?: () => void;
}

type Tab = "text" | "visual" | "video" | "interactive" | "diagrams";

const TAB_LABELS: Record<Tab, string> = {
  text: "Text",
  visual: "Visual",
  video: "Video",
  interactive: "Interactive",
  diagrams: "Diagrams",
};

function stripMarkdown(md: string): string {
  return md
    .replace(/#{1,6}\s/g, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/^- /gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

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
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case '"': return "&quot;";
      case "'": return "&apos;";
      default: return c;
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

function MermaidDiagram({
  source,
  caption,
}: {
  source: string;
  caption?: string;
}) {
  const reactId = useId();
  const safeId = `mermaid-${reactId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const mermaid = await getMermaid();
        const { svg } = await mermaid.render(safeId, source);
        const titledSvg = injectSvgTitle(svg, caption ?? "Diagram");
        if (mountedRef.current) setSvg(titledSvg);
      } catch (e) {
        if (mountedRef.current) {
          setError(e instanceof Error ? e.message : "Render failed");
        }
      }
    })();
    return () => {
      mountedRef.current = false;
    };
  }, [source, safeId, caption]);

  if (error) {
    return (
      <div
        role="img"
        aria-label={caption ? `Diagram: ${caption}` : "Mermaid diagram (render failed)"}
        className="my-4 rounded-xl border border-[#E5E4E1] bg-[#F5F4F1] p-4"
      >
        <p className="mb-2 text-xs font-semibold text-[#9C9B99]">
          Diagram could not render
        </p>
        <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-[#3D3C3A]">
          {source}
        </pre>
      </div>
    );
  }

  return (
    <figure
      className="my-4 overflow-x-auto rounded-xl border border-[#E5E4E1] bg-white p-4"
      role="img"
      aria-label={caption ? `Diagram: ${caption}` : "Mermaid diagram"}
    >
      {svg ? (
        <div
          className="mermaid-diagram flex justify-center"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <p className="text-xs text-[#9C9B99]">Rendering diagram…</p>
      )}
      {caption && (
        <figcaption className="mt-2 text-center text-xs text-[#6D6C6A]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

function safeParse<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export function CourseViewer({
  courseId,
  contents,
  progress = {},
  onSectionComplete,
  learnerDisabilities = [],
  onSectionRegenerated,
}: CourseViewerProps) {
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  const regenerateSection = async (contentId: string) => {
    setRegeneratingId(contentId);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/contents/${contentId}/regenerate`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ?? `Failed (${res.status})`,
        );
      }
      onSectionRegenerated?.();
    } catch (err) {
      // Lazy import of toast so server components don't choke
      const { toast } = await import("sonner");
      const msg = err instanceof Error ? err.message : "Regeneration failed";
      toast.error(msg);
    } finally {
      setRegeneratingId(null);
    }
  };

  const disabilities = (learnerDisabilities || []).map((d) => d.toLowerCase());
  const isBlindOrLowVision =
    disabilities.includes("blind") || disabilities.includes("low-vision");

  const textSections = contents.filter((c) => c.contentType === "TEXT");
  const visualContents = contents.filter((c) => c.contentType === "VISUAL");
  const videoContents = contents.filter((c) => c.contentType === "VIDEO");
  const interactiveContents = contents.filter(
    (c) => c.contentType === "INTERACTIVE"
  );
  const diagramContents = contents.filter(
    (c) => c.contentType === "DIAGRAM"
  );

  const availableTabs: Tab[] = ["text"];
  if (visualContents.length > 0 && !isBlindOrLowVision)
    availableTabs.push("visual");
  if (videoContents.length > 0) availableTabs.push("video");
  if (diagramContents.length > 0 && !isBlindOrLowVision)
    availableTabs.push("diagrams");
  if (interactiveContents.length > 0) availableTabs.push("interactive");

  const [activeTab, setActiveTab] = useState<Tab>("text");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") {
      nextIdx = (idx + 1) % availableTabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIdx = (idx - 1 + availableTabs.length) % availableTabs.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = availableTabs.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = availableTabs[nextIdx];
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  useEffect(() => {
    if (!availableTabs.includes(activeTab)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab("text");
    }
  }, [availableTabs, activeTab]);

  // Group diagrams by sectionIndex
  const diagramsBySection = new Map<
    number,
    Array<{
      id: string;
      kind: string;
      source: string;
      caption?: string;
      sectionIndex: number;
    }>
  >();
  for (const d of diagramContents) {
    const parsed = safeParse<{
      kind?: string;
      source?: string;
      caption?: string;
      sectionIndex?: number;
    }>(d.contentData, {});
    const idx = parsed.sectionIndex ?? 0;
    const list = diagramsBySection.get(idx) ?? [];
    list.push({
      id: d.id,
      kind: parsed.kind ?? "mermaid",
      source: parsed.source ?? "",
      caption: parsed.caption,
      sectionIndex: idx,
    });
    diagramsBySection.set(idx, list);
  }

  return (
    <div>
      {/* Tab row */}
      {availableTabs.length > 1 && (
        <nav
          aria-label="Course content formats"
          className="mb-5 border-b border-[#E5E4E1]"
        >
          <ul role="tablist" className="flex">
            {availableTabs.map((tab, idx) => {
              const active = activeTab === tab;
              return (
                <li key={tab} role="presentation">
                  <button
                    ref={(el) => {
                      tabRefs.current[tab] = el;
                    }}
                    role="tab"
                    aria-selected={active}
                    aria-controls={`tab-panel-${tab}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setActiveTab(tab)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`relative flex flex-col items-center px-5 pb-0 pt-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D8A5A] ${
                      active
                        ? "font-semibold text-[#1A1918]"
                        : "font-medium text-[#9C9B99] hover:text-[#6D6C6A]"
                    }`}
                  >
                    {TAB_LABELS[tab]}
                    {active && (
                      <span className="mt-2 block h-0.5 w-8 rounded-full bg-[#3D8A5A]" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {/* Text tab */}
      <div
        id="tab-panel-text"
        role="tabpanel"
        aria-label="Text content"
        hidden={activeTab !== "text"}
      >
        <div className="flex flex-col gap-4">
          {textSections.map((content) => {
            const data = safeParse<SectionData>(content.contentData, {
              title: "Untitled",
              body: "",
              summary: "",
              keyTerms: [],
            });
            const metadata = safeParse<{
              audioUrl?: string;
              failed?: boolean;
              qualityScore?: number;
            }>(content.metadata || "{}", {});
            const isCompleted = progress[content.id]?.completed ?? false;
            const isFailed =
              metadata.failed === true ||
              (typeof metadata.qualityScore === "number" &&
                metadata.qualityScore === 0);
            const isRegenerating = regeneratingId === content.id;

            return (
              <article
                key={content.id}
                className={`rounded-2xl ${
                  isFailed
                    ? "border-2 border-dashed border-red-200 bg-red-50/30"
                    : "bg-white"
                }`}
              >
                {isFailed && (
                  <div
                    role="alert"
                    className="flex flex-col gap-3 border-b border-red-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <svg
                        aria-hidden="true"
                        className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 9v3m0 3h.01M5 19h14a2 2 0 001.732-3l-7-12a2 2 0 00-3.464 0l-7 12A2 2 0 005 19z"
                        />
                      </svg>
                      <div>
                        <p className="text-sm font-semibold text-red-700">
                          This section failed to generate
                        </p>
                        <p className="mt-0.5 text-xs text-red-600">
                          The AI returned an unparseable response. The
                          learning objective is preserved — retry to try again.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => regenerateSection(content.id)}
                      disabled={isRegenerating}
                      className="flex-shrink-0 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
                    >
                      {isRegenerating ? "Regenerating…" : "Regenerate section"}
                    </button>
                  </div>
                )}
                <details
                  onToggle={(e) => {
                    if (
                      e.currentTarget.open &&
                      !isCompleted &&
                      !isFailed &&
                      onSectionComplete
                    ) {
                      onSectionComplete(content.id);
                    }
                  }}
                >
                  <summary className="flex cursor-pointer items-center justify-between gap-3 p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D8A5A] focus-visible:rounded">
                    <span className="text-base font-semibold text-[#1A1918]">
                      {data.title}
                    </span>
                    <span className="flex items-center gap-2">
                      {isFailed && (
                        <span
                          aria-label="Generation failed"
                          className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700"
                        >
                          ⚠ Failed
                        </span>
                      )}
                      {isCompleted && !isFailed && (
                        <span
                          aria-label="Completed"
                          className="rounded-full bg-[#C8F0D8] px-2.5 py-0.5 text-xs font-semibold text-[#3D8A5A]"
                        >
                          ✓ Done
                        </span>
                      )}
                    </span>
                  </summary>

                  <div className="px-6 pb-6">
                    <div className="prose prose-sm max-w-none text-[#3D3C3A]">
                      <ReactMarkdown
                        remarkPlugins={[remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          code(props) {
                            const { className, children, ...rest } = props as {
                              className?: string;
                              children?: React.ReactNode;
                            };
                            const match = /language-(\w+)/.exec(className || "");
                            const lang = match?.[1];
                            const text = String(children ?? "").replace(
                              /\n$/,
                              ""
                            );
                            if (lang === "mermaid") {
                              return <MermaidDiagram source={text} />;
                            }
                            return (
                              <code className={className} {...rest}>
                                {children}
                              </code>
                            );
                          },
                        }}
                      >
                        {data.body}
                      </ReactMarkdown>
                    </div>

                    {data.audioDescription && (
                      <div
                        className="mt-4 flex items-start gap-3 rounded-xl border border-[#E5E4E1] bg-[#F5F4F1] px-4 py-3"
                        role="note"
                        aria-label="Audio description"
                      >
                        <span aria-hidden="true" className="text-lg">
                          🔊
                        </span>
                        <div>
                          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#9C9B99]">
                            Audio description
                          </h3>
                          <p className="text-sm text-[#3D3C3A]">
                            {data.audioDescription}
                          </p>
                        </div>
                      </div>
                    )}

                    {data.keyTerms?.length > 0 && (
                      <details className="mt-4 rounded-xl border border-[#E5E4E1]">
                        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[#1A1918] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D8A5A] focus-visible:rounded">
                          Key Terms ({data.keyTerms.length})
                        </summary>
                        <dl className="divide-y divide-[#F5F4F1] px-4 pb-3">
                          {data.keyTerms.map((kt) => (
                            <div key={kt.term} className="py-2">
                              <dt className="text-sm font-semibold text-[#1A1918]">
                                {kt.term}
                              </dt>
                              <dd className="text-sm text-[#6D6C6A]">
                                {kt.definition}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}

                    <div className="mt-4 rounded-xl bg-[#F5F4F1] px-4 py-3">
                      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#9C9B99]">
                        Summary
                      </h3>
                      <p className="text-sm text-[#3D3C3A]">{data.summary}</p>
                    </div>

                    <div className="mt-4">
                      <AudioPlayer
                        courseId={courseId}
                        contentId={content.id}
                        transcript={stripMarkdown(data.body)}
                        cachedUrl={metadata.audioUrl}
                      />
                    </div>
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      </div>

      {/* Visual tab */}
      {visualContents.length > 0 && !isBlindOrLowVision && (
        <div
          id="tab-panel-visual"
          role="tabpanel"
          aria-label="Visual content"
          hidden={activeTab !== "visual"}
        >
          <div className="flex flex-col gap-6">
            {visualContents.map((content) => {
              const data = safeParse<{
                images: Array<{
                  url: string;
                  caption: string;
                  altText: string;
                  sectionTitle: string;
                }>;
                sectionTitle: string;
              }>(content.contentData, { images: [], sectionTitle: "" });
              return (
                <section key={content.id} className="rounded-2xl bg-white p-6">
                  <h3 className="mb-4 text-base font-semibold text-[#1A1918]">
                    {data.sectionTitle}
                  </h3>
                  <VisualGallery
                    sectionTitle={data.sectionTitle}
                    images={data.images}
                  />
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* Video tab */}
      {videoContents.length > 0 && (
        <div
          id="tab-panel-video"
          role="tabpanel"
          aria-label="Video content"
          hidden={activeTab !== "video"}
        >
          <div className="flex flex-col gap-6">
            {videoContents.map((content) => {
              const data = safeParse<{
                videoUrl: string;
                sectionTitle: string;
              }>(content.contentData, { videoUrl: "", sectionTitle: "" });
              const meta = safeParse<{ captions?: string }>(
                content.metadata || "{}",
                {}
              );
              return (
                <section key={content.id} className="rounded-2xl bg-white p-6">
                  <h3 className="mb-4 text-base font-semibold text-[#1A1918]">
                    {data.sectionTitle}
                  </h3>
                  <VideoPlayer
                    videoUrl={data.videoUrl}
                    sectionTitle={data.sectionTitle}
                    captions={meta.captions}
                  />
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* Diagrams tab */}
      {diagramContents.length > 0 && !isBlindOrLowVision && (
        <div
          id="tab-panel-diagrams"
          role="tabpanel"
          aria-label="Diagrams"
          hidden={activeTab !== "diagrams"}
        >
          <div className="flex flex-col gap-6">
            {Array.from(diagramsBySection.entries())
              .sort(([a], [b]) => a - b)
              .map(([sectionIndex, items]) => (
                <section
                  key={sectionIndex}
                  className="rounded-2xl bg-white p-6"
                >
                  <h3 className="mb-4 text-base font-semibold text-[#1A1918]">
                    Section {sectionIndex + 1}
                  </h3>
                  <div className="flex flex-col gap-4">
                    {items.map((d) => {
                      if (d.kind === "manim") {
                        return (
                          <div
                            key={d.id}
                            className="rounded-xl border border-[#E5E4E1] bg-[#F5F4F1] p-4"
                          >
                            <p className="mb-2 text-sm font-semibold text-[#1A1918]">
                              Animation (Manim) — rendering coming soon
                            </p>
                            {d.caption && (
                              <p className="mb-2 text-sm text-[#6D6C6A]">
                                {d.caption}
                              </p>
                            )}
                            <details>
                              <summary className="cursor-pointer text-xs font-semibold text-[#3D8A5A]">
                                View code
                              </summary>
                              <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3 text-xs text-[#3D3C3A]">
                                {d.source}
                              </pre>
                            </details>
                          </div>
                        );
                      }
                      return (
                        <MermaidDiagram
                          key={d.id}
                          source={d.source}
                          caption={d.caption}
                        />
                      );
                    })}
                  </div>
                </section>
              ))}
          </div>
        </div>
      )}

      {/* Interactive tab */}
      {interactiveContents.length > 0 && (
        <div
          id="tab-panel-interactive"
          role="tabpanel"
          aria-label="Interactive exercises"
          hidden={activeTab !== "interactive"}
        >
          <div className="flex flex-col gap-6">
            {interactiveContents.map((content) => {
              const data = safeParse<{
                sectionTitle: string;
                exercises: Array<{
                  type: "fill-in-blank" | "multiple-choice" | "short-answer";
                  question: string;
                  sentence?: string;
                  options?: string[];
                  correctAnswer: string | number;
                  hint?: string;
                  explanation: string;
                }>;
              }>(content.contentData, { sectionTitle: "", exercises: [] });
              return (
                <section key={content.id} className="rounded-2xl bg-white p-6">
                  <h3 className="mb-4 text-base font-semibold text-[#1A1918]">
                    {data.sectionTitle}
                  </h3>
                  <InteractiveExercises
                    sectionTitle={data.sectionTitle}
                    exercises={data.exercises}
                  />
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
