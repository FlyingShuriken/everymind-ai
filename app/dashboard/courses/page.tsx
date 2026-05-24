"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CourseCard } from "@/components/courses/course-card";

interface Course {
  id: string;
  title: string;
  description: string | null;
  status: string;
  createdAt: string;
}

export default function CoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "READY" | "PROCESSING" | "DRAFT">("all");

  useEffect(() => {
    fetch("/api/courses")
      .then((r) => r.ok ? r.json() : [])
      .then((data: Course[]) => {
        setCourses(data.filter((c) => c.status !== "ERROR"));
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const filtered = courses.filter((c) => {
    const matchesQuery = c.title.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === "all" || c.status === filter;
    return matchesQuery && matchesFilter;
  });

  return (
    <div className="px-14 py-12">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-[28px] font-bold text-[#1A1918]">My Courses</h1>
        <Link
          href="/dashboard/courses/new"
          className="flex items-center gap-2 rounded-full bg-[#3D8A5A] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          + New course
        </Link>
      </div>

      {/* Search + filter row */}
      {!loading && courses.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9C9B99]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
            <input
              type="search"
              placeholder="Search courses…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-full border border-[#E5E4E1] bg-white py-2 pl-9 pr-4 text-sm text-[#1A1918] placeholder:text-[#9C9B99] outline-none focus:border-[#3D8A5A]"
              aria-label="Search courses"
            />
          </div>
          <div className="flex items-center gap-2" role="group" aria-label="Filter by status">
            {(["all", "READY", "PROCESSING", "DRAFT"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === s
                    ? "bg-[#3D8A5A] text-white"
                    : "bg-[#F5F4F1] text-[#6D6C6A] hover:bg-[#ECEAE7]"
                }`}
                aria-pressed={filter === s}
              >
                {s === "all" ? "All" : s.charAt(0) + s.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : filtered.length === 0 && courses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#E5E4E1] py-24 text-center">
          <h3 className="mb-2 text-lg font-semibold text-[#1A1918]">No courses yet</h3>
          <p className="mb-6 text-sm text-[#9C9B99]">Create your first course to get started</p>
          <Link
            href="/dashboard/courses/new"
            className="rounded-full bg-[#3D8A5A] px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            + Create a course
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#E5E4E1] py-16 text-center">
          <p className="text-sm text-[#9C9B99]">No courses match your search</p>
          <button
            onClick={() => { setQuery(""); setFilter("all"); }}
            className="mt-3 text-sm font-medium text-[#3D8A5A] hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {filtered.map((course) => (
            <CourseCard
              key={course.id}
              id={course.id}
              title={course.title}
              description={course.description}
              status={course.status}
              createdAt={course.createdAt}
            />
          ))}
        </div>
      )}
    </div>
  );
}
