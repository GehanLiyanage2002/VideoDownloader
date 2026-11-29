import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  CheckSquare,
  Square,
  Search,
  Film,
  ChevronDown,
} from 'lucide-react';

const PAGE_SIZE = 20;

export default function PlaylistView({
  media,
  selectedQuality,
  setSelectedQuality,
  onStartDownload,
  onBatchDownload,
}) {
  const items = media?.playlist_items || [];
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [filterText, setFilterText] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    const initialSlice = (media?.playlist_items || []).slice(0, 10).map((i) => i.id);
    setSelectedIds(new Set(initialSlice));
    setVisibleCount(PAGE_SIZE);
    setFilterText('');
  }, [media?.webpage_url, media?.title]);

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title?.toLowerCase().includes(q) ||
        String(item.index).includes(q)
    );
  }, [items, filterText]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );

  if (!media || !media.is_playlist) return null;

  const toggleItem = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectVisible = () => {
    setSelectedIds(new Set(visibleItems.map((i) => i.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleBatchTrigger = () => {
    const chosen = items.filter((i) => selectedIds.has(i.id));
    if (!chosen.length) return;
    onBatchDownload(chosen, selectedQuality);
  };

  const qualityChoices = [
    { id: 'original', label: 'Original' },
    { id: '1080p', label: '1080p' },
    { id: '720p', label: '720p' },
    { id: '480p', label: '480p' },
    { id: 'audio', label: 'Audio' },
  ];

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 mt-4">
      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] shadow-xs overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[var(--border-color)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-[var(--text-secondary)]">
                Playlist • {items.length} videos
                {media.uploader ? ` • ${media.uploader}` : ''}
              </div>
              <h2 className="font-display font-semibold text-base sm:text-lg text-[var(--text-primary)] truncate mt-0.5">
                {media.title}
              </h2>
            </div>

            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleBatchTrigger}
              className="h-10 px-4 rounded-xl font-medium text-xs sm:text-sm text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Download Selected ({selectedIds.size})</span>
            </button>
          </div>

          {/* Quality + Filter Bar */}
          <div className="mt-4 pt-3 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-1 rounded-xl">
              {qualityChoices.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedQuality(q.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                    selectedQuality === q.id
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <button
                type="button"
                onClick={
                  selectedIds.size === visibleItems.length
                    ? clearSelection
                    : selectVisible
                }
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 cursor-pointer"
              >
                {selectedIds.size === visibleItems.length ? 'Clear' : 'Select all'}
              </button>

              <div className="relative w-40 sm:w-48">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter..."
                  className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-transparent focus:border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Video List */}
        <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--border-color)]">
          {visibleItems.map((item) => {
            const isChecked = selectedIds.has(item.id);
            return (
              <div
                key={`${item.id}-${item.index}`}
                className={`px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                  isChecked ? 'bg-[var(--accent-soft)]/40' : 'hover:bg-[var(--bg-subtle)]/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    className="text-[var(--text-muted)] hover:text-[var(--accent)] transition shrink-0 cursor-pointer"
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  <span className="text-xs text-[var(--text-muted)] w-5 text-right shrink-0">
                    {item.index}
                  </span>

                  <div className="relative w-16 aspect-video rounded-md overflow-hidden bg-[var(--bg-subtle)] shrink-0">
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Film className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </h4>
                    {item.duration_string && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {item.duration_string}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onStartDownload({
                      url: item.url,
                      quality: selectedQuality,
                      title: item.title,
                      platform_id: 'youtube',
                    })
                  }
                  className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition shrink-0 cursor-pointer"
                  title={`Download (${selectedQuality})`}
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            );
          })}

          {visibleCount < filteredItems.length && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Show more ({filteredItems.length - visibleCount} left)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
