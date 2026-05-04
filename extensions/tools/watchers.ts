import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { GetConfig } from "../lib/config.js";
import { extractProjectKey } from "../lib/config.js";
import { getPermissionForProject, requireRead } from "../lib/permissions.js";
import { throwIfError } from "../lib/http.js";
import { text, truncate, displayName } from "../lib/output.js";

export function registerWatchersTool(
  pi: ExtensionAPI,
  getConfig: GetConfig,
) {
  pi.registerTool({
    name: "jira_watchers",
    label: "Jira Watchers",
    description:
      "List the watchers on a Jira issue. Watchers receive notifications about changes to the issue.",
    promptSnippet: "List the watchers on a Jira issue",
    promptGuidelines: [
      "Use jira_watch to add a watcher, jira_unwatch to remove one.",
    ],
    parameters: Type.Object({
      issueKey: Type.String({ description: "Issue key (e.g., PROJ-123)" }),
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

      // Check read permission
      const projectKey = extractProjectKey(params.issueKey);
      const projectCfg = cfg.permissions;
      const perm = getPermissionForProject(projectKey, projectCfg ?? null);
      requireRead(perm, projectKey, projectKey);

      const url = `${cfg.url}/rest/api/3/issue/${params.issueKey}/watchers`;
      const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString("base64");

      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
        signal,
      });

      await throwIfError(response, `Could not get watchers for ${params.issueKey}`);

      const data: any = await response.json();
      const watchers: any[] = data.watchers || [];

      if (params.raw) {
        return text(JSON.stringify(data, null, 2));
      }

      const lines: string[] = [`${params.issueKey} has ${watchers.length} watcher(s)`];
      if (watchers.length > 0) {
        lines.push("");
        for (const w of watchers) {
          lines.push(`- ${displayName(w)} (accountId: ${w.accountId || "—"})`);
        }
      }

      return text(truncate(lines.join("\n")));
    },
  });
}
