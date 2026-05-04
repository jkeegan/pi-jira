import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { GetConfig } from "../lib/config.js";
import { extractProjectKey } from "../lib/config.js";
import { getPermissionForProject, requireWrite } from "../lib/permissions.js";
import { jiraFetch, throwIfError } from "../lib/http.js";
import { text } from "../lib/output.js";

export function registerTransitionTool(
  pi: ExtensionAPI,
  getConfig: GetConfig,
) {
  pi.registerTool({
    name: "jira_transition",
    label: "Jira Transition",
    description:
      "Transition a Jira issue to a new status by name. " +
      "Lists available transitions for an issue, then executes the one matching the given name. " +
      "Handles fuzzy matching so the user can use partial names like 'In Progress' or 'Done'. " +
      "Also supports listing available transitions when no target is specified.",
    promptSnippet: "Transition a Jira issue to a new status by name",
    promptGuidelines: [
      "Use jira_read first to see the current status of an issue.",
      "Transition names are case-insensitive fuzzy matches.",
      "If unsure, call without a target to list available transitions first.",
    ],
    parameters: Type.Object({
      issueKey: Type.String({ description: "Issue key (e.g., PROJ-123)" }),
      transitionName: Type.Optional(
        Type.String({
          description:
            "Name of the transition (e.g., 'In Progress', 'Done', 'Open'). " +
            "Case-insensitive fuzzy match. Omit to list available transitions.",
        }),
      ),
    }),

    async execute(_toolCallId, params, signal, ctx) {
      const cfg = getConfig(ctx);

      // Check write permission
      const projectKey = extractProjectKey(params.issueKey);
      const projectCfg = cfg.permissions;
      const perm = getPermissionForProject(projectKey, projectCfg ?? null);
      requireWrite(perm, projectKey, projectKey);

      // List available transitions
      const response = await jiraFetch(
        cfg,
        "GET",
        `issue/${params.issueKey}/transitions`,
        undefined,
        signal,
      );
      await throwIfError(response, `Could not get transitions for ${params.issueKey}`);
      const data: any = await response.json();
      const transitions = data.transitions || [];

      if (transitions.length === 0) {
        return text(`No transitions available for ${params.issueKey}.`);
      }

      // If no transitionName provided, list available transitions
      if (!params.transitionName) {
        const lines = [
          `Available transitions for ${params.issueKey}:`,
          "",
        ];
        for (const t of transitions) {
          lines.push(`  - ${t.name} (id: ${t.id})`);
        }
        lines.push("");
        lines.push("Call again with transitionName to execute a transition.");
        return text(lines.join("\n"));
      }

      // Fuzzy match the transition name (case-insensitive)
      const target = params.transitionName.toLowerCase().trim();
      const match = transitions.find(
        (t: any) => t.name.toLowerCase().includes(target) || target.includes(t.name.toLowerCase()),
      );

      if (!match) {
        const names = transitions.map((t: any) => t.name).join(", ");
        throw new Error(
          `No transition found matching "${params.transitionName}" for ${params.issueKey}. ` +
          `Available transitions: ${names}`,
        );
      }

      // Execute the transition
      const transitionResponse = await jiraFetch(
        cfg,
        "POST",
        `issue/${params.issueKey}/transitions`,
        { transition: { id: match.id } },
        signal,
      );
      await throwIfError(transitionResponse, `Transition failed for ${params.issueKey}`);

      return text(
        `Transitioned ${params.issueKey} to "${match.name}".\n` +
        `Transition ID: ${match.id}`,
      );
    },
  });
}
