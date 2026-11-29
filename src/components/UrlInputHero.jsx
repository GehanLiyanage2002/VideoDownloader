import React, { useRef } from 'react';
import {
  Clipboard,
  X,
  ListVideo,
  Film,
  Loader2,
  Link2,
} from 'lucide-react';
import { extractCleanUrl } from '../utils/platformDetector';

export default function UrlInputHero({
  url,
  setUrl,
  detectedPlatform,
  extractPlaylistMode,
  setExtractPlaylistMode,
  onAnalyze,
  isAnalyzing,
}) {
  const pasteTimerRef = useRef(null);

  const handlePasteClipboard = async () => {
    if (isAnalyzing) return;
    try {
      const text = await navigator.clipboard.readText();
      const clean = extractCleanUrl(text);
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
    const clean = extractCleanUrl(url);
    if (!clean || isAnalyzing) return;
    if (clean !== url) {
      setUrl(clean);
    }
    onAnalyze(clean, extractPlaylistMode);
  };

  return (
    <section className="pt-10 sm:pt-14 pb-4 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto">
        {/* Clean, human headline */}
        <div className="text-center mb-6">
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--text-primary)]">
            Save videos simply
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Paste a link below to choose your quality and download directly.
          </p>
        </div>

        {/* Clean Input Form */}
        <form onSubmit={handleSubmit} noValidate>
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] focus-within:border-[var(--accent)] shadow-xs transition-colors p-1.5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
              <div className="relative flex-1 flex items-center min-w-0">
                <Link2 className="w-4 h-4 text-[var(--text-muted)] ml-3 shrink-0" />
                <input
                  id="video-url-input"
                  type="text"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onPaste={(e) => {
                    const rawPasted = e.clipboardData?.getData('text');
                    const pastedText = extractCleanUrl(rawPasted);
                    if (pastedText) {
                      e.preventDefault();
                      setUrl(pastedText);
                      if (pasteTimerRef.current) clearTimeout(pasteTimerRef.current);
                      pasteTimerRef.current = setTimeout(() => {
                        onAnalyze(pastedText, null);
                      }, 150);
                    }
                  }}
                  placeholder="Paste video or playlist link..."
                  className="w-full bg-transparent px-3 py-2.5 text-sm sm:text-base text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                  autoComplete="off"
                  spellCheck="false"
                />

                {url ? (
                  <button
                    type="button"
                    onClick={() => setUrl('')}
                    className="p-1.5 mr-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                    title="Clear"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="mr-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium transition shrink-0 cursor-pointer"
                    title="Paste from clipboard"
                  >
                    <Clipboard className="w-3.5 h-3.5" />
                    <span>Paste</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={!url.trim() || isAnalyzing}
                className="h-10 sm:h-11 px-5 rounded-xl font-medium text-sm text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading...</span>
                  </>
                ) : (
                  <span>Get Video</span>
                )}
              </button>
            </div>

            {/* Subtle detected platform bar only when URL is entered */}
            {detectedPlatform && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 pb-1 mt-1 border-t border-[var(--border-color)] text-xs text-[var(--text-secondary)]">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: detectedPlatform.color }}
                  />
                  <span className="font-medium text-[var(--text-primary)]">
                    {detectedPlatform.name}
                  </span>
                  <span>• {detectedPlatform.mediaSubtype}</span>
                </div>

                {detectedPlatform.hasPlaylistParam && (
                  <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg">
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => {
                        setExtractPlaylistMode(false);
                        onAnalyze(url, false);
                      }}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition cursor-pointer ${
                        extractPlaylistMode === false
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition cursor-pointer ${
                        extractPlaylistMode !== false
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <ListVideo className="w-3 h-3" />
                      Playlist
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
