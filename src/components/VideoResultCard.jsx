import React, { useState } from 'react';
import {
  Download,
  Zap,
  Clock,
  User,
  Sparkles,
  CheckCircle2,
  Film,
  Music,
  ExternalLink,
  Gauge,
} from 'lucide-react';

export default function VideoResultCard({
  media,
  selectedQuality,
  setSelectedQuality,
  onStartDownload,
  speedThreads,
}) {
  const [imgError, setImgError] = useState(false);

  if (!media || media.is_playlist) return null;

  const qualities = media.qualities || [
    {
      id: 'original',
      label: 'Original Quality',
      badge: 'MAX • Source HD/4K',
      resolution: media.max_resolution || 'Original Source',
      description: 'Highest native quality directly from platform CDN',
      ext: 'mp4',
      estimated_size_human: 'Auto',
    },
    {
      id: '720p',
      label: '720p HD',
      badge: 'HD • Fast',
      resolution: '1280×720 (720p)',
      description: 'Balanced high-definition clarity and mobile size',
      ext: 'mp4',
      estimated_size_human: 'Auto',
    },
    {
      id: '480p',
      label: '480p Standard',
      badge: 'SD • Data Saver',
      resolution: '854×480 (480p)',
      description: 'Compact size for rapid downloading & low mobile data',
      ext: 'mp4',
      estimated_size_human: 'Auto',
    },
  ];

  const activeQualityObj =
    qualities.find((q) => q.id === selectedQuality) || qualities[0];

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 mt-4">
      <div className="rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Top Platform & Turbo Telemetry Bar */}
        <div className="px-4 sm:px-6 py-3 bg-slate-950/70 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: media.detection?.color || '#6366F1' }}
            />
            <span className="text-xs sm:text-sm font-bold text-white">
              {media.detection?.platform_name || 'Detected Media'}
            </span>
            <span className="text-xs text-slate-400">
              • {media.detection?.media_subtype || 'Direct Video'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
              <Gauge className="w-3.5 h-3.5" />
              {speedThreads}x Parallel Fragment Boost Active
            </span>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Left: Video Thumbnail & Metadata */}
          <div className="md:col-span-5 flex flex-col gap-3">
            <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 group">
              {media.thumbnail && !imgError ? (
                <img
                  src={media.thumbnail}
                  alt={media.title}
                  loading="lazy"
                  decoding="async"
                  onError={() => setImgError(true)}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 gap-2 p-4 text-center">
                  <Film className="w-10 h-10 text-indigo-400/70" />
                  <span className="text-xs font-medium">
                    {media.detection?.platform_name} Stream Preview Ready
                  </span>
                </div>
              )}

              {/* Duration overlay */}
              {media.duration_string && (
                <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-black/80 backdrop-blur-md text-white text-xs font-bold flex items-center gap-1 border border-white/10">
                  <Clock className="w-3 h-3 text-indigo-400" />
                  {media.duration_string}
                </div>
              )}

              {/* Max source quality badge */}
              {media.max_resolution && (
                <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-indigo-600/90 backdrop-blur-md text-white text-[11px] font-bold uppercase tracking-wider shadow">
                  Source: {media.max_resolution}
                </div>
              )}
            </div>

            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-white line-clamp-2 leading-snug">
                {media.title}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                {media.uploader && (
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-slate-500" />
                    {media.uploader}
                  </span>
                )}
                {media.webpage_url && (
                  <a
                    href={media.webpage_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 underline-offset-2 hover:underline"
                  >
                    <span>Source Link</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Right: Quality Selector (480p, 720p, Original Quality, Audio) & Download Trigger */}
          <div className="md:col-span-7 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                  Select Output Quality
                </span>
                <span className="text-xs text-slate-400">
                  Direct MP4 / M4A • Zero Watermark
                </span>
              </div>

              {/* Quality Option Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {qualities.map((q) => {
                  const isSelected = selectedQuality === q.id;
                  const isAudio = q.id === 'audio';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuality(q.id)}
                      className={`text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer relative flex flex-col justify-between gap-2 ${
                        isSelected
                          ? 'bg-indigo-600/15 border-indigo-500 shadow-lg shadow-indigo-500/10'
                          : 'bg-slate-950/60 border-slate-800/90 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-indigo-500 text-white'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {isAudio ? (
                              <Music className="w-4 h-4" />
                            ) : (
                              <Film className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                              {q.label}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {q.resolution}
                            </div>
                          </div>
                        </div>

                        {isSelected && (
                          <CheckCircle2 className="w-5 h-5 text-indigo-400 shrink-0" />
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/70 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/90 text-indigo-300 font-semibold">
                          {q.badge}
                        </span>
                        <span className="text-slate-400 font-medium">
                          {q.estimated_size_human
                            ? `~${q.estimated_size_human}`
                            : q.ext?.toUpperCase()}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Download Action Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() =>
                  onStartDownload({
                    url: media.webpage_url || media.detection?.normalized_url,
                    quality: activeQualityObj.id,
                    title: media.title,
                    platform_id: media.detection?.platform_id,
                  })
                }
                className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl font-display font-extrabold text-sm sm:text-base text-white bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 hover:from-emerald-400 hover:via-teal-400 hover:to-cyan-500 shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <Download className="w-5 h-5" />
                <span>
                  Download {activeQualityObj.label} ({activeQualityObj.ext?.toUpperCase()})
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-black/25 font-bold flex items-center gap-1">
                  <Zap className="w-3 h-3 fill-amber-300 text-amber-300" />
                  {speedThreads}x Turbo
                </span>
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-400">
                Accelerated via {speedThreads} concurrent fragment streams • Saves directly to your browser Downloads
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
