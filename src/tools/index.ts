import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { analysisTools } from './analysis.js';
import { dataTools } from './data.js';
import { registerTool, type ToolContext, type ToolDefinition } from './define.js';
import { kpiTools } from './kpi.js';
import { municipalityTools } from './municipality.js';
import { ouTools } from './ou.js';

/** Every tool the server exposes. To add a tool, define it in one of the modules below. */
export function allTools(context: ToolContext): ToolDefinition[] {
  return [
    ...kpiTools(context),
    ...municipalityTools(context),
    ...ouTools(context),
    ...dataTools(context),
    ...analysisTools(context),
  ];
}

export function registerTools(server: McpServer, context: ToolContext): void {
  for (const tool of allTools(context)) registerTool(server, tool);
}
