import Link from "next/link";

interface CourseCardProps {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  createdAt: string;
  progressPercent?: number;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  READY: { label: "Ready", bg: "bg-[#C8F0D8]", text: "text-[#3D8A5A]" },
  PROCESSING: { label: "Processing", bg: "bg-[#FEF3E2]", text: "text-[#D4A64A]" },
  DRAFT: { label: "Draft", bg: "bg-[#F5F4F1]", text: "text-[#9C9B99]" },
  ERROR: { label: "Generation failed", bg: "bg-red-100", text: "text-red-600" },
};

function getRelativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);

  if (diffSecs < 60) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffWeeks === 1) return "1 week ago";
  if (diffWeeks < 5) return `${diffWeeks} weeks ago`;
  if (diffMonths === 1) return "1 month ago";
  if (diffMonths < 12) return `${diffMonths} months ago`;
  return new Date(dateStr).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function CourseCard({
  id,
  title,
  description,
  status,
  createdAt,
  progressPercent,
}: CourseCardProps) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.DRAFT;
  const isError = status === "ERROR";

  return (
    <Link
      href={`/dashboard/courses/${id}`}
      className={`flex flex-col gap-3 rounded-2xl bg-white p-6 transition-shadow hover:shadow-sm ${
        isError ? "ring-2 ring-red-300" : ""
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold ${cfg.bg} ${cfg.text}`}
        >
          {cfg.label}
        </span>
        {isError && (
          <svg
            className="h-4 w-4 text-red-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-label="This course needs attention"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
            />
          </svg>
        )}
      </div>
      <span className="text-base font-semibold leading-snug text-[#1A1918]">
        {title}
      </span>
      {isError && (
        <span className="text-xs text-red-500">
          Content generation failed — please recreate this course.
        </span>
      )}
      {!isError && description && (
        <span className="line-clamp-2 text-sm text-[#6D6C6A]">{description}</span>
      )}
      <span className="text-xs text-[#9C9B99]">{getRelativeTime(createdAt)}</span>
      {progressPercent !== undefined && status === "READY" && (
        <div className="mt-1 flex items-center gap-3">
          <div
            className="h-1 flex-1 overflow-hidden rounded-full bg-[#E5E4E1]"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${progressPercent}% complete`}
          >
            <div
              className="h-full rounded-full bg-[#3D8A5A] transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-xs font-medium text-[#9C9B99]">
            {progressPercent}%
          </span>
        </div>
      )}
    </Link>
  );
}
