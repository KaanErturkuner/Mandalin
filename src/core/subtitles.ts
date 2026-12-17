/** SRT ⇄ WebVTT ⇄ plain text, matching Nashi's SubtitleCodec routes. */

export interface Cue {
  start: number; // milliseconds
  end: number;
  text: string;
  id?: string;
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

export function parseTimestamp(s: string): number {
  const m = TIME.exec(s.trim());
  if (!m) throw new Error(`Invalid timestamp: ${s}`);
  const h = m[1] ? parseInt(m[1], 10) : 0;
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const ms = parseInt(m[4].padEnd(3, '0'), 10);
  return ((h * 60 + min) * 60 + sec) * 1000 + ms;
}

export function formatTimestamp(ms: number, sep: ',' | '.'): string {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3600000);
  const m = Math.floor((total % 3600000) / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const r = total % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(r, 3)}`;
}

function normalize(text: string): string {
  return text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
}

/** Parses SRT or VTT (auto-detected per block). */
export function parseCues(input: string): Cue[] {
  const blocks = normalize(input).split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
    if (lines.length === 0) continue;
    const first = lines[0].trim();
    if (first.startsWith('WEBVTT') || first.startsWith('NOTE') || first === 'STYLE' || first === 'REGION') continue;
    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex < 0) continue;
    const [a, bRaw] = lines[timingIndex].split('-->');
    const b = bRaw.trim().split(/\s+/)[0];
    const id = timingIndex > 0 ? lines.slice(0, timingIndex).join(' ').trim() : undefined;
    try {
      cues.push({
        start: parseTimestamp(a),
        end: parseTimestamp(b),
        text: lines.slice(timingIndex + 1).join('\n'),
        id: id || undefined,
      });
    } catch {
      // Skip malformed blocks instead of failing the whole file.
    }
  }
  return cues;
}

export function toSrt(cues: Cue[]): string {
  return (
    cues
      .map((c, i) => `${i + 1}\n${formatTimestamp(c.start, ',')} --> ${formatTimestamp(c.end, ',')}\n${stripVttTags(c.text)}`)
      .join('\n\n') + '\n'
  );
}

export function toVtt(cues: Cue[]): string {
  const body = cues
    .map((c) => `${formatTimestamp(c.start, '.')} --> ${formatTimestamp(c.end, '.')}\n${c.text}`)
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

function stripVttTags(text: string): string {
  // SRT supports <i>, <b>, <u>, <font>; drop VTT-only voice/class/timestamp tags.
  return text.replace(/<(?!\/?(?:i|b|u|font)\b)[^>]*>/gi, '');
}

export function toPlainText(cues: Cue[]): string {
  return cues.map((c) => c.text.replace(/<[^>]*>/g, '')).join('\n') + '\n';
}

export function convertSubtitle(input: string, to: 'srt' | 'vtt' | 'txt'): string {
  const cues = parseCues(input);
  if (to === 'srt') return toSrt(cues);
  if (to === 'vtt') return toVtt(cues);
  return toPlainText(cues);
}
