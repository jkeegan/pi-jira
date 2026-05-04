import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { GetConfig } from "../lib/config.js";
import { extractProjectKey } from "../lib/config.js";
import { getPermissionForProject, requireWrite } from "../lib/permissions.js";
import { throwIfError } from "../lib/http.js";
import { text } from "../lib/output.js";

/**
 * Looks up the link type metadata from Jira.
 * Returns { inward: string, outward: string, name: string, id: string } or null.
 * Handles partial name matching (e.g. "Relates to" → "Relates").
 */
async function getLinkType(config: { url: string; email: string; apiToken: string }, typeName: string): Promise<{
  inward: string;
  outward: string;
  name: string;
  id: string;
} | null> {
  const url = `${config.url}/rest/api/3/issueLinkType`;
  const auth = Buffer.from(`${config.email}:${config.apiToken}`).toString("base64");

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    return null;
  }

  const data: any = await response.json();
  const linkTypes = data.issueLinkTypes || [];

  // Exact match first
  for (const lt of linkTypes) {
    if (lt.name?.toLowerCase() === typeName.toLowerCase()) {
      return { inward: lt.inward || "relates to", outward: lt.outward || "relates to", name: lt.name, id: lt.id };
    }
  }

  // Partial match (e.g. "Relates to" → "Relates")
  for (const lt of linkTypes) {
    if (lt.name?.toLowerCase().includes(typeName.toLowerCase()) || typeName.toLowerCase().includes(lt.name?.toLowerCase())) {
      return { inward: lt.inward || "relates to", outward: lt.outward || "relates to", name: lt.name, id: lt.id };
    }
  }

  return null;
}

export function registerLinkTool(
  pi: ExtensionAPI,
  getConfig: GetConfig,
) {
  pi.registerTool({
    name: "jira_link",
    label: "Jira Link",
    description:
      "Link two Jira tickets together using a link type (e.g., 'Blocks', 'Relates to', 'Depends on'). " +
      "Creates a link from the source issue to the target issue.",
    promptSnippet: "Link two Jira tickets together",
    promptGuidelines: [
      "Use 'Blocks' for blocking relationships, 'Relates to' for general links.",
      "The link is created from the source issue (issueKey) to the target issue (targetKey).",
    ],
    parameters: Type.Object({
      issueKey: Type.String({ description: "Source issue key (e.g., PROJ-123)" }),
      targetKey: Type.String({ description: "Target issue key to link to (e.g., PROJ-456)" }),
      linkType: Type.String({
        description:
          "Link type name (e.g., 'Blocks', 'Relates to', 'Depends on', 'Duplicates'). " +
          "Use 'Blocks' to mark as blocking, 'Relates to' for general links.",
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

      // Check write permission for both issues
      const projectKey1 = extractProjectKey(params.issueKey);
      const projectKey2 = extractProjectKey(params.targetKey);
      const projectCfg = cfg.permissions;
      const perm1 = getPermissionForProject(projectKey1, projectCfg ?? null);
      const perm2 = getPermissionForProject(projectKey2, projectCfg ?? null);
      requireWrite(perm1, projectKey1, projectKey1);
      requireWrite(perm2, projectKey2, projectKey2);

      // Look up the link type to get inward/outward names
      const linkTypeInfo = await getLinkType(cfg, params.linkType);

      if (!linkTypeInfo) {
        throw new Error(
          `Link type "${params.linkType}" not found. Available link types can be checked via the Jira API.`,
        );
      }

      // Create the link using the Jira REST API
      const body = {
        type: {
          id: linkTypeInfo.id,
          inward: linkTypeInfo.inward,
          outward: linkTypeInfo.outward,
          name: linkTypeInfo.name,
        },
        inwardIssue: { key: params.issueKey },
        outwardIssue: { key: params.targetKey },
      };

      const url = `${cfg.url}/rest/api/3/issueLink`;
      const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString("base64");

      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal,
      });

      await throwIfError(response, `Could not link ${params.issueKey} to ${params.targetKey}`);

      if (params.raw) {
        const bodyText = await response.text();
        return text(bodyText || `HTTP ${response.status} ${response.statusText}`);
      }

      return text(
        `Linked ${params.issueKey} → ${params.targetKey} via "${params.linkType}"\n` +
        `URL: ${cfg.url}/browse/${params.issueKey}`,
      );
    },
  });
}
