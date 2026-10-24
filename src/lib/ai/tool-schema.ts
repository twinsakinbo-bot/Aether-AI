import { ToolDefinition } from './types';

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
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;

    // 1. Standard OpenAI shape: { type: "function", function: { name, description, parameters } }
    if (item.function && typeof item.function === 'object') {
      const fn = item.function as Record<string, unknown>;
      if (typeof fn.name === 'string' && fn.name.trim()) {
        out.push({
          type: 'function',
          function: {
            name: fn.name.trim(),
            ...(typeof fn.description === 'string' ? { description: fn.description } : {}),
            ...(fn.parameters && typeof fn.parameters === 'object'
              ? { parameters: fn.parameters as Record<string, unknown> }
              : { parameters: { type: 'object', properties: {} } }),
            ...(typeof fn.strict === 'boolean' ? { strict: fn.strict } : {}),
          },
        });
      }
      continue;
    }

    // 2. Flat ToolDefinition or Anthropic shape: { name, description, parameters | input_schema }
    const def = item as unknown as ToolDefinition & { input_schema?: Record<string, unknown> };
    if (typeof def.name === 'string' && def.name.trim()) {
      const params =
        (def.parameters && typeof def.parameters === 'object' ? def.parameters : undefined) ||
        (def.input_schema && typeof def.input_schema === 'object' ? def.input_schema : undefined) ||
        { type: 'object', properties: {} };

      out.push({
        type: 'function',
        function: {
          name: def.name.trim(),
          ...(typeof def.description === 'string' ? { description: def.description } : {}),
          parameters: params as Record<string, unknown>,
        },
      });
    }
  }

  return out.length > 0 ? out : undefined;
}

