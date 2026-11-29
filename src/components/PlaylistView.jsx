import React, { useState, useMemo, useEffect } from 'react';
import {
  ListVideo,
  Download,
  CheckSquare,
  Square,
  Search,
  Clock,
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

  // Reset selection & pagination when a new playlist is analyzed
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
    { id: 'original', label: 'Original Quality (Max)' },
    { id: '720p', label: '720p HD' },
    { id: '480p', label: '480p SD' },
    { id: 'audio', label: 'Audio Only (M4A)' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 mt-4">
      <div className="rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Playlist Header */}
        <div className="p-4 sm:p-6 bg-slate-950 border-b border-slate-800">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-red-600 to-orange-500 flex items-center justify-center shadow-lg shrink-0">
                <ListVideo className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-500/20 text-orange-300 border border-orange-500/30">
                    YouTube Playlist Detected
                  </span>
                  <span className="text-xs text-slate-400 font-medium">
                    {items.length} Videos Ready
                  </span>
                </div>
                <h2 className="font-display font-extrabold text-lg sm:text-xl text-white mt-1">
                  {media.title}
                </h2>
                {media.uploader && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    Channel: {media.uploader}
                  </p>
                )}
              </div>
            </div>

            {/* Global Quality Selector & Batch Action */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
                {qualityChoices.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setSelectedQuality(q.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      selectedQuality === q.id
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {q.id === 'original' ? 'Original' : q.id.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={handleBatchTrigger}
                className="min-h-[44px] px-4 py-2.5 rounded-xl font-display font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  Download Selected ({selectedIds.size}) •{' '}
                  {selectedQuality === 'original' ? 'Original' : selectedQuality.toUpperCase()}
                </span>
              </button>
            </div>
          </div>

          {/* Search & Selection Toolbar */}
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectVisible}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition cursor-pointer"
              >
                Select Visible ({visibleItems.length})
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-400 hover:text-slate-200 border border-slate-800 transition cursor-pointer"
              >
                Deselect All
              </button>
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter playlist videos..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Paginated Playlist Video Items List (prevents DOM overload on huge playlists) */}
        <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-800/60">
          {visibleItems.map((item) => {
            const isChecked = selectedIds.has(item.id);
            return (
              <div
                key={`${item.id}-${item.index}`}
                className={`p-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isChecked ? 'bg-indigo-950/20' : 'hover:bg-slate-950/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    className="text-slate-400 hover:text-indigo-400 transition shrink-0 cursor-pointer"
                  >
                    {isChecked ? (
                      <CheckSquare className="w-5 h-5 text-indigo-400" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>

                  <span className="text-xs font-bold text-slate-500 w-6 text-right shrink-0">
                    #{item.index}
                  </span>

                  <div className="relative w-24 sm:w-28 aspect-video rounded-lg overflow-hidden bg-slate-950 border border-slate-800 shrink-0">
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
                        <Film className="w-4 h-4 text-slate-600" />
                      </div>
                    )}
                    {item.duration_string && (
                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white">
                        {item.duration_string}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs sm:text-sm font-semibold text-white truncate">
                      {item.title}
                    </h4>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {item.duration_string}
                      </span>
                      {item.uploader && <span>• {item.uploader}</span>}
                    </div>
                  </div>
                </div>

                {/* Quick Per-Item Quality Download Buttons */}
                <div className="flex items-center justify-end gap-1.5 shrink-0 pl-8 sm:pl-0">
                  {['480p', '720p', 'original'].map((qKey) => (
                    <button
                      key={qKey}
                      type="button"
                      onClick={() =>
                        onStartDownload({
                          url: item.url,
                          quality: qKey,
                          title: item.title,
                          platform_id: 'youtube',
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                        selectedQuality === qKey
                          ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                      }`}
                    >
                      <Download className="w-3 h-3" />
                      <span>{qKey === 'original' ? 'Original' : qKey}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          {visibleCount < filteredItems.length && (
            <div className="p-4 text-center bg-slate-950/60">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700 transition cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
                <span>
                  Load More Videos ({filteredItems.length - visibleCount} remaining)
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
