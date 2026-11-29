import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Navbar from './components/Navbar';
import UrlInputHero from './components/UrlInputHero';
import VideoResultCard from './components/VideoResultCard';
import PlaylistView from './components/PlaylistView';
import DownloadQueue from './components/DownloadQueue';
import PlatformGrid from './components/PlatformGrid';
import {
  detectPlatformClient,
  extractCleanUrl,
  buildFileDownloadUrl,
} from './utils/platformDetector';
import { AlertCircle } from 'lucide-react';

const ACTIVE_STATUSES = new Set(['queued', 'downloading', 'merging']);
const STORAGE_KEYS = {
  THEME: 'omnistream_dark_mode',
  THREADS: 'omnistream_speed_threads',
  JOBS: 'omnistream_recent_jobs',
};

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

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
      link.href = buildFileDownloadUrl(doneJob);
      link.setAttribute('download', doneJob.filename || 'video.mp4');
      document.body.appendChild(link);
      link.click();
      link.remove();
    }, idx * 600);
  });
}

async function parseApiJson(res, fallbackErrorMsg) {
  const rawText = await res.text();
  let data = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const detail =
      (data && (data.detail || data.message || data.error)) ||
      (res.status >= 500
        ? 'Backend server is unreachable or encountered an error. Please make sure the backend server (python run.py) is running.'
        : fallbackErrorMsg);
    throw new Error(detail);
  }

  if (!data || typeof data !== 'object') {
    throw new Error(
      'Received an unexpected non-JSON response from the server. Please make sure the backend server (python run.py) is running.'
    );
  }

  return data;
}

function formatUserFacingError(err, fallbackMsg) {
  const msg = String(err?.message || '').trim();
  if (!msg) return fallbackMsg;
  if (/expected pattern|unexpected token|unexpected end of json|failed to fetch|load failed|networkerror/i.test(msg)) {
    return 'Unable to connect to the backend video service. Please make sure the backend server (python run.py) is running and try again.';
  }
  return msg;
}

export default function App() {
  const [url, setUrl] = useState('');
  const [extractPlaylistMode, setExtractPlaylistMode] = useState(null);
  const [speedThreads, setSpeedThreads] = useState(() =>
    loadStoredJson(STORAGE_KEYS.THREADS, 8)
  );
  const [selectedQuality, setSelectedQuality] = useState('original');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [analyzedMedia, setAnalyzedMedia] = useState(null);
  const [downloadJobs, setDownloadJobs] = useState(() =>
    loadStoredJson(STORAGE_KEYS.JOBS, [])
  );
  const [isZipping, setIsZipping] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [darkMode, setDarkMode] = useState(() =>
    loadStoredJson(STORAGE_KEYS.THEME, false)
  );

  const triggeredAutoSaveIds = useRef(
    new Set(
      loadStoredJson(STORAGE_KEYS.JOBS, [])
        .filter((j) => j.status === 'completed')
        .map((j) => j.job_id)
    )
  );
  const jobsRef = useRef([]);
  const analyzeAbortRef = useRef(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify(darkMode));
    } catch {
      // ignore storage quota errors
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.THREADS, JSON.stringify(speedThreads));
    } catch {
      // ignore
    }
  }, [speedThreads]);

  useEffect(() => {
    jobsRef.current = downloadJobs;
    try {
      localStorage.setItem(
        STORAGE_KEYS.JOBS,
        JSON.stringify(downloadJobs.slice(0, 20))
      );
    } catch {
      // ignore
    }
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
        if (res.ok && mounted) {
          setBackendOnline(true);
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
      const targetUrl = extractCleanUrl(inputUrl ?? url ?? '');
      if (!targetUrl) return;

      const clientDetected = detectPlatformClient(targetUrl);
      if (!clientDetected?.valid) {
        setAnalysisError('Please enter a valid video or playlist link.');
        return;
      }

      const normalizedTargetUrl = clientDetected.normalizedUrl || targetUrl;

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
            url: normalizedTargetUrl,
            extract_playlist: playlistOverride,
          }),
          signal: controller.signal,
        });

        const data = await parseApiJson(res, 'Could not load video details.');

        setAnalyzedMedia(data);
        setBackendOnline(true);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setAnalysisError(
          formatUserFacingError(
            err,
            'Unable to load this link. Please check the URL and try again.'
          )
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
    clip_start = null,
    clip_end = null,
    subtitles = false,
    audio_format = 'm4a',
  }) => {
    setAnalysisError(null);
    const cleanTargetUrl = extractCleanUrl(targetUrl);
    try {
      const res = await fetch('/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: cleanTargetUrl,
          quality: quality || selectedQuality,
          speed_boost_threads: speedThreads,
          title,
          platform_id,
          clip_start,
          clip_end,
          subtitles,
          audio_format,
        }),
      });
      const data = await parseApiJson(res, 'Failed to start download.');
      if (data.status === 'error') {
        throw new Error(data.error || 'Failed to download media.');
      }
      setDownloadJobs((prev) => [data, ...prev.slice(0, 29)]);
      if (
        data.status === 'completed' &&
        data.job_id &&
        !triggeredAutoSaveIds.current.has(data.job_id)
      ) {
        triggeredAutoSaveIds.current.add(data.job_id);
        triggerStaggeredBrowserSaves([data]);
      }
    } catch (err) {
      setAnalysisError(formatUserFacingError(err, 'Failed to start download.'));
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

  const handleCancelJob = async (jobId) => {
    try {
      const res = await fetch(`/api/cancel/${jobId}`, { method: 'POST' });
      if (res.ok) {
        const updated = await res.json();
        setDownloadJobs((prev) =>
          prev.map((j) => (j.job_id === jobId ? { ...j, ...updated } : j))
        );
      }
    } catch {
      // Fallback: mark cancelled locally
      setDownloadJobs((prev) =>
        prev.map((j) =>
          j.job_id === jobId ? { ...j, status: 'cancelled' } : j
        )
      );
    }
  };

  const handleDownloadZip = async (jobIds) => {
    if (!jobIds || jobIds.length < 2 || isZipping) return;
    setIsZipping(true);
    setAnalysisError(null);
    try {
      const res = await fetch('/api/zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_ids: jobIds }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Could not create ZIP archive.');
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', 'OmniStream_Downloads.zip');
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setAnalysisError(err.message || 'Failed to download ZIP bundle.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleRemoveJob = (jobId) => {
    setDownloadJobs((prev) => prev.filter((j) => j.job_id !== jobId));
  };

  const handleClearCompleted = () => {
    setDownloadJobs((prev) =>
      prev.filter((j) => ACTIVE_STATUSES.has(j.status))
    );
  };

  const handleSelectPlatformSample = () => {
    document.getElementById('video-url-input')?.focus();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      <Navbar
        speedThreads={speedThreads}
        setSpeedThreads={setSpeedThreads}
        backendOnline={backendOnline}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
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
        />

        {analysisError && (
          <div className="max-w-2xl mx-auto px-4 sm:px-6 mt-2">
            <div className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] text-[var(--danger-text)] text-xs sm:text-sm flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <div className="flex-1">{analysisError}</div>
            </div>
          </div>
        )}

        {analyzedMedia && !analyzedMedia.is_playlist && (
          <VideoResultCard
            media={analyzedMedia}
            selectedQuality={selectedQuality}
            setSelectedQuality={setSelectedQuality}
            onStartDownload={handleStartDownload}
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

        <DownloadQueue
          jobs={downloadJobs}
          onRemoveJob={handleRemoveJob}
          onCancelJob={handleCancelJob}
          onClearCompleted={handleClearCompleted}
          onDownloadZip={handleDownloadZip}
          isZipping={isZipping}
        />

        <PlatformGrid onSelectSample={handleSelectPlatformSample} />
      </main>

      <footer className="border-t border-[var(--border-color)] py-5 px-4 text-center text-xs text-[var(--text-muted)]">
        <div className="max-w-3xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>OmniStream — Simple Video Downloader</span>
          <span>For personal media archiving</span>
        </div>
      </footer>
    </div>
  );
}
