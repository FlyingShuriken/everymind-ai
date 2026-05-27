"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Headphones,
  ListChecks,
} from "lucide-react";
import { AudioPlayer } from "./audio-player";
import { VisualGallery } from "./visual-gallery";
import { VideoPlayer } from "./video-player";
import { InteractiveExercises } from "./interactive-exercises";
import { LearningMarkdown, MermaidDiagram } from "./learning-markdown";
import { cn } from "@/lib/utils";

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
  const [openSectionIds, setOpenSectionIds] = useState<Set<string>>(() => {
    const firstTextSection = contents.find((c) => c.contentType === "TEXT");
    return firstTextSection ? new Set([firstTextSection.id]) : new Set();
  });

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
    (c) => c.contentType === "DIAGRAM" || c.contentType === "MANIM",
  );

  const availableTabs = useMemo<Tab[]>(() => {
    const tabs: Tab[] = ["text"];
    if (visualContents.length > 0 && !isBlindOrLowVision) tabs.push("visual");
    if (videoContents.length > 0) tabs.push("video");
    if (diagramContents.length > 0 && !isBlindOrLowVision) {
      tabs.push("diagrams");
    }
    if (interactiveContents.length > 0) tabs.push("interactive");
    return tabs;
  }, [
    diagramContents.length,
    interactiveContents.length,
    isBlindOrLowVision,
    videoContents.length,
    visualContents.length,
  ]);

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
      code?: string;
      caption?: string;
      sectionIndex?: number;
    }>(d.contentData, {});
    const idx = parsed.sectionIndex ?? 0;
    const list = diagramsBySection.get(idx) ?? [];
    list.push({
      id: d.id,
      kind: parsed.kind ?? "mermaid",
      source: parsed.source ?? parsed.code ?? "",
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
          <ul role="tablist" className="flex overflow-x-auto">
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
                    className={`relative flex flex-shrink-0 flex-col items-center px-5 pb-0 pt-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D8A5A] ${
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
        <div className="flex flex-col gap-5">
          {textSections.map((content, sectionIndex) => {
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
              outlineSection?: {
                learningObjective?: string;
                keyPoints?: string[];
              };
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
                id={`section-${content.id}`}
                className={cn(
                  "scroll-mt-24 overflow-hidden rounded-2xl border shadow-sm",
                  isFailed
                    ? "border-dashed border-red-200 bg-red-50/40"
                    : "border-[#E8E6E1] bg-white",
                )}
              >
                {isFailed && (
                  <div
                    role="alert"
                    className="flex flex-col gap-3 border-b border-red-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        aria-hidden="true"
                        className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500"
                      />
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
                  className="group"
                  open={openSectionIds.has(content.id)}
                  onToggle={(e) => {
                    const isOpen = e.currentTarget.open;
                    setOpenSectionIds((prev) => {
                      const next = new Set(prev);
                      if (isOpen) {
                        next.add(content.id);
                      } else {
                        next.delete(content.id);
                      }
                      return next;
                    });
                    if (
                      isOpen &&
                      !isCompleted &&
                      !isFailed &&
                      onSectionComplete
                    ) {
                      onSectionComplete(content.id);
                    }
                  }}
                >
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3D8A5A] sm:px-7 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="mb-1 block text-xs font-semibold uppercase text-[#6D6C6A]">
                        Section {sectionIndex + 1}
                      </span>
                      <span className="block text-lg font-semibold leading-snug text-[#1A1918]">
                        {data.title}
                      </span>
                    </span>
                    <span className="flex flex-shrink-0 items-center gap-2 pt-0.5">
                      {isFailed && (
                        <span
                          aria-label="Generation failed"
                          className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700"
                        >
                          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                          Failed
                        </span>
                      )}
                      {isCompleted && !isFailed && (
                        <span
                          aria-label="Completed"
                          className="inline-flex items-center gap-1 rounded-full bg-[#C8F0D8] px-2.5 py-1 text-xs font-semibold text-[#2F7650]"
                        >
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                          Done
                        </span>
                      )}
                      <ChevronDown
                        aria-hidden="true"
                        className="h-5 w-5 text-[#9C9B99] transition-transform group-open:rotate-180"
                      />
                    </span>
                  </summary>

                  <div className="border-t border-[#F0EFEC] px-5 pb-6 pt-5 sm:px-7 sm:pb-7">
                    {metadata.outlineSection?.learningObjective && (
                      <div className="mb-6 rounded-lg border border-[#D8EBDD] bg-[#F3FBF5] px-4 py-3">
                        <p className="mb-1 text-xs font-semibold uppercase text-[#2F7650]">
                          Learning objective
                        </p>
                        <p className="text-sm leading-relaxed text-[#254635]">
                          {metadata.outlineSection.learningObjective}
                        </p>
                      </div>
                    )}

                    <LearningMarkdown>{data.body}</LearningMarkdown>

                    {metadata.outlineSection?.keyPoints?.length ? (
                      <div className="mt-6 rounded-lg border border-[#E5E4E1] bg-white px-4 py-3">
                        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-[#6D6C6A]">
                          <ListChecks aria-hidden="true" className="h-4 w-4" />
                          What this section covers
                        </p>
                        <ul className="space-y-1.5 pl-5 text-sm leading-relaxed text-[#3D3C3A]">
                          {metadata.outlineSection.keyPoints.map((point) => (
                            <li key={point} className="list-disc pl-1">
                              {point}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {data.summary && (
                      <div className="mt-6 rounded-lg bg-[#F5F4F1] px-4 py-3">
                        <h3 className="mb-2 text-xs font-semibold uppercase text-[#6D6C6A]">
                          Summary
                        </h3>
                        <LearningMarkdown compact>{data.summary}</LearningMarkdown>
                      </div>
                    )}

                    {data.audioDescription && (
                      <div
                        className="mt-5 flex items-start gap-3 rounded-lg border border-[#E5E4E1] bg-[#F5F4F1] px-4 py-3"
                        role="note"
                        aria-label="Audio description"
                      >
                        <Headphones
                          aria-hidden="true"
                          className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#3D8A5A]"
                        />
                        <div>
                          <h3 className="mb-1 text-xs font-semibold uppercase text-[#6D6C6A]">
                            Audio description
                          </h3>
                          <LearningMarkdown compact>
                            {data.audioDescription}
                          </LearningMarkdown>
                        </div>
                      </div>
                    )}

                    {data.keyTerms?.length > 0 && (
                      <details className="mt-5 rounded-lg border border-[#E5E4E1] bg-white">
                        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-[#1A1918] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3D8A5A] [&::-webkit-details-marker]:hidden">
                          Key terms ({data.keyTerms.length})
                        </summary>
                        <dl className="divide-y divide-[#F5F4F1] px-4 pb-3">
                          {data.keyTerms.map((kt) => (
                            <div key={kt.term} className="py-3">
                              <dt className="text-sm font-semibold text-[#1A1918]">
                                {kt.term}
                              </dt>
                              <dd className="mt-1 text-sm leading-relaxed text-[#6D6C6A]">
                                {kt.definition}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}

                    <div className="mt-5">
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
