import { ToolDefinition } from './types';

/**
 * Tool schema conversion.
 *
 * The gateway forwards a caller's tool definitions to whichever provider it
 * routes to, in the shape that provider expects. That conversion is all that
 * is needed here.
 *
 * It lives in its own module because the tool implementations it used to sit
 * next to were part of the chat application: a code sandbox and a URL fetcher.
 * Those are not part of a gateway. A gateway forwards a request, and the
 * caller owns the tools.
 */
export function toOpenAITools(definitions: ToolDefinition[]) {
  return definitions.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}
