"use client";

import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { CourseViewer } from "@/components/courses/course-viewer";
import { GenerationStatus } from "@/components/courses/generation-status";
import { Quiz } from "@/components/courses/quiz";
import { TutorChat } from "@/components/courses/tutor-chat";
import { AlertTriangle, ClipboardCheck, MessageCircle } from "lucide-react";

interface Course {
  id: string;
  title: string;
  description: string | null;
  status: string;
  generationError: string | null;
  isCreator: boolean;
  contents: Array<{
    id: string;
    contentType: string;
    contentData: string;
    metadata: string;
    orderIndex: number;
  }>;
}

interface QuizData {
  questions: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
}

type ProgressMap = Record<
  string,
  { completed: boolean; timeSpent: number; performanceData: unknown }
>;

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  READY: { label: "Ready", bg: "bg-[#C8F0D8]", text: "text-[#3D8A5A]" },
  PROCESSING: { label: "Processing", bg: "bg-[#FEF3E2]", text: "text-[#D4A64A]" },
  DRAFT: { label: "Draft", bg: "bg-[#F5F4F1]", text: "text-[#9C9B99]" },
  ERROR: { label: "Error", bg: "bg-red-100", text: "text-red-600" },
};

export default function CourseDetailPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const [course, setCourse] = useState<Course | null>(null);
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showQuiz, setShowQuiz] = useState(false);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [deleting, setDeleting] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [disabilities, setDisabilities] = useState<string[]>([]);

  const fetchCourse = useCallback(async () => {
    try {
      const [courseRes, progressRes, profileRes] = await Promise.all([
        fetch(`/api/courses/${courseId}`),
        fetch(`/api/courses/${courseId}/progress`),
        fetch(`/api/learning-profile`),
      ]);
      if (!courseRes.ok) {
        router.push("/dashboard/courses");
        return;
      }
      const data = await courseRes.json();
      setCourse(data);
      if (progressRes.ok) {
        const progressData = await progressRes.json();
        setProgress(progressData);
      }
      if (profileRes.ok) {
        const profileData = await profileRes.json();
        if (Array.isArray(profileData?.disabilities)) {
          setDisabilities(profileData.disabilities);
        }
      }
    } catch {
      toast.error("Failed to load course. Redirecting...");
      router.push("/dashboard/courses");
    } finally {
      setLoading(false);
    }
  }, [courseId, router]);

  useEffect(() => {
    fetchCourse();
  }, [fetchCourse]);

  const loadQuiz = async (retake = false) => {
    setLoadingQuiz(true);
    setShowQuiz(true);
    try {
      const url = retake
        ? `/api/courses/${courseId}/quiz?retake=true`
        : `/api/courses/${courseId}/quiz`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setQuiz(data);
      } else {
        setQuiz(null);
      }
    } catch {
      toast.error("Failed to load quiz. Please try again.");
      setQuiz(null);
    } finally {
      setLoadingQuiz(false);
    }
  };

  const handleSectionComplete = useCallback(
    async (contentId: string) => {
      setProgress((prev) => ({
        ...prev,
        [contentId]: { completed: true, timeSpent: 0, performanceData: null },
      }));
      try {
        const res = await fetch(`/api/courses/${courseId}/progress`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contentId, completed: true }),
        });
        if (!res.ok) throw new Error();
      } catch {
        toast.error("Failed to save progress.");
      }
    },
    [courseId]
  );

  const handleDelete = async () => {
    if (!confirm("Delete this course? This cannot be undone.")) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/courses/${courseId}`, { method: "DELETE" });
      if (res.ok) {
        router.push("/dashboard/courses");
      } else {
        toast.error("Failed to delete course");
        setDeleting(false);
      }
    } catch {
      toast.error("Failed to delete course");
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div
        role="region"
        aria-label="Loading course"
        aria-busy="true"
        className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10"
      >
        <Skeleton className="mb-4 h-4 w-32" />
        <Skeleton className="mb-4 h-8 w-2/3" />
        <Skeleton className="mb-8 h-1 w-full" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex-1 space-y-4">
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
          </div>
          <div className="hidden space-y-4 xl:block">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!course) return null;

  const textSections = course.contents.filter((c) => c.contentType === "TEXT");
  const completedCount = textSections.filter(
    (c) => progress[c.id]?.completed
  ).length;
  const totalSections = textSections.length;
  const progressPercent =
    totalSections > 0 ? Math.round((completedCount / totalSections) * 100) : 0;

  // Count sections whose AI generation failed (director set qualityScore=0
  // and stamped metadata.failed). Surface a banner so the user can find and
  // retry them.
  const failedSectionCount = textSections.filter((c) => {
    try {
      const m = JSON.parse(c.metadata || "{}") as {
        failed?: boolean;
        qualityScore?: number;
      };
      return m.failed === true || m.qualityScore === 0;
    } catch {
      return false;
    }
  }).length;

  const cfg = STATUS_CONFIG[course.status] ?? STATUS_CONFIG.DRAFT;

  // Collect key terms from all sections, deduplicated, up to 8
  const keyTerms = (() => {
    const seen = new Set<string>();
    const terms: { term: string; definition: string }[] = [];
    for (const c of textSections) {
      try {
        const data = JSON.parse(c.contentData) as {
          keyTerms?: { term: string; definition: string }[];
        };
        for (const kt of data.keyTerms ?? []) {
          if (!seen.has(kt.term.toLowerCase())) {
            seen.add(kt.term.toLowerCase());
            terms.push(kt);
          }
        }
      } catch { /* skip */ }
    }
    return terms.slice(0, 8);
  })();

  // Section titles for TOC — show all sections
  const sectionTitles = textSections.map((c) => {
    try {
      return (JSON.parse(c.contentData) as { title: string }).title;
    } catch {
      return "";
    }
  });

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2">
        <Link
          href="/dashboard/courses"
          className="text-sm text-[#9C9B99] hover:text-[#6D6C6A] transition-colors"
        >
          My Courses
        </Link>
        <span className="text-sm text-[#D1D0CD]">›</span>
        <span className="text-sm font-medium text-[#1A1918] line-clamp-1">
          {course.title}
        </span>
      </nav>

      {/* Header */}
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-balance text-2xl font-bold leading-tight tracking-normal text-[#1A1918] sm:text-[30px]">
            {course.title}
          </h1>
          {course.description && (
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#6D6C6A]">
              {course.description}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${cfg.bg} ${cfg.text}`}
            >
              {cfg.label}
            </span>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="rounded-full border border-red-200 px-3.5 py-1.5 text-xs font-medium text-red-500 transition-colors hover:border-red-300 hover:bg-red-50 disabled:opacity-50"
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </div>
        {course.status === "READY" && (
          <div className="flex flex-wrap items-center gap-2 lg:flex-shrink-0">
            <button
              onClick={() => setTutorOpen(true)}
              className="flex items-center gap-2 rounded-full bg-[#EBF7F0] px-5 py-2.5 text-sm font-semibold text-[#3D8A5A] transition-opacity hover:opacity-80"
            >
              <MessageCircle aria-hidden="true" className="h-4 w-4" />
              Ask tutor
            </button>
            <button
              onClick={() => loadQuiz(false)}
              className="flex items-center gap-2 rounded-full bg-[#1A1918] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-80"
            >
              <ClipboardCheck aria-hidden="true" className="h-4 w-4" />
              Take quiz
            </button>
          </div>
        )}
      </div>

      {/* Failed-sections banner */}
      {course.status === "READY" && failedSectionCount > 0 && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500"
          />
          <div className="flex-1">
            <p className="text-sm font-semibold text-red-700">
              {failedSectionCount === 1
                ? "1 section failed to generate"
                : `${failedSectionCount} sections failed to generate`}
            </p>
            <p className="mt-0.5 text-xs text-red-600">
              Scroll down to find sections marked “Failed” and click “Regenerate section” to retry.
            </p>
          </div>
        </div>
      )}

      {/* Progress bar */}
      {course.status === "READY" && totalSections > 0 && (
        <div className="mb-5 flex flex-col gap-1.5">
          <span className="text-xs text-[#9C9B99]">{progressPercent}% complete</span>
          <div
            className="h-1 w-full overflow-hidden rounded-full bg-[#E5E4E1]"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Course progress: ${progressPercent}%`}
          >
            <div
              className="h-full rounded-full bg-[#3D8A5A] transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Not ready */}
      {course.status !== "READY" && (
        <div className="mt-4">
          <GenerationStatus
            courseId={course.id}
            initialStatus={course.status}
            onReady={fetchCourse}
            isCreator={course.isCreator}
          />
          {course.status === "ERROR" && (
            <div className="mt-3">
              <p className="text-xs text-red-500">
                You can delete this course and create a new one with the same materials.
              </p>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="mt-3 rounded-full bg-red-100 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-200 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Delete this course"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ready — tabs + content */}
      {course.status === "READY" && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          {/* Left — course content */}
          <div className="min-w-0 flex-1">
            <CourseViewer
              courseId={course.id}
              contents={course.contents}
              progress={progress}
              onSectionComplete={handleSectionComplete}
              learnerDisabilities={disabilities}
              onSectionRegenerated={fetchCourse}
            />

            {/* Quiz section */}
            {showQuiz && (
              <div className="mt-10 rounded-2xl border border-[#E8E6E1] bg-white p-5 shadow-sm sm:p-6">
                <h2 className="mb-4 text-lg font-bold text-[#1A1918]">Quiz</h2>
                {loadingQuiz ? (
                  <div className="space-y-4" aria-live="polite" aria-busy="true">
                    <div className="h-4 w-1/3 animate-pulse rounded-full bg-[#E5E4E1]" />
                    <div className="h-24 w-full animate-pulse rounded-xl bg-[#F5F4F1]" />
                    <div className="h-24 w-full animate-pulse rounded-xl bg-[#F5F4F1]" />
                    <div className="h-24 w-full animate-pulse rounded-xl bg-[#F5F4F1]" />
                  </div>
                ) : quiz ? (
                  <Quiz
                    courseId={course.id}
                    questions={quiz.questions}
                    onRetake={() => loadQuiz(true)}
                  />
                ) : (
                  <p role="alert" className="text-sm text-red-600">
                    Failed to load quiz. Please try again later.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Right panel */}
          <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-6 xl:self-start">
            {/* TOC */}
            {sectionTitles.length > 0 && (
              <div className="rounded-2xl border border-[#E8E6E1] bg-white p-5 shadow-sm">
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-[#9C9B99]">
                  On this page
                </p>
                <div className="flex flex-col gap-1">
                  {sectionTitles.map((title, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        document
                          .getElementById(`section-${textSections[i].id}`)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#F5F4F1] ${
                        i === 0 ? "bg-[#EBF7F0]" : ""
                      }`}
                    >
                      <span
                        className={`h-3.5 w-0.5 flex-shrink-0 rounded-full ${
                          i === 0 ? "bg-[#3D8A5A]" : "bg-[#E5E4E1]"
                        }`}
                      />
                      <span
                        className={`min-w-0 text-sm leading-snug ${
                          i === 0
                            ? "font-semibold text-[#3D8A5A]"
                            : "text-[#6D6C6A]"
                        }`}
                      >
                        {title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Progress card */}
            {totalSections > 0 && (
              <div className="rounded-2xl bg-[#3D8A5A] p-5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#C8F0D8]">
                  Your Progress
                </p>
                <p className="mb-1 text-4xl font-bold text-white">
                  {progressPercent}%
                </p>
                <p className="mb-4 text-sm text-[#C8F0D8]">
                  {completedCount} of {totalSections} sections complete
                </p>
                <div
                  className="h-1 w-full overflow-hidden rounded-full"
                  style={{ background: "rgba(255,255,255,0.25)" }}
                >
                  <div
                    className="h-full rounded-full bg-white transition-all"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Key terms */}
            {keyTerms.length > 0 && (
              <div className="rounded-2xl border border-[#E8E6E1] bg-white p-5 shadow-sm">
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-[#9C9B99]">
                  Key Terms
                </p>
                <div className="flex flex-col gap-2">
                  {keyTerms.map((kt) => (
                    <div
                      key={kt.term}
                      className="flex flex-col gap-0.5 rounded-lg bg-[#F5F4F1] px-3 py-2.5"
                    >
                      <span className="text-sm font-semibold text-[#1A1918]">
                        {kt.term}
                      </span>
                      <span className="text-xs text-[#6D6C6A]">
                        {kt.definition}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {tutorOpen && course.status === "READY" && (
        <TutorChat
          courseId={course.id}
          courseTitle={course.title}
          onClose={() => setTutorOpen(false)}
        />
      )}
    </div>
  );
}
