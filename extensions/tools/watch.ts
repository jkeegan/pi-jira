import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { GetConfig } from "../lib/config.js";
import { extractProjectKey } from "../lib/config.js";
import { getPermissionForProject, requireWrite } from "../lib/permissions.js";
import { throwIfError } from "../lib/http.js";
import { text } from "../lib/output.js";

export function registerWatchTool(
  pi: ExtensionAPI,
  getConfig: GetConfig,
) {
  pi.registerTool({
    name: "jira_watch",
    label: "Jira Watch",
    description:
      "Add a user as a watcher on a Jira issue. Watchers receive notifications about changes to the issue.",
    promptSnippet: "Add a user as a watcher on a Jira issue",
    promptGuidelines: [
      "Use jira_users to look up the user's accountId before watching.",
      "To remove a watcher, use jira_unwatch.",
    ],
    parameters: Type.Object({
      issueKey: Type.String({ description: "Issue key (e.g., PROJ-123)" }),
      accountId: Type.String({
        description: "The Atlassian account ID of the user to watch (use jira_users to look up).",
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

      const url = `${cfg.url}/rest/api/3/issue/${params.issueKey}/watchers`;
      const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString("base64");

      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ accountId: params.accountId }),
        signal,
      });

      await throwIfError(response, `Could not add watcher to ${params.issueKey}`);

      if (params.raw) {
        const bodyText = await response.text();
        return text(bodyText || `HTTP ${response.status} ${response.statusText}`);
      }

      return text(
        `Added watcher ${params.accountId} to ${params.issueKey}\n` +
        `URL: ${cfg.url}/browse/${params.issueKey}`,
      );
    },
  });
}
