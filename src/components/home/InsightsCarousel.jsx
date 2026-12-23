"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Play, X, ExternalLink } from "lucide-react";
import { EditorialMedia } from "@/components/ui/EditorialMedia";
import { CrescentButton } from "@/components/ui/GeometricMotifs";

function getEmbedUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/
  );
  if (ytMatch?.[1]) {
    return { type: "iframe", src: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?autoplay=1` };
  }
  const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch?.[1]) {
    return { type: "iframe", src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1` };
  }
  return { type: "video", src: trimmed };
}

export function InsightsCarousel({ items }) {
  const scrollerRef = useRef(null);
  const [progress, setProgress] = useState(0.18);
  const [activeVideo, setActiveVideo] = useState(null);

  function handleScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) {
      setProgress(1);
      return;
    }
    const ratio = el.scrollLeft / maxScroll;
    setProgress(Math.min(1, Math.max(0.12, ratio)));
  }

  function slideBy(direction) {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.72));
    el.scrollBy({
      left: direction === "next" ? step : -step,
      behavior: "smooth",
    });
  }

  return (
    <section
      className="py-16 sm:py-24 overflow-hidden"
      style={{
        background: "linear-gradient(to right, #F3F6FA 54%, #FFFFFF 54%)",
      }}
    >
      <div className="max-w-7xl mx-auto px-6 xl:px-8">
        <h2 className="font-serif text-3xl sm:text-4xl text-[#001C48] font-medium mb-10">
          Insights Videos
        </h2>

        {items.length === 0 ? (
          <div className="bg-white border border-[#D7E5EE] p-8 sm:p-10 max-w-2xl">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-[#9AF4EE] text-[#001C48] flex items-center justify-center shrink-0">
                <Play className="w-5 h-5 fill-current" />
              </div>
              <div>
                <h3 className="font-serif text-xl text-[#001C48]">
                  Video Briefings Ready to Publish
                </h3>
                <p className="mt-2 text-sm text-[#4B5B73] leading-relaxed">
                  Published videos from the Administrator Dashboard (<strong>Insight Videos</strong>)
                  appear in this horizontal video showcase automatically.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              ref={scrollerRef}
              onScroll={handleScroll}
              className="flex gap-7 overflow-x-auto pb-4 snap-x snap-mandatory"
              style={{ scrollbarWidth: "none" }}
            >
              {items.map((item) => (
                <article
                  key={item.id}
                  className="group shrink-0 w-[80%] sm:w-[45%] lg:w-[30%] snap-start flex flex-col"
                >
                  <div className="relative">
                    {item.videoUrl ? (
                      <button
                        type="button"
                        onClick={() => setActiveVideo(item)}
                        aria-label={`Play ${item.title}`}
                        className="block w-full text-left cursor-pointer"
                      >
                        <EditorialMedia
                          src={item.imageUrl}
                          alt={item.imageAlt}
                          label={item.categoryName}
                          aspectClass="aspect-[16/10]"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 w-12 h-12 bg-[#9AF4EE] text-[#001C48] flex items-center justify-center transition-colors group-hover:bg-[#7CEBE4]"
                        >
                          <Play className="w-4 h-4 fill-current" />
                        </span>
                      </button>
                    ) : (
                      <Link href={`/insights/${item.slug}`} className="block">
                        <EditorialMedia
                          src={item.imageUrl}
                          alt={item.imageAlt}
                          label={item.categoryName}
                          aspectClass="aspect-[16/10]"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 w-12 h-12 bg-[#9AF4EE] text-[#001C48] flex items-center justify-center transition-colors group-hover:bg-[#7CEBE4]"
                        >
                          <Play className="w-4 h-4 fill-current" />
                        </span>
                      </Link>
                    )}
                  </div>

                  <p className="mt-4 text-[11px] tracking-[0.16em] uppercase text-[#738296] font-medium">
                    {item.dateLabel}
                  </p>
                  <Link href={`/insights/${item.slug}`} className="mt-2 block">
                    <h3 className="font-serif text-xl leading-snug text-[#001C48] group-hover:text-[#00337A] group-hover:underline underline-offset-4">
                      {item.title}
                    </h3>
                  </Link>
                </article>
              ))}
            </div>

            {/* Arrow controls + Cyan progress bar matching reference */}
            <div className="mt-8 flex items-center gap-6">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => slideBy("prev")}
                  aria-label="Previous videos"
                  className="p-2 text-[#001C48]/50 hover:text-[#001C48] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => slideBy("next")}
                  aria-label="Next videos"
                  className="p-2 text-[#001C48] hover:text-[#00337A] transition-colors cursor-pointer"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 h-[3px] bg-[#D7E5EE] overflow-hidden">
                <div
                  className="h-full bg-[#00C2D1] transition-all duration-300"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          </>
        )}

        <div className="mt-10">
          <CrescentButton href="/insights?type=VIDEO_INSIGHT" variant="mint">
            All insight videos
          </CrescentButton>
        </div>
      </div>

      {/* Inline Video Player Lightbox Modal */}
      {activeVideo && activeVideo.videoUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#00102A]/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveVideo(null)}
        >
          <div
            className="w-full max-w-4xl bg-[#001C48] text-white border border-white/15 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
              <h3 className="font-serif text-lg sm:text-xl truncate pr-4">
                {activeVideo.title}
              </h3>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video player"
                className="p-1.5 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-black aspect-video w-full">
              {(() => {
                const embed = getEmbedUrl(activeVideo.videoUrl);
                if (embed.type === "iframe") {
                  return (
                    <iframe
                      title={activeVideo.title}
                      src={embed.src}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  );
                }
                return (
                  <video
                    controls
                    autoPlay
                    playsInline
                    poster={activeVideo.imageUrl || undefined}
                    className="w-full h-full"
                  >
                    <source src={embed.src} />
                  </video>
                );
              })()}
            </div>

            <div className="px-6 py-3.5 flex items-center justify-between text-xs text-white/75">
              <span>{activeVideo.dateLabel}</span>
              <Link
                href={`/insights/${activeVideo.slug}`}
                className="inline-flex items-center gap-1.5 text-[#9AF4EE] hover:underline font-semibold"
              >
                <span>Open Full Briefing Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
