import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUserByClerkId } from "@/lib/db/users";
import { getCourse } from "@/lib/db/courses";
import {
  getCourseContent,
  updateCourseContent,
} from "@/lib/db/course-contents";
import { getStudentProfile } from "@/lib/db/student-profiles";
import { writeSection } from "@/lib/ai/studio/agents/subject-expert";
import { adaptForLearner } from "@/lib/ai/studio/agents/accessibility-editor";
import { scoreSection } from "@/lib/ai/studio/agents/pedagogical-critic";
import {
  loadSourceSummaries,
  buildLearnerProfile,
} from "@/lib/ai/studio/build-sources";
import type { SectionOutline } from "@/lib/ai/studio";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { safeJsonParse } from "@/lib/ai/parse-json";

export const maxDuration = 120;

/**
 * Re-generate a single TEXT section after the original generation failed
 * (or produced poor output). Stores fresh contentData + metadata.failed=false.
 *
 * Auth: course creator only.
 * Rate limit: 10 per hour per user (per-section retries are cheaper than a
 * full course generation but should still be throttled).
 */
export async function POST(
  _request: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; contentId: string }> },
) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId, contentId } = await params;

  const user = await getUserByClerkId(clerkId);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const course = await getCourse(courseId);
  if (!course || course.creatorId !== user.id) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const limit = checkRateLimit(user.id, {
    bucket: "regenerate-section",
    max: 10,
    windowMs: 60 * 60_000,
  });
  if (!limit.success) {
    return new NextResponse(
      JSON.stringify({
        error: "Too many section regenerations. Try again shortly.",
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

  const content = await getCourseContent(courseId, contentId);
  if (!content) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }
  if (content.contentType !== "TEXT") {
    return NextResponse.json(
      { error: "Only TEXT sections can be regenerated" },
      { status: 400 },
    );
  }

  const metadata = safeJsonParse<{
    outlineSection?: SectionOutline;
    domain?: string;
    audioDescription?: string;
  }>(content.metadata as string, {});
  const outlineSection = metadata.outlineSection;
  if (!outlineSection) {
    return NextResponse.json(
      {
        error:
          "Section is missing its outline metadata and cannot be regenerated automatically.",
      },
      { status: 400 },
    );
  }

  try {
    // Resolve learner profile (studentProfile → fallback default).
    const studentProfile = course.studentProfileId
      ? await getStudentProfile(course.studentProfileId)
      : null;
    const profile = buildLearnerProfile(
      studentProfile
        ? {
            disabilities: studentProfile.disabilities as string[],
            preferences: studentProfile.preferences as string[],
            accessibilityNeeds:
              studentProfile.accessibilityNeeds as {
                fontSize: string;
                highContrast: boolean;
                reducedMotion: boolean;
                screenReaderOptimized: boolean;
              },
          }
        : null,
    );

    // Re-summarize sources. Slightly redundant but keeps the retry path
    // self-contained — there's no per-course summary cache yet.
    const sources = await loadSourceSummaries(course);

    // Generate the section.
    const draft = await writeSection({
      courseTitle: course.title,
      section: outlineSection,
      sources,
      profile,
    });

    // Score it. Tolerate critic failure.
    let qualityScore = 7;
    try {
      const critique = await scoreSection(
        draft,
        outlineSection.learningObjective,
      );
      qualityScore = critique.score;
    } catch (err) {
      console.warn(
        `[regenerate-section] critic failed: ${(err as Error).message}`,
      );
    }

    // Accessibility adapt. Tolerate failure.
    let body = draft.body;
    let summary = draft.summary;
    let audioDescription: string | undefined;
    try {
      const adapted = await adaptForLearner(draft, profile);
      body = adapted.body;
      summary = adapted.summary;
      audioDescription = adapted.audioDescription;
    } catch (err) {
      console.warn(
        `[regenerate-section] accessibility editor failed: ${(err as Error).message}`,
      );
    }

    const contentData = {
      title: draft.title,
      body,
      summary,
      keyTerms: draft.keyTerms,
      ...(audioDescription ? { audioDescription } : {}),
    };
    const newMetadata = {
      outlineSection,
      domain: draft.domain,
      qualityScore,
      revisions: 0,
      failed: false,
      regeneratedAt: new Date().toISOString(),
      ...(audioDescription ? { audioDescription } : {}),
    };

    await updateCourseContent(courseId, contentId, {
      contentData: JSON.stringify(contentData),
      metadata: JSON.stringify(newMetadata),
    });

    return NextResponse.json({
      ok: true,
      qualityScore,
      regeneratedAt: newMetadata.regeneratedAt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Regeneration failed";
    console.error(
      `[regenerate-section] ${courseId}/${contentId} failed: ${msg}`,
    );
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
