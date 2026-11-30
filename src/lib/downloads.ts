import type { PromptExportPayload, PromptRecord } from './db';
import { detectSyntaxMode } from './promptEngine';
import { detectVariables } from './template';

export function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return slug || 'prompt-template';
}

export function triggerBlobDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildMarkdownContent(prompt: PromptRecord, includeMetadata = true): string {
  if (!includeMetadata) {
    return `${prompt.body}\n`;
  }
  const syntax = detectSyntaxMode(prompt.body) ?? 'jinja2';
  const vars = detectVariables(prompt.body, syntax);
  const lines = [
    '---',
    `title: "${prompt.title.replace(/"/g, '\\"')}"`,
    `syntax: ${syntax}`,
    `tags: [${prompt.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`,
    `variables: [${vars.map((v) => `"${v}"`).join(', ')}]`,
    `updatedAt: "${prompt.updatedAt}"`,
    '---',
    '',
    prompt.body,
    '',
  ];
  return lines.join('\n');
}

export function downloadPromptMarkdown(prompt: PromptRecord, includeMetadata = true): void {
  const filename = `${slugifyFilename(prompt.title)}.md`;
  const content = buildMarkdownContent(prompt, includeMetadata);
  triggerBlobDownload(filename, content, 'text/markdown;charset=utf-8');
}

export function formatExportDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function downloadPromptsJsonExport(payload: PromptExportPayload): void {
  const filename = `promptfill-export-${formatExportDate()}.json`;
  const content = JSON.stringify(payload, null, 2);
  triggerBlobDownload(filename, content, 'application/json;charset=utf-8');
}
