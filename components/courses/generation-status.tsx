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

export function GenerationStatus({
  courseId,
  initialStatus,
  onReady,
  isCreator,
}: GenerationStatusProps) {
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(0);
  const pollFailures = useRef(0);

  // Cycle through steps while processing for better visual feedback
  useEffect(() => {
    if (status !== "PROCESSING") return;
    const stepInterval = setInterval(() => {
      setActiveStep((s) => (s + 1) % PROCESSING_STEPS.length);
    }, 3500);
    return () => clearInterval(stepInterval);
  }, [status]);

  useEffect(() => {
    if (status !== "PROCESSING") return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/courses/${courseId}`);
        if (!res.ok) return;
        pollFailures.current = 0;
        const course = await res.json();
        setStatus(course.status);
        if (course.status === "READY") {
          clearInterval(interval);
          onReady();
        } else if (course.status === "ERROR") {
          clearInterval(interval);
          setError(course.generationError || "Generation failed");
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
    }, 3000);

    return () => clearInterval(interval);
  }, [courseId, status, onReady]);

  if (status === "READY") return null;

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
                Generating your personalised course&hellip;
              </p>
              <p className="mt-1 text-sm text-[#9C9B99]">
                Usually takes 1&ndash;3 minutes. This page will update automatically when ready.
              </p>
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
