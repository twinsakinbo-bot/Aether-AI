export interface CustomAgent {
  id: string;
  name: string;
  emoji: string;
  description: string;
  systemPrompt: string;
  createdAt: string;
}

const KEY = 'aether_agents';

export const BUILTIN_AGENTS: CustomAgent[] = [
  {
    id: 'tutor',
    name: 'Tutor',
    emoji: '📚',
    description: 'Explains ideas step by step with examples.',
    systemPrompt:
      'You are a patient tutor. Break concepts into small steps, use analogies and examples, and check understanding before moving on.',
    createdAt: 'builtin',
  },
  {
    id: 'engineer',
    name: 'Engineer',
    emoji: '🛠️',
    description: 'Production code, types, tests, architecture.',
    systemPrompt:
      'You are a senior staff engineer. Provide production-ready, well-typed code with tests, error handling, and clear trade-offs.',
    createdAt: 'builtin',
  },
  {
    id: 'writer',
    name: 'Writer',
    emoji: '✍️',
    description: 'Clear, engaging prose and editing.',
    systemPrompt:
      'You are an expert editor and writer. Write clearly and vividly, cut filler, and match the requested tone.',
    createdAt: 'builtin',
  },
];

export function getCustomAgents(): CustomAgent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as CustomAgent[];
  } catch {
    // Ignore
  }
  return [];
}

export function saveCustomAgents(agents: CustomAgent[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(agents));
  } catch {
    // Ignore
  }
}

export function addCustomAgent(agent: Omit<CustomAgent, 'id' | 'createdAt'>): CustomAgent[] {
  const entry: CustomAgent = {
    ...agent,
    id: `agent-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };
  const next = [...getCustomAgents(), entry];
  saveCustomAgents(next);
  return next;
}

export function removeCustomAgent(id: string): CustomAgent[] {
  const next = getCustomAgents().filter((a) => a.id !== id);
  saveCustomAgents(next);
  return next;
}

export function allAgents(): CustomAgent[] {
  return [...BUILTIN_AGENTS, ...getCustomAgents()];
}