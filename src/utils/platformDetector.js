export const SUPPORTED_PLATFORMS = [
  {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YouTube',
    subtitle: 'Videos, Shorts & 4K Streams',
    color: '#FF0033',
    bgBadge: 'bg-red-500/15 text-red-400 border-red-500/30',
    glowColor: 'shadow-red-500/20',
    gradient: 'from-red-600 to-rose-600',
    sampleUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  },
  {
    id: 'youtube_playlist',
    name: 'YouTube Playlist',
    shortName: 'YT Playlist',
    subtitle: 'Batch Multi-Video Playlists',
    color: '#FF3300',
    bgBadge: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
    glowColor: 'shadow-orange-500/20',
    gradient: 'from-red-600 via-orange-500 to-amber-500',
    sampleUrl: 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    shortName: 'Facebook',
    subtitle: 'Watch, Reels & Public Posts',
    color: '#1877F2',
    bgBadge: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    glowColor: 'shadow-blue-500/20',
    gradient: 'from-blue-600 to-indigo-600',
    sampleUrl: 'https://www.facebook.com/watch/?v=',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    shortName: 'Instagram',
    subtitle: 'Reels, Posts & IGTV Videos',
    color: '#E1306C',
    bgBadge: 'bg-pink-500/15 text-pink-400 border-pink-500/30',
    glowColor: 'shadow-pink-500/20',
    gradient: 'from-pink-500 via-purple-500 to-amber-500',
    sampleUrl: 'https://www.instagram.com/reel/',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    shortName: 'TikTok',
    subtitle: 'HD Original Video Streams',
    color: '#00F2FE',
    bgBadge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    glowColor: 'shadow-cyan-500/20',
    gradient: 'from-cyan-400 via-teal-500 to-rose-500',
    sampleUrl: 'https://www.tiktok.com/@user/video/',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X / Twitter',
    subtitle: 'Post Videos & Clips',
    color: '#38BDF8',
    bgBadge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    glowColor: 'shadow-sky-500/20',
    gradient: 'from-slate-700 via-sky-600 to-blue-500',
    sampleUrl: 'https://x.com/user/status/',
  },
  {
    id: 'threads',
    name: 'Threads',
    shortName: 'Threads',
    subtitle: 'Threads Video Posts',
    color: '#A855F7',
    bgBadge: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    glowColor: 'shadow-purple-500/20',
    gradient: 'from-zinc-700 via-purple-600 to-fuchsia-600',
    sampleUrl: 'https://www.threads.net/@user/post/',
  },
  {
    id: 'pornhub',
    name: 'Pornhub',
    shortName: 'Pornhub',
    subtitle: 'Direct MP4 Multi-Quality',
    color: '#FF9000',
    bgBadge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    glowColor: 'shadow-amber-500/20',
    gradient: 'from-amber-500 to-orange-600',
    sampleUrl: 'https://www.pornhub.com/view_video.php?viewkey=',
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
      mediaSubtype: 'Full YouTube Playlist',
      normalizedUrl,
    };
  }

  let mediaSubtype = 'YouTube Video';
  if (path.includes('/shorts/')) {
    mediaSubtype = 'YouTube Short';
  } else if (path.includes('/live/')) {
    mediaSubtype = 'YouTube Live Stream';
  } else if (listId) {
    mediaSubtype = 'Video + Playlist Detected';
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
    if (path.includes('/reel')) return 'Facebook Reel';
    if (host.includes('fb.watch') || path.includes('/watch')) return 'Facebook Watch';
    return 'Facebook Video';
  }
  if (platformId === 'instagram') {
    if (path.includes('/reel')) return 'Instagram Reel';
    if (path.includes('/stories/')) return 'Instagram Story';
    if (path.includes('/p/')) return 'Instagram Post';
    return 'Instagram Media';
  }
  const labels = {
    tiktok: 'TikTok Video',
    x: 'X Post Video',
    threads: 'Threads Video',
    pornhub: 'Pornhub Video',
  };
  return labels[platformId] || 'Direct Video Stream';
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

export function detectPlatformClient(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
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
    name: `Web Media (${cleanHost})`,
    shortName: cleanHost,
    subtitle: 'Universal Stream Extractor',
    color: '#8B5CF6',
    bgBadge: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    glowColor: 'shadow-violet-500/20',
    gradient: 'from-violet-600 to-indigo-600',
    valid: true,
    isPlaylist: false,
    hasPlaylistParam: Boolean(listId),
    mediaSubtype: 'Direct Video Stream',
    normalizedUrl: withProto,
  };
}
