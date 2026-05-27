"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

interface GenerationStatusProps {
  courseId: string;
  initialStatus: string;
  onReady: () => void;
  isCreator?: boolean;
}

const PROCESSING_STEPS = [
  "Analysing source material",
  "Creating course outline",
  "Writing section content",
  "Generating audio & media",
];

const POLL_INTERVAL_MS = 5000;
// Hard cap on polling — after this many minutes we stop and let the user
// refresh manually. Generation can take longer than this on heavy course
// material but if we never get a status change, something is stuck.
const MAX_POLL_MINUTES = 15;
// Earlier soft threshold for showing "taking longer than expected"
const SLOW_POLL_MINUTES = 5;

export function GenerationStatus({
  courseId,
  initialStatus,
  onReady,
  isCreator,
}: GenerationStatusProps) {
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);
  const pollFailures = useRef(0);
  const startedAtRef = useRef<number>(Date.now());

  // Cycle through steps while processing for better visual feedback
  useEffect(() => {
    if (status !== "PROCESSING") return;
    const stepInterval = setInterval(() => {
      setActiveStep((s) => (s + 1) % PROCESSING_STEPS.length);
    }, 3500);
    return () => clearInterval(stepInterval);
  }, [status]);

  // Track wall-clock elapsed time so we can show "taking longer than
  // expected" and eventually stop polling.
  useEffect(() => {
    if (status !== "PROCESSING") return;
    const tick = setInterval(() => {
      const min = (Date.now() - startedAtRef.current) / 60_000;
      setElapsedMinutes(min);
    }, 5000);
    return () => clearInterval(tick);
  }, [status]);

  useEffect(() => {
    if (status !== "PROCESSING" || gaveUp) return;

    const interval = setInterval(async () => {
      // Hard cap — stop polling so we don't run forever on a stuck job.
      const elapsedMin = (Date.now() - startedAtRef.current) / 60_000;
      if (elapsedMin >= MAX_POLL_MINUTES) {
        clearInterval(interval);
        setGaveUp(true);
        return;
      }
      try {
        const res = await fetch(`/api/courses/${courseId}`);
        if (!res.ok) return;
        pollFailures.current = 0;
        const course = await res.json();
        if (course.status === "READY") {
          clearInterval(interval);
          setStatus("READY");
          onReady();
          return;
        }
        if (course.status === "ERROR") {
          clearInterval(interval);
          setStatus("ERROR");
          setError(course.generationError || "Generation failed");
          return;
        }
      } catch {
        pollFailures.current++;
        if (pollFailures.current >= 5) {
          clearInterval(interval);
          toast.error(
            "Lost connection while checking generation status. Please refresh the page.",
          );
          setError("Connection lost. Please refresh the page.");
        }
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [courseId, status, onReady, gaveUp]);

  if (status === "READY") return null;

  const isSlow = elapsedMinutes >= SLOW_POLL_MINUTES;

  return (
    <div>
      {status === "PROCESSING" && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Course generation in progress"
          className="rounded-2xl bg-white p-8"
        >
          <div className="flex items-start gap-5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#EBF7F0]">
              <svg
                className="h-5 w-5 animate-spin text-[#3D8A5A]"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
            </div>
            <div className="flex-1">
              <p className="text-base font-semibold text-[#1A1918]">
                {gaveUp
                  ? "Still working in the background"
                  : isSlow
                  ? "Still generating&hellip; this is taking longer than usual"
                  : "Generating your personalised course…"}
              </p>
              <p className="mt-1 text-sm text-[#9C9B99]">
                {gaveUp
                  ? "Generation is still running on the server. Refresh this page to check the latest status."
                  : isSlow
                  ? `Sections + media for a large course can take 5–10 min. Already ${Math.round(elapsedMinutes)} min in.`
                  : "Usually takes 1–3 minutes. This page will update automatically when ready."}
              </p>
              {(isSlow || gaveUp) && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 rounded-full border border-[#E5E4E1] bg-white px-4 py-1.5 text-xs font-medium text-[#1A1918] transition-colors hover:bg-[#F5F4F1]"
                >
                  Refresh now
                </button>
              )}
              <div className="mt-4 space-y-2">
                {PROCESSING_STEPS.map((step, i) => {
                  const isDone = i < activeStep;
                  const isActive = i === activeStep;
                  return (
                    <div key={step} className="flex items-center gap-2.5">
                      <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center">
                        {isDone ? (
                          <svg
                            className="h-3.5 w-3.5 text-[#3D8A5A]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={3}
                            aria-hidden="true"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        ) : isActive ? (
                          <span className="relative flex h-2.5 w-2.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3D8A5A] opacity-60" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#3D8A5A]" />
                          </span>
                        ) : (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-[#E5E4E1]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <span
                        className={`text-xs transition-colors ${
                          isDone
                            ? "text-[#3D8A5A]"
                            : isActive
                            ? "font-medium text-[#1A1918]"
                            : "text-[#9C9B99]"
                        }`}
                      >
                        {step}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      {status === "ERROR" && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6"
        >
          <p className="text-sm font-semibold text-red-700">Generation failed</p>
          <p className="mt-1 text-sm text-red-600">
            {error || "An error occurred during generation."}
          </p>
          <p className="mt-2 text-xs text-red-500">
            Please delete this course and try again. If the problem persists, check your source material.
          </p>
        </div>
      )}
      {status === "DRAFT" && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-[#E5E4E1] bg-white p-6"
        >
          <p className="text-sm text-[#9C9B99]">
            {isCreator
              ? "Course is in draft. Generation will start automatically."
              : "This course is being prepared. Check back once the teacher generates it."}
          </p>
        </div>
      )}
    </div>
  );
}
