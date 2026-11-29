export const SUPPORTED_PLATFORMS = [
  {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YouTube',
    subtitle: 'Videos & Shorts',
    color: '#D94A4A',
  },
  {
    id: 'youtube_playlist',
    name: 'YouTube Playlist',
    shortName: 'Playlists',
    subtitle: 'Full playlists',
    color: '#D96B43',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    shortName: 'Instagram',
    subtitle: 'Reels & Posts',
    color: '#C85A82',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    shortName: 'TikTok',
    subtitle: 'Original videos',
    color: '#3A9690',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    shortName: 'Facebook',
    subtitle: 'Watch & Reels',
    color: '#4A78B8',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X / Twitter',
    subtitle: 'Clips & Posts',
    color: '#5289A8',
  },
  {
    id: 'threads',
    name: 'Threads',
    shortName: 'Threads',
    subtitle: 'Video posts',
    color: '#7A68A6',
  },
  {
    id: 'pornhub',
    name: 'Pornhub',
    shortName: 'Pornhub',
    subtitle: 'Direct MP4',
    color: '#C88438',
  },
];

const PLATFORM_MAP = Object.fromEntries(SUPPORTED_PLATFORMS.map((p) => [p.id, p]));

function detectYoutube(host, path, listId, videoId, normalizedUrl) {
  const isDedicatedPlaylist =
    path.includes('/playlist') || (Boolean(listId) && !videoId && !host.includes('youtu.be'));
  if (isDedicatedPlaylist) {
    return {
      ...PLATFORM_MAP.youtube_playlist,
      valid: true,
      isPlaylist: true,
      hasPlaylistParam: true,
      playlistId: listId,
      mediaSubtype: 'Playlist',
      normalizedUrl,
    };
  }

  let mediaSubtype = 'Video';
  if (path.includes('/shorts/')) {
    mediaSubtype = 'Short';
  } else if (path.includes('/live/')) {
    mediaSubtype = 'Live';
  } else if (listId) {
    mediaSubtype = 'Video in Playlist';
  }

  return {
    ...PLATFORM_MAP.youtube,
    valid: true,
    isPlaylist: false,
    hasPlaylistParam: Boolean(listId),
    playlistId: listId,
    mediaSubtype,
    normalizedUrl,
  };
}

function resolveSocialSubtype(platformId, host, path) {
  if (platformId === 'facebook') {
    if (path.includes('/reel')) return 'Reel';
    if (host.includes('fb.watch') || path.includes('/watch')) return 'Watch';
    return 'Video';
  }
  if (platformId === 'instagram') {
    if (path.includes('/reel')) return 'Reel';
    if (path.includes('/stories/')) return 'Story';
    if (path.includes('/p/')) return 'Post';
    return 'Media';
  }
  if (platformId === 'tiktok' && path.includes('/photo/')) {
    return 'Photo / Audio';
  }
  return 'Video';
}

function matchSocialPlatformId(host) {
  if (host.includes('facebook.com') || host.includes('fb.watch') || host.includes('fb.com')) {
    return 'facebook';
  }
  if (host.includes('instagram.com') || host.includes('instagr.am')) {
    return 'instagram';
  }
  if (host.includes('tiktok.com')) {
    return 'tiktok';
  }
  if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com') || host === 't.co') {
    return 'x';
  }
  if (host.includes('threads.net') || host.includes('threads.com')) {
    return 'threads';
  }
  if (host.includes('pornhub.com') || host.includes('pornhub.org')) {
    return 'pornhub';
  }
  return null;
}

const INVISIBLE_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]+/g;

export function extractCleanUrl(rawInput) {
  const cleaned = String(rawInput || '').replace(INVISIBLE_CHARS_RE, '').trim();
  if (!cleaned) {
    return '';
  }

  // If the clipboard contains social share caption text around an http(s) link, extract the URL
  const httpMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
  if (httpMatch) {
    return httpMatch[0].replace(/[.,;!?)+]+$/, '');
  }

  return cleaned;
}

export function buildFileDownloadUrl(job) {
  if (!job?.job_id) return '#';
  if (!job.url) return `/api/file/${job.job_id}`;
  const params = new URLSearchParams();
  params.set('url', job.url);
  if (job.quality) params.set('quality', job.quality);
  if (job.audio_format) params.set('audio_format', job.audio_format);
  if (job.title) params.set('title', job.title);
  if (job.clip_start) params.set('clip_start', job.clip_start);
  if (job.clip_end) params.set('clip_end', job.clip_end);
  if (job.subtitles) params.set('subtitles', 'true');
  return `/api/file/${job.job_id}?${params.toString()}`;
}

export function detectPlatformClient(rawUrl) {
  const trimmed = extractCleanUrl(rawUrl);
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }

  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withProto);
    if (!parsed.hostname?.includes('.')) {
      return null;
    }
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  const listId = parsed.searchParams.get('list');
  const videoId = parsed.searchParams.get('v');

  if (host.includes('youtube.com') || host.includes('youtu.be')) {
    return detectYoutube(host, path, listId, videoId, withProto);
  }

  const socialId = matchSocialPlatformId(host);
  if (socialId && PLATFORM_MAP[socialId]) {
    return {
      ...PLATFORM_MAP[socialId],
      valid: true,
      isPlaylist: false,
      hasPlaylistParam: false,
      mediaSubtype: resolveSocialSubtype(socialId, host, path),
      normalizedUrl: withProto,
    };
  }

  const cleanHost = host.replace(/^www\./, '');
  return {
    id: 'universal',
    name: cleanHost,
    shortName: cleanHost,
    subtitle: 'Web Video',
    color: '#2d6a5e',
    valid: true,
    isPlaylist: false,
    hasPlaylistParam: Boolean(listId),
    mediaSubtype: 'Video',
    normalizedUrl: withProto,
  };
}
