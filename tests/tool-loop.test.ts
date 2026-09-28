import { describe, it, expect, vi } from 'vitest';
import { runToolLoop, ToolLoopEvent } from '../src/lib/ai/tool-loop';
import { AIStreamChunk, Message } from '../src/lib/ai/types';
import { ToolResult } from '../src/lib/ai/tools';

type Stream = (messages: Message[]) => AsyncIterable<AIStreamChunk>;

function collect(iter: AsyncIterable<ToolLoopEvent>): Promise<ToolLoopEvent[]> {
  return (async () => {
    const out: ToolLoopEvent[] = [];
    for await (const ev of iter) out.push(ev);
    return out;
  })();
}

const text = (content: string): AIStreamChunk => ({ type: 'text', content, provider: 'mock', model: 'mock-model' });
const toolDelta = (index: number, name: string, args: string): AIStreamChunk => ({
  type: 'tool_call',
  provider: 'mock',
  model: 'mock-model',
  toolCalls: [{ index, id: `x${index}`, type: 'function', function: { name, arguments: args } }],
});

function toolResult(name: string, value: string, ok = true): ToolResult {
  return { tool: name, ok, result: value };
}

describe('runToolLoop', () => {
  it('yields text and does not execute tools when the model only talks', async () => {
    const stream: Stream = async function* () {
      yield text('Hello there');
    };
    const execute = vi.fn();

    const events = await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'hi' }], stream, execute })
    );

    expect(execute).not.toHaveBeenCalled();
    expect(events.filter((e) => e.type === 'text').map((e) => (e as any).content)).toEqual(['Hello there']);
    expect(events.at(-1)?.type).toBe('done');
  });

  it('executes a tool, feeds the result back, and returns the final answer', async () => {
    const stream: Stream = async function* (messages) {
      const alreadyRan = messages.some((m) => m.role === 'tool');
      if (!alreadyRan) {
        yield toolDelta(0, 'calculator', '{"expression":"2+2"}');
      } else {
        yield text('The answer is 4.');
      }
    };
    const execute = vi.fn().mockResolvedValue(toolResult('calculator', '4'));

    const events = await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: '2+2?' }], stream, execute })
    );

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith({ name: 'calculator', arguments: { expression: '2+2' } });
    expect(events.some((e) => e.type === 'text' && e.content === 'The answer is 4.')).toBe(true);
  });

  it('pairs every assistant tool_call id with exactly one matching tool_call_id', async () => {
    let captured: Message[] = [];
    const stream: Stream = async function* (messages) {
      captured = messages;
      const alreadyRan = messages.some((m) => m.role === 'tool');
      if (!alreadyRan) {
        yield toolDelta(0, 'get_current_time', '{"timezone":"UTC"}');
        yield toolDelta(1, 'calculator', '{"expression":"1+1"}');
      } else {
        yield text('done');
      }
    };
    const execute = vi.fn(async ({ name }: { name: string }) => toolResult(name, 'ok'));

    await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'go' }], stream, execute })
    );

    const assistantTurn = captured.find((m) => m.role === 'assistant' && m.tool_calls?.length);
    expect(assistantTurn).toBeDefined();

    const ids = assistantTurn!.tool_calls!.map((tc) => tc.id);
    expect(new Set(ids).size).toBe(ids.length);

    const toolIds = captured.filter((m) => m.role === 'tool').map((m) => m.tool_call_id);
    expect(toolIds).toHaveLength(ids.length);
    expect([...toolIds].sort()).toEqual([...ids].sort());
  });

  it('reuses a single id even when the clock advances between rounds', async () => {
    // Regression: the old code called Date.now() separately for the assistant
    // tool_calls[] and the tool messages, so ids could desync on a tick boundary.
    let n = 0;
    const stream: Stream = async function* (messages) {
      if (!messages.some((m) => m.role === 'tool')) {
        yield toolDelta(0, 'calculator', '{"expression":"3+3"}');
      } else {
        yield text('6');
      }
    };
    const execute = vi.fn().mockResolvedValue(toolResult('calculator', '6'));

    const seen: string[][] = [];
    const idsByRound: string[] = [];
    for await (const ev of runToolLoop({
      initialMessages: [{ role: 'user', content: 'x' }],
      stream,
      execute,
      makeToolCallId: (round, index) => {
        const id = `call_${round}_${index}_tick${n++}`;
        idsByRound.push(id);
        return id;
      },
    })) {
      if (ev.type === 'tool_call') seen.push(['call', ev.id]);
    }

    expect(idsByRound).toHaveLength(1);
    expect(seen).toEqual([['call', idsByRound[0]]]);
  });

  it('emits text from a round that also produced tool calls (no transcript loss)', async () => {
    // Regression: the old route reset accumulatedContent each round, so text
    // streamed to the user in a tool round was never persisted.
    const stream: Stream = async function* (messages) {
      if (!messages.some((m) => m.role === 'tool')) {
        yield text('Let me look that up. ');
        yield toolDelta(0, 'web_search', '{"query":"news"}');
      } else {
        yield text('Here is what I found.');
      }
    };
    const execute = vi.fn().mockResolvedValue(toolResult('web_search', 'results'));

    const events = await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'news?' }], stream, execute })
    );

    const texts = events.filter((e) => e.type === 'text').map((e) => (e as any).content);
    expect(texts).toContain('Let me look that up. ');
    expect(texts).toContain('Here is what I found.');
  });

  it('runs parallel tool calls in one round', async () => {
    const stream: Stream = async function* (messages) {
      if (!messages.some((m) => m.role === 'tool')) {
        yield toolDelta(0, 'calculator', '{"expression":"1+1"}');
        yield toolDelta(1, 'calculator', '{"expression":"2+2"}');
      } else {
        yield text('both done');
      }
    };
    const execute = vi
      .fn()
      .mockResolvedValueOnce(toolResult('calculator', '2'))
      .mockResolvedValueOnce(toolResult('calculator', '4'));

    await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'go' }], stream, execute })
    );

    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[0][0].arguments).toEqual({ expression: '1+1' });
    expect(execute.mock.calls[1][0].arguments).toEqual({ expression: '2+2' });
  });

  it('reports invalid JSON arguments without executing the tool', async () => {
    const stream: Stream = async function* (messages) {
      if (!messages.some((m) => m.role === 'tool')) {
        yield toolDelta(0, 'calculator', '{not json');
      } else {
        yield text('sorry');
      }
    };
    const execute = vi.fn();

    const events = await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'go' }], stream, execute })
    );

    expect(execute).not.toHaveBeenCalled();
    const failure = events.find((e) => e.type === 'tool_result' && e.ok === false);
    expect(failure).toBeDefined();
  });

  it('surfaces a thrown tool error as a failed result instead of crashing', async () => {
    const stream: Stream = async function* (messages) {
      if (!messages.some((m) => m.role === 'tool')) {
        yield toolDelta(0, 'fetch_url', '{"url":"https://example.com"}');
      } else {
        yield text('could not reach it');
      }
    };
    const execute = vi.fn().mockRejectedValue(new Error('network down'));

    const events = await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'go' }], stream, execute })
    );

    const failure = events.find((e) => e.type === 'tool_result' && e.ok === false);
    expect(failure).toBeDefined();
    expect((failure as any).result).toContain('network down');
  });

  it('stops at the tool round limit and reports it', async () => {
    const stream: Stream = async function* () {
      // Always asks for another tool call, so the loop can only end via the cap.
      yield toolDelta(0, 'calculator', '{"expression":"1+1"}');
    };
    const execute = vi.fn().mockResolvedValue(toolResult('calculator', '2'));

    const events = await collect(
      runToolLoop({ initialMessages: [{ role: 'user', content: 'go' }], stream, execute, maxToolRounds: 2 })
    );

    expect(execute).toHaveBeenCalledTimes(2);
    const err = events.find((e) => e.type === 'error');
    expect(err).toBeDefined();
    expect((err as any).error).toMatch(/limit/i);
  });
});
