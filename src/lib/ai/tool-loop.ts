import { AIStreamChunk, GenerationOptions, Message } from './types';
import { ToolResult } from './tools';

export const DEFAULT_MAX_TOOL_ROUNDS = 3;

export type ToolLoopEvent =
  | { type: 'text'; content: string; provider?: string; model?: string }
  | { type: 'tool_call'; id: string; name: string; arguments: string; provider?: string; model?: string }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; result: string; provider?: string; model?: string }
  | { type: 'error'; error?: string; provider?: string; model?: string }
  | { type: 'done'; provider?: string; model?: string };

export interface RunToolLoopParams {
  initialMessages: Message[];
  options?: GenerationOptions;
  maxToolRounds?: number;
  stream: (messages: Message[], options?: GenerationOptions) => AsyncIterable<AIStreamChunk>;
  execute: (call: { name: string; arguments: Record<string, unknown> }) => Promise<ToolResult>;
  makeToolCallId?: (round: number, index: number) => string;
}

function defaultToolCallId(round: number, index: number): string {
  return `call_${round}_${index}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Runs the agentic tool loop.
 *
 * Guarantees the OpenAI tool-call contract:
 *  1. Every `tool_calls[].id` on the assistant message has exactly one matching
 *     `tool_call_id` on the tool message. The id is generated once per call and
 *     reused on both sides, so a clock tick between the two reads can never
 *     desynchronise them.
 *  2. Text emitted in a round that also produced tool calls is still yielded to
 *     the caller, so nothing streams to the user that is then dropped from the
 *     transcript.
 */
export async function* runToolLoop(params: RunToolLoopParams): AsyncIterable<ToolLoopEvent> {
  const maxToolRounds = params.maxToolRounds ?? DEFAULT_MAX_TOOL_ROUNDS;
  const makeToolCallId = params.makeToolCallId ?? defaultToolCallId;

  let messages: Message[] = [...params.initialMessages];
  let round = 0;
  let provider: string | undefined;
  let model: string | undefined;
  let terminal: ToolLoopEvent | undefined;

  for (;;) {
    const partials = new Map<number, { name: string; arguments: string }>();
    const order: number[] = [];

    for await (const chunk of params.stream(messages, params.options)) {
      if (chunk.provider) provider = chunk.provider;
      if (chunk.model) model = chunk.model;

      if (chunk.type === 'text' && chunk.content) {
        yield { type: 'text', content: chunk.content, provider, model };
      } else if (chunk.type === 'tool_call' && chunk.toolCalls?.length) {
        for (const tc of chunk.toolCalls) {
          let entry = partials.get(tc.index);
          if (!entry) {
            entry = { name: '', arguments: '' };
            partials.set(tc.index, entry);
            order.push(tc.index);
          }
          if (tc.function?.name) entry.name = tc.function.name;
          if (tc.function?.arguments) entry.arguments += tc.function.arguments;
        }
      } else if (chunk.type === 'error') {
        yield { type: 'error', error: chunk.error, provider, model };
      }
    }

    const usable = order
      .map((index) => partials.get(index)!)
      .filter((call) => call.name.length > 0 && call.arguments.trim().length > 0);

    if (usable.length === 0) break;

    if (round >= maxToolRounds) {
      terminal = {
        type: 'error',
        error: 'Tool limit reached. Please try again with a simpler request.',
        provider,
        model,
      };
      break;
    }

    round += 1;

    const planned = usable.map((call, position) => {
      let parsed: Record<string, unknown> = {};
      let parseError = false;
      try {
        const value = JSON.parse(call.arguments);
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          parsed = value as Record<string, unknown>;
        } else {
          parseError = true;
        }
      } catch {
        parseError = true;
      }
      return {
        // Computed ONCE, reused by both the assistant message and the tool result.
        id: makeToolCallId(round, position),
        name: call.name,
        rawArguments: call.arguments,
        parsed,
        parseError,
      };
    });

    const results: ToolResult[] = await Promise.all(
      planned.map(async (item) => {
        if (item.parseError) {
          return { tool: item.name, ok: false, result: `Invalid JSON arguments for ${item.name}` };
        }
        try {
          return await params.execute({ name: item.name, arguments: item.parsed });
        } catch (err) {
          return { tool: item.name, ok: false, result: (err as Error).message || `Tool ${item.name} failed` };
        }
      })
    );

    for (let position = 0; position < planned.length; position++) {
      const item = planned[position];
      const result = results[position];
      yield { type: 'tool_call', id: item.id, name: item.name, arguments: JSON.stringify(item.parsed), provider, model };
      yield { type: 'tool_result', id: item.id, name: result.tool, ok: result.ok, result: result.result, provider, model };
    }

    const assistantMessage: Message = {
      role: 'assistant',
      content: '',
      tool_calls: planned.map((item) => ({
        id: item.id,
        type: 'function' as const,
        function: { name: item.name, arguments: JSON.stringify(item.parsed) },
      })),
    };

    const toolMessages: Message[] = planned.map((item, position) => ({
      role: 'tool',
      content: results[position].result,
      tool_call_id: item.id,
    }));

    messages = [...messages, assistantMessage, ...toolMessages];
  }

  if (terminal) yield terminal;
  yield { type: 'done', provider, model };
}
