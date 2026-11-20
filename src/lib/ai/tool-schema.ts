import { ToolDefinition } from './types';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Tool schema conversion.
 *
 * The gateway forwards a caller's tool definitions to whichever provider it
 * routes to, in the shape that provider expects. Callers may send either:
 *   1. Standard OpenAI tool objects: `{ type: "function", function: { name, description, parameters } }`
 *   2. Anthropic-shaped tool objects: `{ name, description, input_schema }`
 *   3. Internal flat ToolDefinition objects: `{ name, description, parameters }`
 */
export function toOpenAITools(definitions: unknown[]): Array<{
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
    strict?: boolean;
  };
}> | undefined {
  if (!Array.isArray(definitions) || definitions.length === 0) return undefined;

  const out: Array<{
    type: 'function';
    function: {
      name: string;
      description?: string;
      parameters?: Record<string, unknown>;
      strict?: boolean;
    };
  }> = [];

  for (const raw of definitions) {
    if (!isPlainObject(raw)) continue;
    const item = raw;

    // 1. Standard OpenAI shape: { type: "function", function: { name, description, parameters } }
    if (isPlainObject(item.function)) {
      const fn = item.function;
      if (typeof fn.name === 'string' && fn.name.trim()) {
        out.push({
          type: 'function',
          function: {
            name: fn.name.trim(),
            ...(typeof fn.description === 'string' ? { description: fn.description } : {}),
            ...(isPlainObject(fn.parameters)
              ? { parameters: fn.parameters }
              : { parameters: { type: 'object', properties: {} } }),
            ...(typeof fn.strict === 'boolean' ? { strict: fn.strict } : {}),
          },
        });
      }
      continue;
    }

    // 2. Flat ToolDefinition or Anthropic shape: { name, description, parameters | input_schema }
    const def = item as unknown as ToolDefinition & { input_schema?: unknown };
    if (typeof def.name === 'string' && def.name.trim()) {
      const params =
        (isPlainObject(def.parameters) ? def.parameters : undefined) ||
        (isPlainObject(def.input_schema) ? def.input_schema : undefined) ||
        { type: 'object', properties: {} };

      out.push({
        type: 'function',
        function: {
          name: def.name.trim(),
          ...(typeof def.description === 'string' ? { description: def.description } : {}),
          parameters: params,
        },
      });
    }
  }

  return out.length > 0 ? out : undefined;
}

/**
 * Translates Anthropic or OpenAI `tool_choice` into the OpenAI wire shape
 * expected by upstream OpenAI-compatible providers.
 */
export function toOpenAIToolChoice(raw: unknown): unknown {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'string') {
    if (raw === 'auto' || raw === 'none' || raw === 'required') return raw;
    return undefined;
  }
  if (!isPlainObject(raw)) return undefined;

  const type = raw.type;
  if (type === 'auto') return 'auto';
  if (type === 'any') return 'required';
  if (type === 'none') return 'none';
  if (type === 'tool' && typeof raw.name === 'string' && raw.name.trim()) {
    return {
      type: 'function',
      function: { name: raw.name.trim() },
    };
  }
  if (
    type === 'function' &&
    isPlainObject(raw.function) &&
    typeof raw.function.name === 'string' &&
    raw.function.name.trim()
  ) {
    return {
      type: 'function',
      function: { name: raw.function.name.trim() },
    };
  }
  return undefined;
}

