import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import {
  detectPlatformClient,
  extractCleanUrl,
  SUPPORTED_PLATFORMS,
} from '../src/utils/platformDetector.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

/**
 * Compiles all React JSX components in memory using esbuild (write: false)
 * so we can run fast, zero-disk-IO component rendering & QA assertions.
 */
async function loadCompiledComponents() {
  const esbuild = require('esbuild');
  const virtualEntry = `
    export { default as Navbar } from './src/components/Navbar.jsx';
    export { default as UrlInputHero } from './src/components/UrlInputHero.jsx';
    export { default as VideoResultCard } from './src/components/VideoResultCard.jsx';
    export { default as PlaylistView } from './src/components/PlaylistView.jsx';
    export { default as DownloadQueue } from './src/components/DownloadQueue.jsx';
    export { default as PlatformGrid } from './src/components/PlatformGrid.jsx';
    export { default as App } from './src/App.jsx';
  `;

  const result = await esbuild.build({
    stdin: {
      contents: virtualEntry,
      resolveDir: rootDir,
      sourcefile: 'virtual-test-entry.jsx',
      loader: 'jsx',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'lucide-react'],
  });

  const code = result.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', code);
  fn(require, mod, mod.exports);
  return mod.exports;
}

function renderHtml(Component, props = {}) {
  return ReactDOMServer.renderToStaticMarkup(React.createElement(Component, props));
}

test('Frontend Platform Detector — Supported Platforms Configuration', () => {
  assert.equal(SUPPORTED_PLATFORMS.length, 8);
  const ids = SUPPORTED_PLATFORMS.map((p) => p.id);
  assert.deepEqual(ids, [
    'youtube',
    'youtube_playlist',
    'instagram',
    'tiktok',
    'facebook',
    'x',
    'threads',
    'pornhub',
  ]);
});

test('Frontend Platform Detector — YouTube Video, Shorts, Live, and Playlists', () => {
  const video = detectPlatformClient('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(video.valid, true);
  assert.equal(video.id, 'youtube');
  assert.equal(video.isPlaylist, false);
  assert.equal(video.mediaSubtype, 'Video');

  const short = detectPlatformClient('https://www.youtube.com/shorts/abc123xyz');
  assert.equal(short.id, 'youtube');
  assert.equal(short.mediaSubtype, 'Short');

  const live = detectPlatformClient('https://www.youtube.com/live/xyz987');
  assert.equal(live.id, 'youtube');
  assert.equal(live.mediaSubtype, 'Live');

  const playlist = detectPlatformClient(
    'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'
  );
  assert.equal(playlist.id, 'youtube_playlist');
  assert.equal(playlist.isPlaylist, true);
  assert.equal(playlist.hasPlaylistParam, true);

  const videoWithPlaylist = detectPlatformClient(
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL12345'
  );
  assert.equal(videoWithPlaylist.id, 'youtube');
  assert.equal(videoWithPlaylist.isPlaylist, false);
  assert.equal(videoWithPlaylist.hasPlaylistParam, true);
  assert.equal(videoWithPlaylist.mediaSubtype, 'Video in Playlist');
});

test('Frontend Platform Detector — Social Platforms & Universal Fallback', () => {
  const igReel = detectPlatformClient('https://www.instagram.com/reel/C12345/');
  assert.equal(igReel.id, 'instagram');
  assert.equal(igReel.mediaSubtype, 'Reel');

  const fbWatch = detectPlatformClient('https://www.facebook.com/watch/?v=12345');
  assert.equal(fbWatch.id, 'facebook');
  assert.equal(fbWatch.mediaSubtype, 'Watch');

  const tiktok = detectPlatformClient('https://www.tiktok.com/@user/video/98765');
  assert.equal(tiktok.id, 'tiktok');
  assert.equal(tiktok.mediaSubtype, 'Video');

  const tiktokPhoto = detectPlatformClient('https://www.tiktok.com/@user/photo/98765');
  assert.equal(tiktokPhoto.id, 'tiktok');
  assert.equal(tiktokPhoto.mediaSubtype, 'Photo / Audio');

  const tiktokShort = detectPlatformClient('https://vt.tiktok.com/ZSsytN2DV/');
  assert.equal(tiktokShort.valid, true);
  assert.equal(tiktokShort.id, 'tiktok');
  assert.equal(tiktokShort.normalizedUrl, 'https://vt.tiktok.com/ZSsytN2DV/');

  const tiktokWithZeroWidth = detectPlatformClient('\u200Bhttps://vt.tiktok.com/ZSsytN2DV/\u200F');
  assert.equal(tiktokWithZeroWidth.valid, true);
  assert.equal(tiktokWithZeroWidth.id, 'tiktok');
  assert.equal(tiktokWithZeroWidth.normalizedUrl, 'https://vt.tiktok.com/ZSsytN2DV/');

  const tiktokShareSnippet = detectPlatformClient(
    'Check out this TikTok video! https://vt.tiktok.com/ZSsytN2DV/ #fyp'
  );
  assert.equal(tiktokShareSnippet.valid, true);
  assert.equal(tiktokShareSnippet.id, 'tiktok');
  assert.equal(tiktokShareSnippet.normalizedUrl, 'https://vt.tiktok.com/ZSsytN2DV/');
  assert.equal(
    extractCleanUrl('Check out this TikTok video! https://vt.tiktok.com/ZSsytN2DV/ #fyp'),
    'https://vt.tiktok.com/ZSsytN2DV/'
  );

  const xPost = detectPlatformClient('https://x.com/user/status/12345');
  assert.equal(xPost.id, 'x');

  const threads = detectPlatformClient('https://www.threads.net/@user/post/12345');
  assert.equal(threads.id, 'threads');

  const ph = detectPlatformClient('https://www.pornhub.com/view_video.php?viewkey=ph123');
  assert.equal(ph.id, 'pornhub');

  const universal = detectPlatformClient('vimeo.com/12345678');
  assert.equal(universal.valid, true);
  assert.equal(universal.id, 'universal');
  assert.equal(universal.normalizedUrl, 'https://vimeo.com/12345678');

  assert.equal(detectPlatformClient(''), null);
  assert.equal(detectPlatformClient('   '), null);
  assert.equal(detectPlatformClient('not-a-valid-host'), null);
});

test('React Components QA — Navbar renders calm brand, speed modes, and status', async () => {
  const { Navbar } = await loadCompiledComponents();

  const htmlFast = renderHtml(Navbar, {
    speedThreads: 8,
    setSpeedThreads: () => {},
    backendOnline: true,
    darkMode: false,
    setDarkMode: () => {},
  });
  assert.match(htmlFast, /OmniStream/);
  assert.match(htmlFast, /Ready/);
  assert.match(htmlFast, /Speed: Fast/);

  const htmlMaxOffline = renderHtml(Navbar, {
    speedThreads: 16,
    setSpeedThreads: () => {},
    backendOnline: false,
    darkMode: true,
    setDarkMode: () => {},
  });
  assert.match(htmlMaxOffline, /Offline/);
  assert.match(htmlMaxOffline, /Speed: Max/);
});

test('React Components QA — UrlInputHero renders calm header, paste action, and playlist toggle', async () => {
  const { UrlInputHero } = await loadCompiledComponents();

  const emptyHtml = renderHtml(UrlInputHero, {
    url: '',
    setUrl: () => {},
    detectedPlatform: null,
    extractPlaylistMode: null,
    setExtractPlaylistMode: () => {},
    onAnalyze: () => {},
    isAnalyzing: false,
  });
  assert.match(emptyHtml, /Save videos simply/);
  assert.match(emptyHtml, /Paste/);
  assert.match(emptyHtml, /Get Video/);

  const detectedWithPlaylist = detectPlatformClient(
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL12345'
  );
  const activeHtml = renderHtml(UrlInputHero, {
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL12345',
    setUrl: () => {},
    detectedPlatform: detectedWithPlaylist,
    extractPlaylistMode: false,
    setExtractPlaylistMode: () => {},
    onAnalyze: () => {},
    isAnalyzing: true,
  });
  assert.match(activeHtml, /YouTube/);
  assert.match(activeHtml, /Single Video/);
  assert.match(activeHtml, /Playlist/);
  assert.match(activeHtml, /Loading\.\.\./);
});

test('React Components QA — VideoResultCard renders 5 quality options and calm Options trigger', async () => {
  const { VideoResultCard } = await loadCompiledComponents();

  const sampleMedia = {
    is_playlist: false,
    title: 'Peaceful Nature Walk in 4K',
    uploader: 'Calm Studio',
    duration_string: '04:20',
    thumbnail: 'https://img.example.com/nature.jpg',
    webpage_url: 'https://www.youtube.com/watch?v=abc123',
    max_resolution: '4K UHD (2160p)',
    detection: {
      platform_id: 'youtube',
      platform_name: 'YouTube',
      color: '#D94A4A',
    },
  };

  const html = renderHtml(VideoResultCard, {
    media: sampleMedia,
    selectedQuality: '1080p',
    setSelectedQuality: () => {},
    onStartDownload: () => {},
  });

  assert.match(html, /Peaceful Nature Walk in 4K/);
  assert.match(html, /Calm Studio/);
  assert.match(html, /04:20/);
  assert.match(html, /Original/);
  assert.match(html, /1080p/);
  assert.match(html, /720p/);
  assert.match(html, /480p/);
  assert.match(html, /Audio/);
  assert.match(html, /Options/);
  assert.match(html, /Download 1080p \(MP4\)/);
});

test('React Components QA — PlaylistView renders items, 1080p selector, and batch count', async () => {
  const { PlaylistView } = await loadCompiledComponents();

  const playlistMedia = {
    is_playlist: true,
    title: 'Lo-Fi Study Beats Playlist',
    uploader: 'Chill Channel',
    playlist_items: [
      { id: 'v1', index: 1, title: 'Track One', duration_string: '02:30', url: 'https://youtu.be/v1' },
      { id: 'v2', index: 2, title: 'Track Two', duration_string: '03:15', url: 'https://youtu.be/v2' },
    ],
  };

  const html = renderHtml(PlaylistView, {
    media: playlistMedia,
    selectedQuality: '1080p',
    setSelectedQuality: () => {},
    onStartDownload: () => {},
    onBatchDownload: () => {},
  });

  assert.match(html, /Lo-Fi Study Beats Playlist/);
  assert.match(html, /2 videos/);
  assert.match(html, /Track One/);
  assert.match(html, /Track Two/);
  assert.match(html, /1080p/);
});

test('React Components QA — DownloadQueue renders progress, cancel, clip badge, and ZIP bundle button', async () => {
  const { DownloadQueue } = await loadCompiledComponents();

  const sampleJobs = [
    {
      job_id: 'job-1',
      title: 'Completed Clip One',
      quality: '1080p',
      clip_start: '00:10',
      clip_end: '00:30',
      status: 'completed',
      percent: 100,
      filename: 'Clip1.mp4',
    },
    {
      job_id: 'job-2',
      title: 'Completed Audio Two',
      quality: 'audio',
      audio_format: 'mp3',
      status: 'completed',
      percent: 100,
      filename: 'Audio2.mp3',
    },
    {
      job_id: 'job-3',
      title: 'Active Download Three',
      quality: '720p',
      status: 'downloading',
      percent: 42,
    },
    {
      job_id: 'job-4',
      title: 'Cancelled Download Four',
      quality: '480p',
      status: 'cancelled',
      percent: 15,
    },
  ];

  const html = renderHtml(DownloadQueue, {
    jobs: sampleJobs,
    onRemoveJob: () => {},
    onCancelJob: () => {},
    onClearCompleted: () => {},
    onDownloadZip: () => {},
    isZipping: false,
  });

  assert.match(html, /Save all \(2 as \.zip\)/);
  assert.match(html, /Clip/);
  assert.match(html, /MP3/);
  assert.match(html, /42%/);
  assert.match(html, /Cancelled/);
  assert.match(html, /Clear finished/);
});

test('React Components QA — PlatformGrid and full App tree render cleanly', async () => {
  const { PlatformGrid, App } = await loadCompiledComponents();

  const gridHtml = renderHtml(PlatformGrid, {});
  assert.match(gridHtml, /Works with/);
  assert.match(gridHtml, /Paste a link/);
  assert.match(gridHtml, /Pick a quality/);
  assert.match(gridHtml, /Save to device/);

  const appHtml = renderHtml(App, {});
  assert.match(appHtml, /OmniStream/);
  assert.match(appHtml, /Save videos simply/);
});
