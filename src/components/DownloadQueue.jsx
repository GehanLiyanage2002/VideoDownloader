import React from 'react';
import {
  Download,
  AlertCircle,
  Loader2,
  X,
  Check,
} from 'lucide-react';

export default function DownloadQueue({ jobs, onRemoveJob, onClearCompleted }) {
  if (!jobs || jobs.length === 0) return null;

  const hasFinished = jobs.some(
    (j) => j.status === 'completed' || j.status === 'error'
  );

  return (
    <section className="max-w-2xl mx-auto px-4 sm:px-6 mt-4">
      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between">
          <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
            Downloads
          </h3>

          {hasFinished && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              Clear finished
            </button>
          )}
        </div>

        <div className="divide-y divide-[var(--border-color)] max-h-[320px] overflow-y-auto">
          {jobs.map((job) => {
            const isDone = job.status === 'completed';
            const isError = job.status === 'error';
            const isWorking = !isDone && !isError;
            const percent = Math.round(job.percent || 0);
            const qualityLabel =
              job.quality === 'original' ? 'Original' : job.quality?.toUpperCase();

            return (
              <div
                key={job.job_id}
                className="px-4 py-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--bg-subtle)] text-[var(--text-secondary)] shrink-0">
                      {qualityLabel}
                    </span>
                    <h4 className="font-medium text-xs sm:text-sm text-[var(--text-primary)] truncate">
                      {job.title}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isWorking && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                        <span>
                          {job.status === 'merging'
                            ? 'Finishing...'
                            : `${percent}%`}
                        </span>
                      </span>
                    )}

                    {isDone && (
                      <a
                        href={`/api/file/${job.job_id}`}
                        download={job.filename || true}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-white text-xs font-medium inline-flex items-center gap-1 transition"
                      >
                        <Download className="w-3 h-3" />
                        <span>Save</span>
                      </a>
                    )}

                    {isError && (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--danger-text)]">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Failed</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveJob(job.job_id)}
                      className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                      title="Remove"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress bar for active jobs or error details */}
                {isWorking && (
                  <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
                    />
                  </div>
                )}

                {isDone && (
                  <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                    <Check className="w-3 h-3 text-[var(--accent)]" />
                    <span>Ready — saved to your downloads</span>
                  </div>
                )}

                {isError && job.error && (
                  <p className="text-[11px] text-[var(--danger-text)]">
                    {job.error}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
