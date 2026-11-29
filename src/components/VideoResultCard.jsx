import React, { useState } from 'react';
import {
  Download,
  Film,
  Music,
  ExternalLink,
  SlidersHorizontal,
  Scissors,
  Captions,
} from 'lucide-react';

export default function VideoResultCard({
  media,
  selectedQuality,
  setSelectedQuality,
  onStartDownload,
}) {
  const [imgError, setImgError] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [clipStart, setClipStart] = useState('');
  const [clipEnd, setClipEnd] = useState('');
  const [subtitles, setSubtitles] = useState(false);
  const [audioFormat, setAudioFormat] = useState('mp3');

  if (!media || media.is_playlist) return null;

  const qualities = media.qualities || [
    {
      id: 'original',
      label: 'Original',
      resolution: media.max_resolution || 'Best quality',
      ext: 'mp4',
    },
    {
      id: '1080p',
      label: '1080p',
      resolution: 'Full HD',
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
    {
      id: 'audio',
      label: 'Audio',
      resolution: 'M4A / MP3',
      ext: 'mp3',
    },
  ];

  const activeQualityObj =
    qualities.find((q) => q.id === selectedQuality) || qualities[0];

  const shortQualityLabel = (q) => {
    if (q.id === 'original') return 'Original';
    if (q.id === 'audio') return 'Audio';
    return q.id;
  };

  const isAudioSelected = activeQualityObj.id === 'audio';
  const hasClipTrim = Boolean(clipStart.trim() || clipEnd.trim());
  const displayExt = isAudioSelected
    ? audioFormat.toUpperCase()
    : activeQualityObj.ext?.toUpperCase() || 'MP4';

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
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-3.5">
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
                <span>
                  Quality{' '}
                  <span className="text-[var(--text-muted)]">
                    • {activeQualityObj.resolution}
                    {activeQualityObj.estimated_size_human &&
                    activeQualityObj.estimated_size_human !== 'Auto'
                      ? ` (~${activeQualityObj.estimated_size_human})`
                      : ''}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => setShowOptions(!showOptions)}
                  className={`inline-flex items-center gap-1 text-xs font-medium transition cursor-pointer ${
                    showOptions || hasClipTrim || subtitles
                      ? 'text-[var(--accent-text)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Options</span>
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {qualities.map((q) => {
                  const isSelected = selectedQuality === q.id;
                  const isAudio = q.id === 'audio';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuality(q.id)}
                      className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition flex items-center justify-center gap-1 cursor-pointer ${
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

            {/* Collapsible Calm Options Drawer (Clip Trim, Subtitles, Audio Format) */}
            {showOptions && (
              <div className="p-3 rounded-xl bg-[var(--bg-subtle)]/70 border border-[var(--border-color)] flex flex-col gap-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Trim clip</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={clipStart}
                      onChange={(e) => setClipStart(e.target.value)}
                      placeholder="00:00"
                      className="w-16 px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-center text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <span className="text-[var(--text-muted)]">to</span>
                    <input
                      type="text"
                      value={clipEnd}
                      onChange={(e) => setClipEnd(e.target.value)}
                      placeholder={media.duration_string || '01:30'}
                      className="w-16 px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-center text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                {isAudioSelected ? (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                    <span className="text-[var(--text-secondary)] font-medium">
                      Audio format
                    </span>
                    <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-color)]">
                      {['mp3', 'm4a'].map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setAudioFormat(fmt)}
                          className={`px-2.5 py-0.5 rounded-md text-xs font-medium uppercase cursor-pointer ${
                            audioFormat === fmt
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                      <Captions className="w-3.5 h-3.5" />
                      <span>Embed subtitles (CC)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubtitles(!subtitles)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                        subtitles
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {subtitles ? 'Enabled' : 'Off'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Primary Download Action */}
            <button
              type="button"
              onClick={() =>
                onStartDownload({
                  url: media.webpage_url || media.detection?.normalized_url,
                  quality: activeQualityObj.id,
                  title: media.title,
                  platform_id: media.detection?.platform_id,
                  clip_start: clipStart.trim() || null,
                  clip_end: clipEnd.trim() || null,
                  subtitles: !isAudioSelected && subtitles,
                  audio_format: audioFormat,
                })
              }
              className="w-full h-11 px-5 rounded-xl font-medium text-sm text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                Download {hasClipTrim ? 'Clip ' : ''}
                {shortQualityLabel(activeQualityObj)} ({displayExt})
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
