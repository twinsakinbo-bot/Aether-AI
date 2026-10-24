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
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface ToolCall {
  tool: string;
  arguments: Record<string, unknown>;
}

export interface ToolCallDelta {
  index: number;
  id?: string;
  type: 'function';
  function: {
    name?: string;
    arguments?: string;
  };
}

export interface GenerationOptions {
  temperature?: number;
  topP?: number;
  stop?: string | string[];
  responseFormat?: unknown;
  reasoningEffort?: string;
  parallelToolCalls?: boolean;
  maxTokens?: number;
  systemPrompt?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  userId?: string;
  images?: string[];
  tools?: ToolDefinition[];
  toolChoice?: unknown;
  model?: string;
  /** When false, only providers serving the exact requested model are tried (no tier fallback to a different model). */
  allowSubstitute?: boolean;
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
  toolCalls?: Array<{ name: string; arguments: string }>;
}

export type AIStreamChunk = {
  type: 'text' | 'tool_call' | 'error' | 'done' | 'usage';
  content?: string;
  reasoning?: string;
  provider?: string;
  model?: string;
  finishReason?: string;
  error?: string;
  /** Internal diagnostic detail for operator logs, never sent to public callers. */
  upstreamError?: string;
  statusCode?: number;
  toolCalls?: ToolCallDelta[];
  latencyMs?: number;
  /** True when this chunk was served by a different model than was asked for. */
  substituted?: boolean;
  /** Token counts, reported by the provider at the end of a stream. */
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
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
