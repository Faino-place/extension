// Page capture 3/6, captions.
// The main video, if any: where it is now, and the captions on screen at that moment (HTML5 text-track cues, or
// captions the player renders as page text). No player API is called and nothing is downloaded.
(() => {
  const ns = globalThis.FainoCapture ||= {};
  ns.media = () => {
    try {
      const area = node => { const box = node.getBoundingClientRect(); return box.width * box.height; };
      const videos = [...document.querySelectorAll('video')].filter(node => area(node) > 40000).sort((a, b) => area(b) - area(a));
      // Spoken-word tracks only: players also keep hidden metadata/chapter tracks (e.g. storyboard thumbnail URLs).
      const spoken = track => ['subtitles', 'captions'].includes(track.kind) && ['showing', 'hidden'].includes(track.mode) && track.activeCues?.length;
      // Some players stack an ad player over the talk; the video whose captions are on is the one being read.
      const video = videos.find(node => [...(node.textTracks || [])].some(spoken)) || videos[0];
      if (!video) return null;
      const time = Math.max(0, Math.round((video.currentTime || 0) * 10) / 10);
      const clean = value => String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      // Players that draw captions as page text: YouTube, TED, Video.js (emulated tracks), Plyr, JW Player, Vimeo, Bilibili, Shaka, Netflix-style timed text.
      const CAPTION_TEXT = '.ytp-caption-segment, #subtitles-container, .vjs-text-track-display div > div, .plyr__caption, .jw-text-track-cue, .vp-captions, .bili-subtitle-x-subtitle-panel-text, .bpx-player-subtitle-panel-text, .shaka-text-container, .captions-text, .player-timedtext span';
      for (const track of [...(video.textTracks || [])]) {
        if (!spoken(track)) continue;
        const segments = [...track.activeCues].map(cue => ({ startSeconds: Math.max(0, cue.startTime), endSeconds: cue.endTime > cue.startTime ? cue.endTime : null, text: clean(cue.text) })).filter(segment => segment.text).sort((a, b) => a.startSeconds - b.startSeconds);
        if (segments.length) return { kind: 'captions', method: 'text-track', time, segments, language: track.language || null, trackId: track.id || null, trackKind: 'unknown', htmlKind: track.kind || null };
      }
      // Bilibili shows a style-preview line (字幕样式测试) in the same place; it is not a caption.
      const shown = [...new Set([...document.querySelectorAll(CAPTION_TEXT)].filter(node => node.getClientRects().length).map(node => clean(node.textContent)).filter(text => text && text !== '字幕样式测试'))];
      if (shown.length) return { kind: 'captions', method: 'visible-captions', time, segments: [{ startSeconds: time, endSeconds: null, text: shown.join(' ') }], language: document.documentElement.lang || null, trackId: null, trackKind: 'unknown', htmlKind: null };
      return { kind: 'video', time, captionsAvailable: Boolean([...(video.textTracks || [])].some(track => ['subtitles', 'captions'].includes(track.kind)) || document.querySelector('.ytp-subtitles-button, .bpx-player-ctrl-subtitle, .vjs-subs-caps-button')) };
    } catch { return null; }
  };
})();
