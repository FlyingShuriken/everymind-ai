"use client";

import { useEffect, useState } from "react";

interface VideoPlayerProps {
  videoUrl: string;
  sectionTitle: string;
  captions?: string;
}

export function VideoPlayer({
  videoUrl,
  sectionTitle,
  captions,
}: VideoPlayerProps) {
  const captionSource = captions?.trim() || null;
  const [trackUrl, setTrackUrl] = useState<string | null>(null);

  // Captions need a Blob URL with managed cleanup — setState in effect is intentional here.
  useEffect(() => {
    if (!captionSource) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTrackUrl(null);
      return;
    }
    const blob = new Blob([captionSource], { type: "text/vtt" });
    const url = URL.createObjectURL(blob);
    setTrackUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [captionSource]);

  return (
    <section aria-label={`Video for ${sectionTitle}`} className="space-y-2">
      <div className="relative overflow-hidden rounded-lg border">
        <video
          controls
          preload="metadata"
          className="w-full"
          aria-label={`Explainer video for ${sectionTitle}`}
          crossOrigin="anonymous"
        >
          <source src={videoUrl} type="video/mp4" />
          {trackUrl && (
            <track
              kind="captions"
              src={trackUrl}
              srcLang="en"
              label="English"
              default
            />
          )}
          <p>Your browser does not support video playback.</p>
        </video>
        {trackUrl && (
          <span
            className="absolute right-2 top-2 rounded-full bg-[#1A1918]/80 px-2.5 py-0.5 text-xs font-semibold text-white"
            aria-label="Closed captions available"
          >
            CC
          </span>
        )}
      </div>
      <p className="text-xs text-[#9C9B99]">
        AI-generated video for: {sectionTitle}
        {trackUrl ? " · Captions available" : ""}
      </p>
    </section>
  );
}
