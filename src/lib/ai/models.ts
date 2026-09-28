import { PERSONAS, Persona } from '@/components/chat/PersonaSelector';

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
  description: string;
  persona: Persona;
}

export function getModelOptions(): ModelOption[] {
  return PERSONAS.map((persona) => ({
    id: persona.id,
    label: persona.name,
    provider: persona.badge,
    description: persona.description,
    persona,
  }));
}

export function getPreferredModelId(): string {
  if (typeof window === 'undefined') return PERSONAS[0].id;
  return localStorage.getItem('aether_model') || PERSONAS[0].id;
}

export function setPreferredModelId(id: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('aether_model', id);
}