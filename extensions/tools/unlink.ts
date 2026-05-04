import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { GetConfig } from "../lib/config.js";
import { extractProjectKey } from "../lib/config.js";
import { getPermissionForProject, requireWrite } from "../lib/permissions.js";
import { throwIfError } from "../lib/http.js";
import { text } from "../lib/output.js";

export function registerUnlinkTool(
  pi: ExtensionAPI,
  getConfig: GetConfig,
) {
  pi.registerTool({
    name: "jira_unlink",
    label: "Jira Unlink",
    description:
      "Remove a link between two Jira tickets. " +
      "Use this to undo a link created by mistake.",
    promptSnippet: "Remove a link between two Jira tickets",
    promptGuidelines: [
      "You need the link ID to remove a link. Use jira_read to find link IDs on an issue.",
      "If you don't know the link ID, you can unlink by specifying both issue keys and the link type.",
    ],
    parameters: Type.Object({
      linkId: Type.Optional(
        Type.String({ description: "The link ID to remove (e.g., '10740'). Required if issueKey/targetKey not provided." }),
      ),
      issueKey: Type.Optional(
        Type.String({ description: "Source issue key (e.g., PROJ-123). Used with targetKey to find the link." }),
      ),
      targetKey: Type.Optional(
        Type.String({ description: "Target issue key (e.g., PROJ-456). Used with issueKey to find the link." }),
      ),
      linkType: Type.Optional(
        Type.String({ description: "Link type name (e.g., 'Blocks', 'Relates'). Used to disambiguate if multiple links exist." }),
      ),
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

      // Check write permission for issues if available
      if (params.issueKey) {
        const projectKey1 = extractProjectKey(params.issueKey);
        const projectCfg = cfg.permissions;
        const perm1 = getPermissionForProject(projectKey1, projectCfg ?? null);
        requireWrite(perm1, projectKey1, projectKey1);
      }
      if (params.targetKey) {
        const projectKey2 = extractProjectKey(params.targetKey);
        const projectCfg = cfg.permissions;
        const perm2 = getPermissionForProject(projectKey2, projectCfg ?? null);
        requireWrite(perm2, projectKey2, projectKey2);
      }

      let linkId = params.linkId;

      // If no linkId provided, try to find it via issueKey + targetKey
      if (!linkId && params.issueKey && params.targetKey) {
        // Fetch the issue's links to find the matching link ID
        const fetchUrl = `${cfg.url}/rest/api/3/issue/${params.issueKey}?fields=issuelinks`;
        const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString("base64");

        const response = await fetch(fetchUrl, {
          method: "GET",
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: "application/json",
          },
          signal,
        });

        await throwIfError(response, `Issue not found: ${params.issueKey}`);

        const issue: any = await response.json();
        const links: any[] = (issue.fields?.issuelinks) || [];

        let foundLink: any = null;

        for (const link of links) {
          // The queried issue appears as "?" in one of the link fields.
          // Find the OTHER side — the key that is not "?".
          const inwardKey = link.inwardIssue?.key;
          const outwardKey = link.outwardIssue?.key;
          const otherKey = (inwardKey && inwardKey !== "?") ? inwardKey : outwardKey;

          if (otherKey === params.targetKey) {
            // If linkType specified, verify it matches
            if (params.linkType && link.type?.name?.toLowerCase() !== params.linkType.toLowerCase()) {
              continue;
            }
            foundLink = link;
            break;
          }
        }

        if (!foundLink) {
          throw new Error(
            `No link found between ${params.issueKey} and ${params.targetKey}. ` +
            `Check the link type or use jira_read to list links.`,
          );
        }

        linkId = foundLink.id;
      }

      if (!linkId) {
        throw new Error(
          "You must provide either linkId, or both issueKey and targetKey to find the link.",
        );
      }

      // Delete the link
      const deleteUrl = `${cfg.url}/rest/api/3/issueLink/${linkId}`;
      const auth = Buffer.from(`${cfg.email}:${cfg.apiToken}`).toString("base64");

      const response = await fetch(deleteUrl, {
        method: "DELETE",
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
        signal,
      });

      await throwIfError(response, `Could not remove link ${linkId}`);

      if (params.raw) {
        const bodyText = await response.text();
        return text(bodyText || `HTTP ${response.status} ${response.statusText}`);
      }

      return text(
        `Removed link ${linkId}\n` +
        `URL: ${cfg.url}/browse/${params.issueKey || "—"}`,
      );
    },
  });
}
