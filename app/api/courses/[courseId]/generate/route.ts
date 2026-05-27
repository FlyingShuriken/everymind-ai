import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUserByClerkId } from "@/lib/db/users";
import { getCourse, updateCourse } from "@/lib/db/courses";
import {
  createCourseContent,
  updateCourseContent,
} from "@/lib/db/course-contents";
import { getStudentProfile } from "@/lib/db/student-profiles";
import { produceLearningExperience } from "@/lib/ai/studio";
import type { LearnerProfile, RenderedVisual } from "@/lib/ai/studio";
import { summarizeSources } from "@/lib/ai/studio/summarize-sources";
import { withConcurrency } from "@/lib/ai/studio/utils";
import { generateSpeech } from "@/lib/ai/tts";
import { generateSectionImages } from "@/lib/ai/imagen";
import { generateSectionVideo } from "@/lib/ai/veo";
import { generateCaptions } from "@/lib/ai/captions";
import { extractContent, extractPageChunks } from "@/lib/documents/extract";
import { storageGet } from "@/lib/storage";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 300;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await params;

  const user = await getUserByClerkId(clerkId);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const course = await getCourse(courseId);
  if (!course || course.creatorId !== user.id) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const limit = checkRateLimit(user.id, {
    bucket: "generate",
    max: 3,
    windowMs: 60 * 60_000,
  });
  if (!limit.success) {
    return new NextResponse(
      JSON.stringify({
        error: "Rate limit exceeded",
        retryAfterSec: limit.retryAfterSec,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(limit.retryAfterSec ?? 60),
        },
      },
    );
  }

  if (course.status !== "DRAFT") {
    return NextResponse.json(
      { error: "Course already generated or in progress" },
      { status: 400 },
    );
  }

  const studentProfile = course.studentProfileId
    ? await getStudentProfile(course.studentProfileId)
    : null;

  await updateCourse(courseId, { status: "PROCESSING" });

  try {
    const sources = JSON.parse(course.sourceMaterials as string) as Array<{
      type: string;
      url?: string;
      text?: string;
    }>;

    const DOCX_MIME =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const PDF_MIME = "application/pdf";

    const fileSources = sources.filter((s) => s.type === "file" && s.url);
    const textSources = sources.filter((s) => s.type === "topic");

    const fileInputs = await Promise.all(
      fileSources.map(async (source) => {
        const buffer = await storageGet(source.url!);
        const mimeType = source.url!.endsWith(".docx") ? DOCX_MIME : PDF_MIME;
        if (mimeType === PDF_MIME) {
          return {
            type: "pdf" as const,
            chunks: await extractPageChunks(buffer),
          };
        }
        const extracted = await extractContent(buffer, mimeType);
        return { type: "text" as const, text: extracted.text ?? "" };
      }),
    );

    const filePdfs = fileInputs
      .filter((f) => f.type === "pdf")
      .map((f) => f.chunks!);

    const textParts = [
      ...textSources.map((s) => s.text ?? ""),
      ...fileInputs.filter((f) => f.type === "text").map((f) => f.text!),
    ].filter(Boolean);

    if (!textParts.length && !filePdfs.length) {
      throw new Error("No content could be extracted from source materials");
    }

    // Pass 1: summarize sources into grounding strings
    const sourceSummaries = await summarizeSources({
      filePdfs: filePdfs.length ? filePdfs : undefined,
      text: textParts.length ? textParts.join("\n\n") : undefined,
    });

    const learnerProfile: LearnerProfile = studentProfile
      ? {
          disabilities: studentProfile.disabilities as string[],
          preferences: studentProfile.preferences as string[],
          accessibilityNeeds: studentProfile.accessibilityNeeds as {
            fontSize: string;
            highContrast: boolean;
            reducedMotion: boolean;
            screenReaderOptimized: boolean;
          },
        }
      : {
          disabilities: [],
          preferences: [],
          accessibilityNeeds: {
            fontSize: "default",
            highContrast: false,
            reducedMotion: false,
            screenReaderOptimized: false,
          },
        };

    // Run the multi-agent studio
    const studio = await produceLearningExperience({
      sources: sourceSummaries,
      profile: learnerProfile,
    });

    const { outline, sections, quiz, exercises, qualityReport } = studio;

    await updateCourse(courseId, {
      title: outline.title,
      description: outline.description,
    });

    // Save TEXT sections — isolate per-section persist failures so one bad
    // write doesn't abort the rest. `textContentIds` holds either the new
    // content id or null for failed sections (consumers should skip nulls).
    const textContentIds: (string | null)[] = [];
    for (let i = 0; i < sections.length; i++) {
      const final = sections[i];
      const contentData = {
        title: final.draft.title,
        body: final.draft.body,
        summary: final.draft.summary,
        keyTerms: final.draft.keyTerms,
        ...(final.audioDescription
          ? { audioDescription: final.audioDescription }
          : {}),
      };
      const metadata = {
        outlineSection: final.outline,
        domain: final.draft.domain,
        qualityScore: final.qualityScore,
        revisions: final.revisions,
        // qualityScore === 0 is the director's marker for hard subject-expert
        // failure. The UI uses this flag to render a "Regenerate" button.
        failed: final.qualityScore === 0,
        ...(final.audioDescription
          ? { audioDescription: final.audioDescription }
          : {}),
      };
      try {
        const content = await createCourseContent(courseId, {
          contentType: "TEXT",
          contentData: JSON.stringify(contentData),
          metadata: JSON.stringify(metadata),
          orderIndex: i,
        });
        textContentIds.push(content.id);
      } catch (err) {
        console.error(
          `[generate] persist failed for section ${i} "${final.draft.title}":`,
          err,
        );
        textContentIds.push(null);
      }
    }

    // Save DIAGRAM / MANIM visuals as their own content rows
    const diagramTask = async () => {
      for (let i = 0; i < sections.length; i++) {
        for (const visual of sections[i].visuals) {
          try {
            if (visual.spec.kind === "mermaid" && visual.source) {
              await createCourseContent(courseId, {
                contentType: "DIAGRAM",
                contentData: JSON.stringify({
                  kind: "mermaid",
                  source: visual.source,
                  caption: visual.spec.caption ?? visual.spec.concept,
                  sectionIndex: i,
                }),
                metadata: JSON.stringify({ sectionIndex: i }),
                orderIndex: i,
              });
            } else if (visual.spec.kind === "manim" && visual.source) {
              await createCourseContent(courseId, {
                contentType: "MANIM",
                contentData: JSON.stringify({
                  kind: "manim",
                  code: visual.source,
                  caption: visual.spec.caption ?? visual.spec.concept,
                  sectionIndex: i,
                  renderStatus: visual.renderStatus ?? "code-only",
                }),
                metadata: JSON.stringify({ sectionIndex: i }),
                orderIndex: i,
              });
            }
          } catch (err) {
            console.error(
              `[generate] Diagram persist failed for section ${i}:`,
              err,
            );
          }
        }
      }
    };

    // Save QUIZ
    const quizTask = async () => {
      try {
        await createCourseContent(courseId, {
          contentType: "QUIZ",
          contentData: JSON.stringify(quiz),
          metadata: JSON.stringify({}),
          orderIndex: sections.length,
        });
      } catch (err) {
        console.error("[generate] Quiz persist failed:", err);
      }
    };

    // Per-section TTS
    const ttsTask = async () => {
      await withConcurrency(
        sections.map((final, i) => async () => {
          const contentId = textContentIds[i];
          if (!contentId) return; // section persist failed earlier; skip
          try {
            const audioUrl = await generateSpeech(
              `${final.draft.title}. ${final.draft.body}`,
              contentId,
            );
            await updateCourseContent(courseId, contentId, {
              metadata: JSON.stringify({
                outlineSection: final.outline,
                domain: final.draft.domain,
                qualityScore: final.qualityScore,
                revisions: final.revisions,
                failed: final.qualityScore === 0,
                audioUrl,
                ...(final.audioDescription
                  ? { audioDescription: final.audioDescription }
                  : {}),
              }),
            });
          } catch (err) {
            console.error(`[generate] TTS failed for section ${i}:`, err);
          }
        }),
        3,
      );
    };

    const outputModes = (studentProfile?.outputModes ?? []) as string[];

    // Imagen visuals (deferred from studio)
    const visualTask = async () => {
      if (!outputModes.includes("visual")) return;
      await withConcurrency(
        sections.map((final, i) => async () => {
          // Only run Imagen if the visual director explicitly asked for it,
          // OR if no visuals were planned at all (legacy behaviour fallback).
          const wantsImagen =
            final.visuals.some(
              (v: RenderedVisual) => v.spec.kind === "imagen",
            ) || final.visuals.length === 0;
          if (!wantsImagen) return;
          try {
            const images = await generateSectionImages(
              final.draft.title,
              final.draft.body,
              outline.title,
              i,
            );
            if (images.length > 0) {
              await createCourseContent(courseId, {
                contentType: "VISUAL",
                contentData: JSON.stringify({
                  images,
                  sectionTitle: final.draft.title,
                }),
                metadata: JSON.stringify({ sectionIndex: i }),
                orderIndex: i,
              });
            }
          } catch (err) {
            console.error(
              `[generate] Visual generation failed for section ${i}:`,
              err,
            );
          }
        }),
        2,
      );
    };

    // Veo videos + captions
    const videoTask = async () => {
      if (!outputModes.includes("video")) return;
      await withConcurrency(
        sections.map((final, i) => async () => {
          try {
            const videoUrl = await generateSectionVideo(
              final.draft.title,
              final.draft.summary,
              outline.title,
              i,
            );

            let captions = "";
            try {
              captions = await generateCaptions(
                `${final.draft.title}. ${final.draft.body}`,
                30,
              );
            } catch (err) {
              console.error(
                `[generate] Caption generation failed for section ${i}:`,
                err,
              );
            }

            await createCourseContent(courseId, {
              contentType: "VIDEO",
              contentData: JSON.stringify({
                videoUrl,
                sectionTitle: final.draft.title,
              }),
              metadata: JSON.stringify({
                sectionIndex: i,
                ...(captions ? { captions } : {}),
              }),
              orderIndex: i,
            });
          } catch (err) {
            console.error(
              `[generate] Video generation failed for section ${i}:`,
              err,
            );
          }
        }),
        1,
      );
    };

    // Interactive exercises — produced by the assessment-designer agent
    const interactiveTask = async () => {
      if (!outputModes.includes("interactive")) return;
      await Promise.allSettled(
        exercises.map(async (exercise, i) => {
          try {
            await createCourseContent(courseId, {
              contentType: "INTERACTIVE",
              contentData: JSON.stringify(exercise),
              metadata: JSON.stringify({ sectionIndex: i }),
              orderIndex: i,
            });
          } catch (err) {
            console.error(
              `[generate] Interactive persist failed for section ${i}:`,
              err,
            );
          }
        }),
      );
    };

    await Promise.allSettled([
      diagramTask(),
      quizTask(),
      ttsTask(),
      visualTask(),
      videoTask(),
      interactiveTask(),
    ]);

    // Ship even if some sections failed — the course is still useful for the
    // rest. The UI can surface a "retry section" affordance based on the
    // placeholder body the director left behind.
    await updateCourse(courseId, { status: "READY" });

    console.log(
      `[generate] complete — avgScore=${qualityReport.averageScore.toFixed(2)} revised=${qualityReport.sectionsRevised} failed=${qualityReport.failedSections}`,
    );

    return NextResponse.json({ status: "READY", qualityReport });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Generation failed";
    await updateCourse(courseId, { status: "ERROR", generationError: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
