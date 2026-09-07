export type Role = 'system' | 'user' | 'assistant' | 'tool';

export interface Attachment {
  id: string;
  type: 'image' | 'document' | 'audio' | 'video' | 'file';
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
}

export interface Message {
  id?: string;
  conversationId?: string;
  role: Role;
  content: string;
  attachments?: Attachment[];
  metadata?: Record<string, unknown>;
  createdAt?: Date | string;
}

export interface GenerationOptions {
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  userId?: string;
}

export interface AIResponse {
  content: string;
  provider: string;
  model: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  finishReason?: string;
  latencyMs?: number;
}

export type AIStreamChunk = {
  type: 'text' | 'tool_call' | 'error' | 'done';
  content?: string;
  provider?: string;
  model?: string;
  finishReason?: string;
  error?: string;
};

export interface AIProvider {
  name: string;
  model: string;
  isAvailable(): boolean;
  generateResponse(
    messages: Message[],
    options?: GenerationOptions
  ): Promise<AIResponse>;
  streamResponse(
    messages: Message[],
    options?: GenerationOptions
  ): AsyncIterable<AIStreamChunk>;
}
