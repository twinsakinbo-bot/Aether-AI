export interface MemoryEntry {
  id: string;
  text: string;
  createdAt: string;
}

const KEY = 'aether_memory';

export function getMemories(): MemoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as MemoryEntry[];
  } catch {
    // Ignore
  }
  return [];
}

export function saveMemories(entries: MemoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    // Ignore
  }
}

export function addMemory(text: string): MemoryEntry[] {
  const trimmed = text.trim();
  if (!trimmed) return getMemories();
  const entries = [
    ...getMemories(),
    { id: `mem-${Date.now()}`, text: trimmed, createdAt: new Date().toISOString() },
  ];
  saveMemories(entries);
  return entries;
}

export function removeMemory(id: string): MemoryEntry[] {
  const entries = getMemories().filter((m) => m.id !== id);
  saveMemories(entries);
  return entries;
}

export function clearMemories(): void {
  saveMemories([]);
}

export function formatMemoriesForPrompt(entries: MemoryEntry[]): string {
  if (!entries.length) return '';
  return `\n\n[LONG-TERM MEMORY]\nThe user has asked you to remember:\n${entries
    .map((m) => `- ${m.text}`)
    .join('\n')}`;
}