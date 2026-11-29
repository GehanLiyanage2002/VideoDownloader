import React from 'react';
import { ArrowDownToLine, Sun, Moon } from 'lucide-react';

export default function Navbar({
  speedThreads,
  setSpeedThreads,
  backendOnline,
  darkMode,
  setDarkMode,
}) {
  const cycleSpeed = () => {
    const next = speedThreads === 4 ? 8 : speedThreads === 8 ? 16 : 4;
    setSpeedThreads(next);
  };

  const speedLabel =
    speedThreads === 4 ? 'Normal' : speedThreads === 8 ? 'Fast' : 'Max';

  return (
    <header className="border-b border-[var(--border-color)] bg-[var(--bg-card)]/80 backdrop-blur-sm sticky top-0 z-30">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        {/* Minimal Brand */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent)] flex items-center justify-center text-white">
            <ArrowDownToLine className="w-4 h-4" />
          </div>
          <span className="font-display font-semibold text-base tracking-tight text-[var(--text-primary)]">
            OmniStream
          </span>
        </div>

        {/* Quiet Controls */}
        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)]"
            title={backendOnline ? 'Server connected' : 'Connecting to server...'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                backendOnline ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-500'
              }`}
            />
            <span className="hidden sm:inline">
              {backendOnline ? 'Ready' : 'Offline'}
            </span>
          </div>

          <button
            type="button"
            onClick={cycleSpeed}
            className="px-2.5 py-1 rounded-full text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            title={`Download speed mode (${speedThreads} threads). Click to change.`}
          >
            Speed: {speedLabel}
          </button>

          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
