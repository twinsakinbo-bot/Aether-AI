export function cleanTextForSpeech(markdownText: string): string {
  if (!markdownText) return '';

  let clean = markdownText;

  // Replace fenced code blocks with a natural brief pause indicator
  clean = clean.replace(/```[\s\S]*?```/g, ' [Code snippet omitted] ');

  // Replace inline code with plain text
  clean = clean.replace(/`([^`]+)`/g, '$1');

  // Replace markdown links [text](url) with just text
  clean = clean.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Remove URLs
  clean = clean.replace(/https?:\/\/\S+/g, '');

  // Remove headers (#, ##, ###)
  clean = clean.replace(/^#{1,6}\s+/gm, '');

  // Remove bold / italic symbols
  clean = clean.replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1');

  // Remove blockquotes & bullet symbols
  clean = clean.replace(/^[>*\-+]\s+/gm, '');

  // Remove LaTeX math equations
  clean = clean.replace(/\$\$[\s\S]*?\$\$/g, '');
  clean = clean.replace(/\$[^$]*\$/g, '');

  // Clean excessive whitespace and newlines
  clean = clean.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();

  return clean;
}
