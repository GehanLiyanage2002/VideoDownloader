import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Navbar from './components/Navbar';
import UrlInputHero from './components/UrlInputHero';
import VideoResultCard from './components/VideoResultCard';
import PlaylistView from './components/PlaylistView';
import DownloadQueue from './components/DownloadQueue';
import PlatformGrid from './components/PlatformGrid';
import { detectPlatformClient } from './utils/platformDetector';
import { AlertCircle } from 'lucide-react';

const ACTIVE_STATUSES = new Set(['queued', 'downloading', 'merging']);

function hasJobChanged(existing, updated) {
  return (
    updated.status !== existing.status ||
    updated.percent !== existing.percent ||
    updated.speed_human !== existing.speed_human ||
    updated.filename !== existing.filename
  );
}

function mergeJobUpdates(prevJobs, returnedMap, autoSavedIds) {
  let changed = false;
  const newlyCompleted = [];

  const nextJobs = prevJobs.map((existing) => {
    if (!ACTIVE_STATUSES.has(existing.status)) {
      return existing;
    }

    const updated = returnedMap.get(existing.job_id);
    if (!updated) {
      changed = true;
      return {
        ...existing,
        status: 'error',
        error: 'Download session expired or server restarted.',
        speed_human: 'Interrupted',
      };
    }

    if (hasJobChanged(existing, updated)) {
      changed = true;
      if (updated.status === 'completed' && !autoSavedIds.has(updated.job_id)) {
        autoSavedIds.add(updated.job_id);
        newlyCompleted.push(updated);
      }
      return updated;
    }
    return existing;
  });

  return { nextJobs: changed ? nextJobs : prevJobs, newlyCompleted };
}

function triggerStaggeredBrowserSaves(completedJobs) {
  completedJobs.forEach((doneJob, idx) => {
    setTimeout(() => {
      const link = document.createElement('a');
      link.href = `/api/file/${doneJob.job_id}`;
      link.setAttribute('download', doneJob.filename || 'video.mp4');
      document.body.appendChild(link);
      link.click();
      link.remove();
    }, idx * 600);
  });
}

export default function App() {
  const [url, setUrl] = useState('');
  const [extractPlaylistMode, setExtractPlaylistMode] = useState(null);
  const [speedThreads, setSpeedThreads] = useState(8);
  const [selectedQuality, setSelectedQuality] = useState('original');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [analyzedMedia, setAnalyzedMedia] = useState(null);
  const [downloadJobs, setDownloadJobs] = useState([]);
  const [backendOnline, setBackendOnline] = useState(false);
  const [ffmpegEnabled, setFfmpegEnabled] = useState(false);

  const triggeredAutoSaveIds = useRef(new Set());
  const jobsRef = useRef([]);
  const analyzeAbortRef = useRef(null);

  useEffect(() => {
    jobsRef.current = downloadJobs;
  }, [downloadJobs]);

  const hasActiveJobs = useMemo(
    () => downloadJobs.some((j) => ACTIVE_STATUSES.has(j.status)),
    [downloadJobs]
  );

  const detectedPlatform = useMemo(() => detectPlatformClient(url), [url]);

  useEffect(() => {
    let mounted = true;
    const checkHealth = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const res = await fetch('/api/health', { signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (mounted) {
            setBackendOnline(true);
            setFfmpegEnabled(Boolean(data.ffmpeg_enabled));
          }
        }
      } catch {
        if (mounted) setBackendOnline(false);
      }
    };
    checkHealth();
    const timer = setInterval(checkHealth, 20000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!hasActiveJobs) return undefined;

    let cancelled = false;
    let timerId = null;

    const pollOnce = async () => {
      if (cancelled) return;

      const currentActiveIds = jobsRef.current
        .filter((j) => ACTIVE_STATUSES.has(j.status))
        .map((j) => j.job_id);

      if (currentActiveIds.length === 0) return;

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const res = await fetch('/api/progress/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ job_ids: currentActiveIds }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (res.ok && !cancelled) {
          const payload = await res.json();
          const returnedMap = new Map(
            (payload.jobs || []).map((j) => [j.job_id, j])
          );

          let toSave = [];
          setDownloadJobs((prev) => {
            const { nextJobs, newlyCompleted } = mergeJobUpdates(
              prev,
              returnedMap,
              triggeredAutoSaveIds.current
            );
            toSave = newlyCompleted;
            return nextJobs;
          });
          triggerStaggeredBrowserSaves(toSave);
        }
      } catch (err) {
        console.debug('Transient progress poll skipped:', err?.message);
      }

      if (!cancelled) {
        timerId = setTimeout(pollOnce, 1200);
      }
    };

    timerId = setTimeout(pollOnce, 800);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [hasActiveJobs]);

  const handleAnalyze = useCallback(
    async (inputUrl, playlistOverride = null) => {
      const targetUrl = (inputUrl ?? url ?? '').trim();
      if (!targetUrl) return;

      const clientDetected = detectPlatformClient(targetUrl);
      if (!clientDetected?.valid) {
        setAnalysisError('Please enter a valid social media video or playlist URL.');
        return;
      }

      analyzeAbortRef.current?.abort();
      const controller = new AbortController();
      analyzeAbortRef.current = controller;

      setIsAnalyzing(true);
      setAnalysisError(null);

      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: targetUrl,
            extract_playlist: playlistOverride,
          }),
          signal: controller.signal,
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || 'Failed to analyze video URL.');
        }

        setAnalyzedMedia(data);
        setBackendOnline(true);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setAnalysisError(
          err.message || 'Unable to inspect media URL. Check your link and try again.'
        );
      } finally {
        if (analyzeAbortRef.current === controller) {
          setIsAnalyzing(false);
        }
      }
    },
    [url]
  );

  const handleStartDownload = async ({
    url: targetUrl,
    quality,
    title,
    platform_id,
  }) => {
    try {
      const res = await fetch('/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetUrl,
          quality: quality || selectedQuality,
          speed_boost_threads: speedThreads,
          title,
          platform_id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to start download job.');
      }
      setDownloadJobs((prev) => [data, ...prev.slice(0, 29)]);
    } catch (err) {
      setAnalysisError(err.message || 'Failed to start download.');
    }
  };

  const handleBatchDownload = async (items, quality) => {
    const batchSlice = items.slice(0, 10);
    for (const item of batchSlice) {
      await handleStartDownload({
        url: item.url,
        quality,
        title: item.title,
        platform_id: 'youtube',
      });
      await new Promise((r) => setTimeout(r, 150));
    }
  };

  const handleRemoveJob = (jobId) => {
    setDownloadJobs((prev) => prev.filter((j) => j.job_id !== jobId));
  };

  const handleClearCompleted = () => {
    setDownloadJobs((prev) =>
      prev.filter((j) => j.status !== 'completed' && j.status !== 'error')
    );
  };

  const handleSelectPlatformSample = () => {
    document.getElementById('video-url-input')?.focus();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#070A12] text-slate-100">
      <Navbar
        speedThreads={speedThreads}
        setSpeedThreads={setSpeedThreads}
        backendOnline={backendOnline}
        ffmpegEnabled={ffmpegEnabled}
      />

      <main className="flex-1 pb-16">
        <UrlInputHero
          url={url}
          setUrl={setUrl}
          detectedPlatform={detectedPlatform}
          extractPlaylistMode={extractPlaylistMode}
          setExtractPlaylistMode={setExtractPlaylistMode}
          onAnalyze={handleAnalyze}
          isAnalyzing={isAnalyzing}
          speedThreads={speedThreads}
        />

        {analysisError && (
          <div className="max-w-3xl mx-auto px-3 sm:px-6 mt-3">
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">{analysisError}</div>
            </div>
          </div>
        )}

        <DownloadQueue
          jobs={downloadJobs}
          onRemoveJob={handleRemoveJob}
          onClearCompleted={handleClearCompleted}
        />

        {analyzedMedia && !analyzedMedia.is_playlist && (
          <VideoResultCard
            media={analyzedMedia}
            selectedQuality={selectedQuality}
            setSelectedQuality={setSelectedQuality}
            onStartDownload={handleStartDownload}
            speedThreads={speedThreads}
          />
        )}

        {analyzedMedia && analyzedMedia.is_playlist && (
          <PlaylistView
            media={analyzedMedia}
            selectedQuality={selectedQuality}
            setSelectedQuality={setSelectedQuality}
            onStartDownload={handleStartDownload}
            onBatchDownload={handleBatchDownload}
          />
        )}

        <PlatformGrid onSelectSample={handleSelectPlatformSample} />
      </main>

      <footer className="border-t border-slate-800/80 bg-[#05070D] py-6 px-4 text-center text-xs text-slate-500">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            <strong className="text-slate-300">OmniStream Turbo 2.1</strong> — Universal Social Media Video &amp; Playlist Downloader
          </p>
          <p>
            For personal &amp; authorized media archiving only • Supports 480p, 720p &amp; Original Quality
          </p>
        </div>
      </footer>
    </div>
  );
}
