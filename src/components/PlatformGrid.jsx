import React from 'react';
import { SUPPORTED_PLATFORMS } from '../utils/platformDetector';

export default function PlatformGrid({ onSelectSample }) {
  return (
    <section className="max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-10">
      {/* Quiet supported platforms strip */}
      <div className="text-center">
        <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)] mb-3">
          Works with
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {SUPPORTED_PLATFORMS.map((platform) => (
            <button
              key={platform.id}
              type="button"
              onClick={() => onSelectSample?.(platform)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: platform.color }}
              />
              <span>{platform.shortName}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Minimal 3-step reassurance */}
      <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
        {[
          {
            step: '1',
            title: 'Paste a link',
            desc: 'Copy any video or playlist URL from your browser or app.',
          },
          {
            step: '2',
            title: 'Pick a quality',
            desc: 'Choose Original, 720p, 480p, or audio-only M4A.',
          },
          {
            step: '3',
            title: 'Save to device',
            desc: 'Your file downloads directly to your browser.',
          },
        ].map((item) => (
          <div
            key={item.step}
            className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]"
          >
            <div className="w-6 h-6 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-semibold flex items-center justify-center mx-auto mb-2">
              {item.step}
            </div>
            <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              {item.title}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              {item.desc}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
