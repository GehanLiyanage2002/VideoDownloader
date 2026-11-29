import React from 'react';
import {
  Zap,
  Smartphone,
  Sliders,
  Globe,
} from 'lucide-react';
import { SUPPORTED_PLATFORMS } from '../utils/platformDetector';

const ARCHITECTURE_FEATURES = [
  {
    icon: Globe,
    title: 'Instant Platform Auto-Detection',
    desc: 'Real-time URL host & path inspection automatically recognizes YouTube, YouTube Playlists, Facebook, Instagram, TikTok, X, Threads, and Pornhub.',
    accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    icon: Sliders,
    title: '480p, 720p & Original Quality',
    desc: 'Choose between Data-Saver 480p SD, balanced 720p HD, uncompressed Original Source Quality (1080p/4K), or direct Audio extraction.',
    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    icon: Zap,
    title: 'Multi-Thread Speed Acceleration',
    desc: 'Splits HLS/DASH video streams into 8 to 16 concurrent fragment connections with 10MB dynamic HTTP chunking to bypass bandwidth throttling.',
    accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
  {
    icon: Smartphone,
    title: 'Mobile-First & Zero Software',
    desc: '100% browser-based workflow designed for iOS, Android, tablets, and desktop browsers with one-tap clipboard paste and direct device saving.',
    accent: 'text-pink-400 bg-pink-500/10 border-pink-500/20',
  },
];

export default function PlatformGrid({ onSelectSample }) {
  return (
    <section className="max-w-6xl mx-auto px-3 sm:px-6 py-10 sm:py-14">
      {/* Supported Platforms Grid */}
      <div className="text-center mb-8">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white">
          All Major Social Platforms Supported
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Just paste any video or playlist link above — the platform &amp; available qualities are detected automatically
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {SUPPORTED_PLATFORMS.map((platform) => (
          <button
            key={platform.id}
            type="button"
            onClick={() => onSelectSample?.(platform)}
            className="text-left group p-4 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800/90 hover:border-slate-700 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center justify-between w-full">
              <span
                className="w-3 h-3 rounded-full shadow"
                style={{ backgroundColor: platform.color }}
              />
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-800 text-slate-400 group-hover:text-slate-200">
                Auto-Detect
              </span>
            </div>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-white group-hover:text-indigo-300 transition">
                {platform.name}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                {platform.subtitle}
              </p>
            </div>
            <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between w-full text-[11px] text-slate-500">
              <span>480p • 720p • Original</span>
              <span className="text-indigo-400 font-semibold">
                Ready →
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Methodology & Modern Architecture Cards */}
      <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {ARCHITECTURE_FEATURES.map((feat) => {
          const IconComponent = feat.icon;
          return (
            <div
              key={feat.title}
              className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex flex-col gap-3"
            >
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center ${feat.accent}`}
              >
                <IconComponent className="w-5 h-5" />
              </div>
              <h3 className="font-display font-bold text-sm sm:text-base text-white">
                {feat.title}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {feat.desc}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
