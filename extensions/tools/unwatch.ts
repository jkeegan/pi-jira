import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { GetConfig } from "../lib/config.js";
import { extractProjectKey } from "../lib/config.js";
import { getPermissionForProject, requireWrite } from "../lib/permissions.js";
import { throwIfError } from "../lib/http.js";
import { text } from "../lib/output.js";

export function registerUnwatchTool(
  pi: ExtensionAPI,
  getConfig: GetConfig,
) {
  pi.registerTool({
    name: "jira_unwatch",
    label: "Jira Unwatch",
    description:
      "Remove a user as a watcher from a Jira issue.",
    promptSnippet: "Remove a user as a watcher from a Jira issue",
    promptGuidelines: [
      "Use jira_users to look up the user's accountId.",
    ],
    parameters: Type.Object({
      issueKey: Type.String({ description: "Issue key (e.g., PROJ-123)" }),
      accountId: Type.String({
        description: "The Atlassian account ID of the user to unwatch (use jira_users to look up).",
      }),
      raw: Type.Optional(
        Type.Boolean({
          description:
            "Return the raw API response instead of a formatted message (default false). " +
            "Warning: raw output can be large.",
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

      const url = `${cfg.url}/rest/api/3/issue/${params.issueKey}/watchers?accountId=${encodeURIComponent(params.accountId)}`;
      const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString("base64");

      const response = await fetch(url, {
        method: "DELETE",
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
        signal,
      });

      await throwIfError(response, `Could not remove watcher from ${params.issueKey}`);

      if (params.raw) {
        const bodyText = await response.text();
        return text(bodyText || `HTTP ${response.status} ${response.statusText}`);
      }

      return text(
        `Removed watcher ${params.accountId} from ${params.issueKey}\n` +
        `URL: ${cfg.url}/browse/${params.issueKey}`,
      );
    },
  });
}
