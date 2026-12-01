export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

function parseTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const hrs = parseFloat(parts[0]) || 0;
    const mins = parseFloat(parts[1]) || 0;
    const secs = parseFloat(parts[2]) || 0;
    return hrs * 3600 + mins * 60 + secs;
  }
  if (parts.length === 2) {
    const mins = parseFloat(parts[0]) || 0;
    const secs = parseFloat(parts[1]) || 0;
    return mins * 60 + secs;
  }
  return 0;
}

export function parseSubtitles(content: string, timeOffset = 0): SubtitleCue[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/^\uFEFF/, '');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    if (lines.length === 0) continue;

    // Skip WEBVTT / NOTE headers
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const timeLine = lines[timeLineIdx];
    const [startRaw, endRawWithSettings] = timeLine.split('-->');
    if (!startRaw || !endRawWithSettings) continue;

    const endRaw = endRawWithSettings.trim().split(/\s+/)[0];
    const start = parseTimestamp(startRaw) + timeOffset;
    const end = parseTimestamp(endRaw) + timeOffset;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const textLines = lines
      .slice(timeLineIdx + 1)
      .map((l) => l.replace(/<[^>]+>/g, '').replace(/\{\\[^}]+\}/g, '').trim())
      .filter(Boolean);

    if (textLines.length > 0) {
      cues.push({ start, end, text: textLines.join('\n') });
    }
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

export function findActiveCue(cues: SubtitleCue[], timeSec: number): SubtitleCue | null {
  if (cues.length === 0) return null;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (timeSec < cue.start) {
      hi = mid - 1;
    } else if (timeSec > cue.end) {
      lo = mid + 1;
    } else {
      return cue;
    }
  }
  return null;
}
