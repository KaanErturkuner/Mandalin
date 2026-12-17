import { normalizeFormat } from './formats';
import { htmlDocument, htmlToText, tableToHtml, textToHtml, escapeHtml } from './html';
import { markdownToHtmlBody, markdownToText, textToMarkdown } from './markdown';
import { convertDelimited, parseDelimited } from './delimited';
import { convertSubtitle } from './subtitles';

export type TextResult = { kind: 'text'; text: string } | { kind: 'pdfHtml'; html: string };

/**
 * Converts text-based formats. For `pdf` targets it returns the HTML that
 * should be printed with expo-print; every other route returns final text.
 */
export function convertTextFormat(fromIn: string, toIn: string, input: string, title: string): TextResult {
  const from = normalizeFormat(fromIn);
  const to = normalizeFormat(toIn);
  const t = escapeHtml(title);
  switch (from) {
    case 'md':
      if (to === 'html') return { kind: 'text', text: htmlDocument(title, markdownToHtmlBody(input)) };
      if (to === 'pdf') return { kind: 'pdfHtml', html: htmlDocument(title, markdownToHtmlBody(input)) };
      if (to === 'txt') return { kind: 'text', text: markdownToText(input) };
      break;
    case 'txt':
      if (to === 'html') return { kind: 'text', text: textToHtml(input, title) };
      if (to === 'pdf') return { kind: 'pdfHtml', html: textToHtml(input, title) };
      if (to === 'md') return { kind: 'text', text: textToMarkdown(input) };
      break;
    case 'html':
      if (to === 'pdf') return { kind: 'pdfHtml', html: sanitizeHtmlForPrint(input) };
      if (to === 'txt') return { kind: 'text', text: htmlToText(input) + '\n' };
      break;
    case 'csv':
    case 'tsv':
      if (to === 'csv' || to === 'tsv') return { kind: 'text', text: convertDelimited(input, to) };
      if (to === 'pdf') return { kind: 'pdfHtml', html: tableToHtml(parseDelimited(input), title) };
      break;
    case 'srt':
    case 'vtt':
      if (to === 'srt' || to === 'vtt' || to === 'txt') return { kind: 'text', text: convertSubtitle(input, to) };
      break;
  }
  throw new Error(`Unsupported text route ${from} → ${to} (${t})`);
}

/**
 * Like Nashi's Mac HTML→PDF path, remote resources are not loaded; unlike it,
 * scripts are removed because expo-print has no sandbox controls.
 */
export function sanitizeHtmlForPrint(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed)\b[\s\S]*?(<\/\1>|\/>)/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(src|href)\s*=\s*("|')\s*(https?:)?\/\/[^"']*\2/gi, '$1=$2$2')
    .replace(/(src|href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1=$2$2');
}
