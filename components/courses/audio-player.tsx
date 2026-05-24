"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface AudioPlayerProps {
  courseId: string;
  contentId: string;
  transcript: string;
  cachedUrl?: string;
}

export function AudioPlayer({ courseId, contentId, transcript, cachedUrl }: AudioPlayerProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(cachedUrl ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const generateAudio = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Failed to generate audio");
      }
      const data = await res.json();
      setAudioUrl(data.audioUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate audio");
    } finally {
      setLoading(false);
    }
  };

  const handleSpeedChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = parseFloat(e.target.value);
    }
  };

  return (
    <div className="space-y-3">
      {!audioUrl && !loading && (
        <Button variant="outline" size="sm" onClick={generateAudio}>
          <svg
            className="mr-1.5 h-3.5 w-3.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15.536 8.464a5 5 0 0 1 0 7.072M17.95 6.05a8 8 0 0 1 0 11.9M6.5 8.8l4.7-3.5v13.4L6.5 15.2H3v-6.4h3.5z"
            />
          </svg>
          Listen to this section
        </Button>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-sm text-[#6D6C6A]">
          <svg className="h-4 w-4 animate-spin text-[#3D8A5A]" viewBox="0 0 24 24" fill="none">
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
          Generating audio… this may take a few seconds
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
          <button
            type="button"
            onClick={generateAudio}
            className="text-sm font-medium text-[#3D8A5A] underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {audioUrl && (
        <div className="space-y-2 rounded-xl bg-[#F5F4F1] p-3">
          <audio ref={audioRef} controls src={audioUrl} className="w-full h-8">
            <track kind="captions" />
            Your browser does not support the audio element.
          </audio>
          <div className="flex items-center gap-2">
            <label htmlFor={`speed-${contentId}`} className="text-xs text-[#6D6C6A]">
              Playback speed:
            </label>
            <select
              id={`speed-${contentId}`}
              className="rounded border border-[#E5E4E1] bg-white px-1.5 py-0.5 text-xs text-[#1A1918]"
              defaultValue="1"
              onChange={handleSpeedChange}
            >
              <option value="0.5">0.5×</option>
              <option value="0.75">0.75×</option>
              <option value="1">1×</option>
              <option value="1.25">1.25×</option>
              <option value="1.5">1.5×</option>
              <option value="2">2×</option>
            </select>
          </div>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowTranscript(!showTranscript)}
          className="text-xs text-[#9C9B99] underline underline-offset-2 hover:text-[#6D6C6A]"
          aria-expanded={showTranscript}
          aria-controls={`transcript-${contentId}`}
        >
          {showTranscript ? "Hide transcript" : "Show transcript"}
        </button>
        {showTranscript && (
          <div
            id={`transcript-${contentId}`}
            className="mt-2 rounded-xl bg-[#F5F4F1] p-3 text-sm text-[#6D6C6A] leading-relaxed"
          >
            {transcript}
          </div>
        )}
      </div>
    </div>
  );
}
