import React, { useState } from 'react';
import {
  Download,
  Film,
  Music,
  ExternalLink,
} from 'lucide-react';

export default function VideoResultCard({
  media,
  selectedQuality,
  setSelectedQuality,
  onStartDownload,
}) {
  const [imgError, setImgError] = useState(false);

  if (!media || media.is_playlist) return null;

  const qualities = media.qualities || [
    {
      id: 'original',
      label: 'Original',
      resolution: media.max_resolution || 'Best quality',
      ext: 'mp4',
    },
    {
      id: '720p',
      label: '720p',
      resolution: 'HD',
      ext: 'mp4',
    },
    {
      id: '480p',
      label: '480p',
      resolution: 'Standard',
      ext: 'mp4',
    },
  ];

  const activeQualityObj =
    qualities.find((q) => q.id === selectedQuality) || qualities[0];

  const shortQualityLabel = (q) => {
    if (q.id === 'original') return 'Original';
    if (q.id === 'audio') return 'Audio';
    return q.id;
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 mt-4">
      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] shadow-xs overflow-hidden p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row gap-4 sm:gap-5">
          {/* Thumbnail */}
          <div className="sm:w-56 shrink-0">
            <div className="relative aspect-video rounded-xl overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-color)]">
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
                <div className="w-full h-full flex items-center justify-center text-[var(--text-muted)]">
                  <Film className="w-7 h-7" />
                </div>
              )}

              {media.duration_string && (
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[11px] font-medium">
                  {media.duration_string}
                </span>
              )}
            </div>
          </div>

          {/* Info & Controls */}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] mb-1">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: media.detection?.color || '#2d6a5e' }}
                />
                <span className="font-medium">
                  {media.detection?.platform_name || 'Video'}
                </span>
                {media.uploader && (
                  <>
                    <span>•</span>
                    <span className="truncate">{media.uploader}</span>
                  </>
                )}
                {media.webpage_url && (
                  <a
                    href={media.webpage_url}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    title="Open original link"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <h2 className="font-display font-semibold text-base text-[var(--text-primary)] line-clamp-2 leading-snug">
                {media.title}
              </h2>
            </div>

            {/* Clean Quality Selector */}
            <div>
              <div className="text-xs text-[var(--text-secondary)] mb-2 flex items-center justify-between">
                <span>Quality</span>
                <span className="text-[var(--text-muted)]">
                  {activeQualityObj.resolution}
                  {activeQualityObj.estimated_size_human &&
                  activeQualityObj.estimated_size_human !== 'Auto'
                    ? ` • ~${activeQualityObj.estimated_size_human}`
                    : ''}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {qualities.map((q) => {
                  const isSelected = selectedQuality === q.id;
                  const isAudio = q.id === 'audio';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuality(q.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)] font-semibold'
                          : 'bg-[var(--bg-subtle)]/60 border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {isAudio ? (
                        <Music className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Film className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{shortQualityLabel(q)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Download Action */}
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
              className="w-full h-11 px-5 rounded-xl font-medium text-sm text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                Download {shortQualityLabel(activeQualityObj)} (
                {activeQualityObj.ext?.toUpperCase() || 'MP4'})
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
