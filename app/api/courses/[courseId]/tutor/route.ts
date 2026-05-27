import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUserByClerkId } from "@/lib/db/users";
import { getCourse } from "@/lib/db/courses";
import { getCourseContents } from "@/lib/db/course-contents";
import { getStudentProfile } from "@/lib/db/student-profiles";
import { getLearningProfile } from "@/lib/db/learning-profiles";
import {
  streamTutorReply,
  type TutorHistoryTurn,
  type TutorLearnerProfile,
  type TutorSection,
} from "@/lib/ai/tutor";
import { checkRateLimit } from "@/lib/security/rate-limit";

const MAX_HISTORY_TURNS = 8;
const MAX_TURN_CHARS = 4000;
const MAX_TOTAL_HISTORY_CHARS = 20_000;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sse(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

export async function POST(
  request: Request,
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
  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  if (course.creatorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const limit = checkRateLimit(user.id, {
    bucket: "tutor",
    max: 20,
    windowMs: 60_000,
  });
  if (!limit.success) {
    return new NextResponse(
      JSON.stringify({
        error: "Too many tutor requests. Try again shortly.",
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

  let body: { history?: TutorHistoryTurn[]; message?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }
  // History hardening: cap turn count, per-turn length, and total bytes.
  let totalChars = 0;
  const history: TutorHistoryTurn[] = Array.isArray(body.history)
    ? body.history
        .filter(
          (h): h is TutorHistoryTurn =>
            !!h &&
            (h.role === "user" || h.role === "model") &&
            typeof h.text === "string" &&
            h.text.trim().length > 0,
        )
        .map((h) => ({ role: h.role, text: h.text.slice(0, MAX_TURN_CHARS) }))
        .slice(-MAX_HISTORY_TURNS)
        .filter((h) => {
          totalChars += h.text.length;
          return totalChars <= MAX_TOTAL_HISTORY_CHARS;
        })
    : [];

  // Load section summaries (TEXT only)
  const rawContents = await getCourseContents(courseId);
  const sections: TutorSection[] = rawContents
    .filter((c) => c.contentType === "TEXT")
    .map((c) => {
      try {
        const data = JSON.parse(c.contentData) as {
          title?: string;
          summary?: string;
        };
        return {
          title: data.title ?? "Untitled section",
          summary: data.summary ?? "",
        };
      } catch {
        return { title: "Untitled section", summary: "" };
      }
    });

  // Learner profile: prefer student profile if attached, else learning profile
  let learnerProfile: TutorLearnerProfile = null;
  if (course.studentProfileId) {
    const sp = await getStudentProfile(course.studentProfileId);
    if (sp) {
      learnerProfile = {
        disabilities: sp.disabilities,
        preferences: sp.preferences,
      };
    }
  }
  if (!learnerProfile) {
    const lp = await getLearningProfile(user.id);
    if (lp) {
      learnerProfile = {
        disabilities: lp.disabilities,
        preferences: lp.preferences,
      };
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        const gen = streamTutorReply({
          course: { title: course.title, description: course.description },
          contents: sections,
          learnerProfile,
          history,
          userMessage: message,
        });
        for await (const chunk of gen) {
          controller.enqueue(encoder.encode(sse({ text: chunk })));
        }
        controller.enqueue(encoder.encode(sse({ done: true })));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Tutor stream failed";
        controller.enqueue(encoder.encode(sse({ error: msg })));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
