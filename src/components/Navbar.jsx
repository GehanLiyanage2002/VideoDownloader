import React from 'react';
import { Zap } from 'lucide-react';

export default function Navbar({ speedThreads, setSpeedThreads, backendOnline, ffmpegEnabled }) {
  return (
    <header className="sticky top-0 z-40 bg-[#070A12]/95 border-b border-slate-800/80">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0">
            <Zap className="w-5 h-5 text-white fill-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-base sm:text-lg tracking-tight bg-gradient-to-r from-white via-slate-100 to-indigo-300 bg-clip-text text-transparent">
                OmniStream
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                Turbo 2.1
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Universal Social Video &amp; Playlist Downloader • Zero Install
            </p>
          </div>
        </div>

        {/* Status & Speed Boost Switcher */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Turbo Concurrency Selector */}
          <div className="flex items-center bg-slate-900/90 border border-slate-800 rounded-xl p-1 text-xs">
            <span className="hidden md:flex items-center gap-1 px-2 text-slate-400 font-medium">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              Speed Boost:
            </span>
            {[
              { threads: 4, label: '4x Fast' },
              { threads: 8, label: '8x Turbo' },
              { threads: 16, label: '16x Ultra' },
            ].map((opt) => (
              <button
                key={opt.threads}
                type="button"
                onClick={() => setSpeedThreads(opt.threads)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                  speedThreads === opt.threads
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={`Download video fragments across ${opt.threads} parallel connections`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Engine health badge */}
          <div
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium ${
              backendOnline
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
            title={ffmpegEnabled ? 'Turbo Stream Engine + HD Remuxer Online' : 'Stream Engine Ready'}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                backendOnline ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span>{backendOnline ? 'Engine Ready' : 'Connecting...'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
