import React from 'react';
import {
  Download,
  AlertCircle,
  Loader2,
  Zap,
  Trash2,
  FolderDown,
} from 'lucide-react';

function getJobStatusMessage(job, isDone, isError) {
  if (isDone) {
    return 'Completed — Browser download triggered automatically';
  }
  if (isError) {
    return job.error || 'Stream extraction error';
  }
  if (job.status === 'merging') {
    return 'Remuxing high-speed video & audio containers...';
  }
  return `Downloading across ${job.threads || 8} concurrent connections`;
}

function getProgressBarColor(isDone, isError) {
  if (isDone) {
    return 'bg-gradient-to-r from-emerald-500 to-teal-400';
  }
  if (isError) {
    return 'bg-rose-500';
  }
  return 'bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500';
}

export default function DownloadQueue({ jobs, onRemoveJob, onClearCompleted }) {
  if (!jobs || jobs.length === 0) return null;

  const activeCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'downloading' || j.status === 'merging'
  ).length;

  return (
    <section className="max-w-4xl mx-auto px-3 sm:px-6 mt-6">
      <div className="rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center">
              <FolderDown className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                <span>Turbo Download Manager</span>
                {activeCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    {activeCount} Active
                  </span>
                )}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClearCompleted}
            className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            Clear Finished
          </button>
        </div>

        {/* Jobs List */}
        <div className="divide-y divide-slate-800/70 max-h-[380px] overflow-y-auto">
          {jobs.map((job) => {
            const isDone = job.status === 'completed';
            const isError = job.status === 'error';
            const isWorking = !isDone && !isError;
            const statusText = getJobStatusMessage(job, isDone, isError);
            const barColorClass = getProgressBarColor(isDone, isError);
            const qualityLabel =
              job.quality === 'original' ? 'Original Max' : job.quality?.toUpperCase();

            return (
              <div
                key={job.job_id}
                className="p-4 sm:px-6 flex flex-col gap-2.5 hover:bg-slate-950/30 transition"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-800 text-slate-300">
                        {job.platform_name || 'Video'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {qualityLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <Zap className="w-3 h-3 fill-amber-400" />
                        {job.threads || 8}x Streams
                      </span>
                    </div>
                    <h4 className="font-semibold text-sm text-white truncate mt-1.5">
                      {job.title}
                    </h4>
                  </div>

                  {/* Action / Status Right Side */}
                  <div className="flex items-center gap-2 shrink-0">
                    {isWorking && (
                      <div className="flex items-center gap-2 text-xs text-indigo-300 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                        <span>{job.speed_human || 'Accelerating...'}</span>
                      </div>
                    )}

                    {isDone && (
                      <a
                        href={`/api/file/${job.job_id}`}
                        download={job.filename || true}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Save to Device</span>
                      </a>
                    )}

                    {isError && (
                      <span className="inline-flex items-center gap-1 text-xs text-rose-400 font-semibold">
                        <AlertCircle className="w-4 h-4" />
                        Failed
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveJob(job.job_id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition cursor-pointer"
                      title="Remove from list"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                    <span>{statusText}</span>
                    <span className="font-bold text-slate-200">
                      {Math.round(job.percent || 0)}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                      style={{ width: `${Math.max(4, Math.min(100, job.percent || 0))}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
