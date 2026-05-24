"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface QuizResult {
  questionIndex: number;
  correct: boolean;
  correctIndex: number;
  explanation: string;
}

interface QuizProps {
  courseId: string;
  questions: QuizQuestion[];
  onRetake?: () => void;
}

export function Quiz({ courseId, questions, onRetake }: QuizProps) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [results, setResults] = useState<QuizResult[] | null>(null);
  const [score, setScore] = useState<{ correct: number; total: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answeredCount = Object.keys(answers).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (answeredCount < questions.length) {
      setError(`Please answer all questions before submitting. (${answeredCount}/${questions.length} answered)`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: Object.entries(answers).map(([qi, si]) => ({
            questionIndex: Number(qi),
            selectedIndex: si,
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to submit quiz");
      const data = await res.json();
      setResults(data.results);
      setScore({ correct: data.correct, total: data.total });
    } catch {
      setError("Failed to submit quiz. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetake = () => {
    setAnswers({});
    setResults(null);
    setScore(null);
    setError(null);
    onRetake?.();
  };

  const scorePercent = score ? Math.round((score.correct / score.total) * 100) : 0;
  const scoreBg =
    scorePercent >= 70
      ? "bg-[#C8F0D8] text-[#3D8A5A]"
      : scorePercent >= 50
      ? "bg-[#FEF3E2] text-[#D4A64A]"
      : "bg-red-50 text-red-600";

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {score && (
        <div role="alert" aria-live="polite" className={`rounded-xl p-4 ${scoreBg}`}>
          <p className="text-lg font-bold">
            {scorePercent}% — {score.correct} / {score.total} correct
          </p>
          <p className="mt-1 text-sm">
            {scorePercent >= 70
              ? "Great work! You have a strong grasp of the material."
              : scorePercent >= 50
              ? "Good effort. Review the explanations below to strengthen your understanding."
              : "Keep studying! Review the explanations below and try again."}
          </p>
        </div>
      )}

      {/* Progress indicator */}
      {!results && (
        <p className="text-sm text-[#9C9B99]">
          {answeredCount} of {questions.length} answered
        </p>
      )}

      {questions.map((q, qi) => {
        const result = results?.find((r) => r.questionIndex === qi);
        return (
          <fieldset key={qi} className="rounded-xl border border-[#E5E4E1] p-4 space-y-3">
            <legend className="px-1 text-sm font-semibold text-[#1A1918]">
              Question {qi + 1} of {questions.length}
            </legend>
            <p className="text-sm text-[#3D3C3A]">{q.question}</p>
            <div className="space-y-2">
              {q.options.map((option, oi) => (
                <label
                  key={oi}
                  className={`flex items-start gap-3 rounded-lg border p-3 text-sm cursor-pointer transition-colors ${
                    result
                      ? oi === q.correctIndex
                        ? "border-[#3D8A5A] bg-[#EBF7F0]"
                        : oi === answers[qi] && !result.correct
                        ? "border-red-200 bg-red-50"
                        : "border-[#E5E4E1] bg-white"
                      : answers[qi] === oi
                      ? "border-[#3D8A5A] bg-[#EBF7F0]"
                      : "border-[#E5E4E1] bg-white hover:bg-[#F5F4F1]"
                  }`}
                >
                  <input
                    type="radio"
                    name={`question-${qi}`}
                    value={oi}
                    checked={answers[qi] === oi}
                    onChange={() => !results && setAnswers((prev) => ({ ...prev, [qi]: oi }))}
                    disabled={!!results}
                    className="mt-0.5 accent-[#3D8A5A]"
                  />
                  <span>{option}</span>
                  {result && oi === q.correctIndex && (
                    <span className="ml-auto text-xs font-semibold text-[#3D8A5A]">✓ Correct</span>
                  )}
                </label>
              ))}
            </div>
            {result && (
              <p className={`text-sm ${result.correct ? "text-[#3D8A5A]" : "text-red-600"}`}>
                <span className="font-semibold">{result.correct ? "Correct! " : "Incorrect. "}</span>
                {q.explanation}
              </p>
            )}
          </fieldset>
        );
      })}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        {!results ? (
          <Button type="submit" disabled={submitting}>
            {submitting ? "Submitting…" : `Submit Quiz (${answeredCount}/${questions.length})`}
          </Button>
        ) : (
          <button
            type="button"
            onClick={handleRetake}
            className="rounded-full bg-[#1A1918] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-80"
          >
            Retake quiz
          </button>
        )}
      </div>
    </form>
  );
}
