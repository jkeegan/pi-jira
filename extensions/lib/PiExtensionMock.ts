/**
 * PiExtensionMock — A reusable mock framework for testing pi extensions.
 *
 * This module provides a way to test pi extensions without actually reloading pi.
 * It simulates the pi framework by providing stub implementations of:
 *   - ExtensionAPI.registerTool()
 *   - ExtensionAPI.on()
 *   - ExtensionContext (cwd, etc.)
 *   - AgentToolUpdateCallback
 *   - AbortSignal
 *
 * Usage:
 *   import { PiExtensionMock } from './PiExtensionMock';
 *
 *   const mock = new PiExtensionMock({ cwd: '/tmp/test' });
 *
 *   // Load the extension (it will register tools into the mock)
 *   const extension = require('./extensions/my-extension');
 *   extension.default(mock.getAPI());
 *
 *   // Invoke a tool by name with parameters
 *   const result = await mock.invoke('tool_name', { param1: 'value1' });
 *   console.log(result);
 *
 *   // Get all registered tools
 *   console.log(mock.getRegisteredTools());
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";

/** A registered tool with its execute function. */
interface RegisteredTool {
  name: string;
  label?: string;
  description?: string;
  parameters: unknown;
  execute: (
    toolCallId: string,
    params: Record<string, unknown>,
    signal: AbortSignal | undefined,
    onUpdate: ((update: Record<string, unknown>) => void) | undefined,
    ctx: ExtensionContext,
  ) => Promise<unknown>;
}

/** Result of invoking a registered tool. */
interface ToolResult {
  content: Array<{ type: string; text?: string; source?: Record<string, unknown> }>;
  details?: unknown;
}

/** Options for creating a PiExtensionMock. */
interface PiExtensionMockOptions {
  /** Current working directory to simulate. Defaults to '/tmp'. */
  cwd?: string;
  /** Whether to log tool invocations. Defaults to false. */
  verbose?: boolean;
}

/**
 * Mock of the pi ExtensionAPI that captures registered tools.
 */
export class PiExtensionMock {
  private tools: Map<string, RegisteredTool> = new Map();
  private events: Map<string, Array<() => void>> = new Map();
  private cwd: string;
  private verbose: boolean;

  constructor(options: PiExtensionMockOptions = {}) {
    this.cwd = options.cwd || "/tmp";
    this.verbose = options.verbose || false;
  }

  /** Get the mock ExtensionAPI to pass to an extension. */
  getAPI(): ExtensionAPI {
    return {
      registerTool: (tool: RegisteredTool) => {
        this.tools.set(tool.name, tool);
        if (this.verbose) {
          console.log(`[PiExtensionMock] Registered tool: ${tool.name}`);
        }
      },
      on: (event: string, callback: () => void) => {
        if (!this.events.has(event)) {
          this.events.set(event, []);
        }
        this.events.get(event)!.push(callback);
      },
      // Stub out any other methods the extension might call
      off: (_event: string, _callback: () => void) => {},
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any as ExtensionAPI;
  }

  /** Get all registered tool names. */
  getRegisteredTools(): string[] {
    return Array.from(this.tools.keys());
  }

  /** Get all registered tools with their metadata. */
  getRegisteredToolMetadata(): RegisteredTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Invoke a registered tool by name with the given parameters.
   * @param toolName The name of the tool to invoke.
   * @param params The parameters to pass to the tool.
   * @returns The result of the tool execution.
   * @throws Error if the tool is not found.
   */
  async invoke(toolName: string, params: Record<string, unknown> = {}): Promise<ToolResult> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      throw new Error(`Tool "${toolName}" not found. Available tools: ${Array.from(this.tools.keys()).join(", ")}`);
    }

    if (this.verbose) {
      console.log(`[PiExtensionMock] Invoking tool: ${toolName} with params:`, JSON.stringify(params, null, 2));
    }

    const ctx: ExtensionContext = {
      cwd: this.cwd,
    };

    const result = await tool.execute(
      `test-${toolName}-${Date.now()}`,
      params,
      undefined,
      () => {},
      ctx,
    );

    if (this.verbose) {
      console.log(`[PiExtensionMock] Tool "${toolName}" returned:`, JSON.stringify(result, null, 2));
    }

    return result as ToolResult;
  }

  /**
   * Run all registered event callbacks for a given event name.
   */
  emit(event: string): void {
    const callbacks = this.events.get(event);
    if (callbacks) {
      callbacks.forEach((cb) => cb());
    }
  }
}

/**
 * Assert helper — compare expected and actual values with a helpful error message.
 */
export function assertEqual(actual: unknown, expected: unknown, message?: string): void {
  const actualStr = JSON.stringify(actual, null, 2);
  const expectedStr = JSON.stringify(expected, null, 2);
  if (actualStr !== expectedStr) {
    throw new Error(
      message ? `${message}\n` : "Assertion failed:\n" +
      `  Expected: ${expectedStr}\n` +
      `  Actual:   ${actualStr}`,
    );
  }
}

/**
 * Assert helper — check that a condition is true.
 */
export function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}
