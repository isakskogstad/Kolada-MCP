import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { z } from 'zod';
import type { KoladaApi } from '../kolada/api.js';
import { toErrorPayload } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

/** Dependencies handed to every tool. Tests pass an API backed by a fake fetch. */
export interface ToolContext {
  api: KoladaApi;
}

/**
 * A tool is a name, a description for the model, a Zod input schema and a handler.
 * The handler returns any JSON-serializable value, or throws a KoladaError.
 */
export interface ToolDefinition<Shape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  /** Short human-readable name shown in client UIs. */
  title: string;
  /** What the tool does and when to use it. This is what the model reads. */
  description: string;
  inputSchema: Shape;
  handler: (args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>;
}

/** Identity function that infers handler argument types from the input schema. */
export function defineTool<Shape extends z.ZodRawShape>(
  definition: ToolDefinition<Shape>
): ToolDefinition {
  return definition as unknown as ToolDefinition;
}

export function toolResult(payload: unknown, isError = false): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Register a tool on the server. Adds logging and timing, serializes the result to JSON
 * and turns thrown errors into `isError` results so the model can read them and recover.
 */
export function registerTool(server: McpServer, tool: ToolDefinition): void {
  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      // Every tool only reads public data from an external API.
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      const startedAt = Date.now();
      try {
        const result = await tool.handler(args);
        logger.info('Tool call', { tool: tool.name, ms: Date.now() - startedAt });
        return toolResult(result);
      } catch (error) {
        const payload = toErrorPayload(error);
        logger.warn('Tool call failed', {
          tool: tool.name,
          ms: Date.now() - startedAt,
          error: payload.error,
          detail: payload.message,
        });
        return toolResult(payload, true);
      }
    }
  );
}
