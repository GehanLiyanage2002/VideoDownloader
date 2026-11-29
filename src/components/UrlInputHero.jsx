import React, { useRef } from 'react';
import {
  ClipboardPaste,
  X,
  Zap,
  Sparkles,
  CheckCircle2,
  ListVideo,
  Film,
  Loader2,
  ArrowRight,
  Globe,
} from 'lucide-react';
import { SUPPORTED_PLATFORMS } from '../utils/platformDetector';

export default function UrlInputHero({
  url,
  setUrl,
  detectedPlatform,
  extractPlaylistMode,
  setExtractPlaylistMode,
  onAnalyze,
  isAnalyzing,
  speedThreads,
}) {
  const pasteTimerRef = useRef(null);

  const handlePasteClipboard = async () => {
    if (isAnalyzing) return;
    try {
      const text = await navigator.clipboard.readText();
      const clean = text?.trim();
      if (clean) {
        setUrl(clean);
        onAnalyze(clean, null);
      }
    } catch {
      document.getElementById('video-url-input')?.focus();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (pasteTimerRef.current) {
      clearTimeout(pasteTimerRef.current);
      pasteTimerRef.current = null;
    }
    if (!url.trim() || isAnalyzing) return;
    onAnalyze(url.trim(), extractPlaylistMode);
  };

  return (
    <section className="relative pt-6 sm:pt-12 pb-6 px-3 sm:px-6">
      {/* Lightweight static radial glow (zero GPU animation overhead) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-25"
        style={{
          background: `radial-gradient(circle at 50% 20%, ${
            detectedPlatform?.color || '#6366f1'
          }, transparent 70%)`,
        }}
      />

      <div className="relative max-w-4xl mx-auto text-center">
        {/* Top Feature Pill */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs sm:text-sm text-slate-300 mb-4 shadow-sm">
          <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span>Auto-Detects Platform • 480p, 720p &amp; Original Quality • {speedThreads}x Turbo Speed</span>
        </div>

        {/* Main Headline */}
        <h1 className="font-display font-extrabold text-2xl sm:text-4xl md:text-5xl tracking-tight text-white leading-tight">
          Download Any Social Video{' '}
          <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
            Instantly in Browser
          </span>
        </h1>
        <p className="mt-2.5 sm:mt-3 text-xs sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
          Paste any link from <strong className="text-slate-200">YouTube, YouTube Playlists, Facebook, Instagram, TikTok, X, Threads, or Pornhub</strong>.
          Auto-detected with multi-thread speed acceleration &amp; zero software installation.
        </p>

        {/* Supported Platform Quick Badges */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          {SUPPORTED_PLATFORMS.map((p) => {
            const isMatched = detectedPlatform?.id === p.id;
            return (
              <span
                key={p.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-semibold border transition-colors ${
                  isMatched
                    ? `${p.bgBadge} ring-1 ring-white/20`
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                {p.shortName}
                {isMatched && <CheckCircle2 className="w-3.5 h-3.5 ml-0.5" />}
              </span>
            );
          })}
        </div>

        {/* Main URL Input Box */}
        <form onSubmit={handleSubmit} className="mt-6 sm:mt-7">
          <div
            className={`relative rounded-2xl p-1.5 sm:p-2 bg-slate-900 border-2 transition-colors shadow-xl ${
              detectedPlatform
                ? 'border-indigo-500/80'
                : 'border-slate-800 hover:border-slate-700'
            }`}
          >
            {/* Live Auto-Detected Platform Header */}
            {detectedPlatform && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-1.5 pb-2 mb-1.5 border-b border-slate-800 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border ${detectedPlatform.bgBadge}`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: detectedPlatform.color }}
                    />
                    Auto-Detected: {detectedPlatform.name}
                  </span>
                  <span className="text-slate-400 font-medium hidden sm:inline">
                    • {detectedPlatform.mediaSubtype}
                  </span>
                </div>

                {/* If URL has both video & playlist parameter, let user toggle mode */}
                {detectedPlatform.hasPlaylistParam && (
                  <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => {
                        setExtractPlaylistMode(false);
                        onAnalyze(url, false);
                      }}
                      className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                        extractPlaylistMode === false
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Film className="w-3 h-3" />
                      Single Video
                    </button>
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => {
                        setExtractPlaylistMode(true);
                        onAnalyze(url, true);
                      }}
                      className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                        extractPlaylistMode !== false
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <ListVideo className="w-3 h-3" />
                      Full Playlist
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 flex items-center">
                <Globe className="w-5 h-5 text-slate-400 ml-3 shrink-0" />
                <input
                  id="video-url-input"
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onPaste={(e) => {
                    const pastedText = e.clipboardData?.getData('text')?.trim();
                    if (pastedText) {
                      if (pasteTimerRef.current) clearTimeout(pasteTimerRef.current);
                      pasteTimerRef.current = setTimeout(() => {
                        onAnalyze(pastedText, null);
                      }, 150);
                    }
                  }}
                  placeholder="Paste video or YouTube playlist URL here (https://...)"
                  className="w-full bg-transparent px-3 py-3.5 sm:py-4 text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none"
                  autoComplete="off"
                  spellCheck="false"
                />
                {url ? (
                  <button
                    type="button"
                    onClick={() => setUrl('')}
                    className="p-2 mr-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
                    title="Clear URL"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="mr-1.5 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition shrink-0 cursor-pointer"
                    title="Paste URL from clipboard"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Paste</span>
                  </button>
                )}
              </div>

              {/* Analyze / Get Video Button */}
              <button
                type="submit"
                disabled={!url.trim() || isAnalyzing}
                className="min-h-[48px] sm:min-h-[52px] px-6 py-3 rounded-xl font-display font-bold text-sm sm:text-base text-white bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:from-indigo-500 hover:via-purple-500 hover:to-pink-500 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Analyzing Stream...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 fill-white" />
                    <span>Fetch Qualities</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
