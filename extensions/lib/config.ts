import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import type { ExtensionContext } from "@mariozechner/pi-coding-agent";
import type { PermissionConfig } from "./permissions.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface JiraConfig {
  url: string;
  email: string;
  apiToken: string;
  permissions?: PermissionConfig;
}

export type GetConfig = (ctx: ExtensionContext) => JiraConfig;

/**
 * Extract project key from an issue key (e.g., "FOO-123" -> "FOO").
 */
export function extractProjectKey(issueKey: string): string {
  const match = issueKey.match(/^([A-Z]+)-/);
  return match ? match[1] : issueKey;
}

// ---------------------------------------------------------------------------
// Config loader
// ---------------------------------------------------------------------------

function resolveValue(value: string): string {
  if (value.startsWith("$")) {
    const envKey = value.slice(1);
    const envVal = process.env[envKey];
    if (!envVal) {
      throw new Error(
        `Environment variable ${envKey} is not set (referenced as "${value}" in jira.json)`,
      );
    }
    return envVal;
  }
  return value;
}

export function loadConfig(cwd: string): JiraConfig {
  const safeCwd = typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd();
  const candidates = [
    path.join(safeCwd, ".pi", "jira.json"),
    path.join(os.homedir(), ".pi", "agent", "jira.json"),
  ];

  let raw: string | null = null;
  let configPath: string | null = null;

  for (const candidate of candidates) {
    const exists = fs.existsSync(candidate);
    if (exists) {
      raw = fs.readFileSync(candidate, "utf-8");
      configPath = candidate;
      break;
    }
  }

  if (!raw || !configPath) {
    throw new Error(
      "Jira config not found. Create one of:\n" +
        "  • .pi/jira.json (project-local)\n" +
        "  • ~/.pi/agent/jira.json (global)\n\n" +
        "Example:\n" +
        JSON.stringify(
          { url: "$JIRA_URL", email: "$JIRA_EMAIL", apiToken: "$JIRA_API_TOKEN" },
          null,
          2,
        ),
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in ${configPath}`);
  }

  const url = resolveValue(String(parsed.url ?? ""));
  const email = resolveValue(String(parsed.email ?? ""));
  const apiToken = resolveValue(String(parsed.apiToken ?? ""));

  if (!url) throw new Error(`"url" is missing or empty in ${configPath}`);
  if (!email) throw new Error(`"email" is missing or empty in ${configPath}`);
  if (!apiToken) throw new Error(`"apiToken" is missing or empty in ${configPath}`);

  // Parse permissions if present
  let permissions: PermissionConfig | undefined = undefined;
  const rawPermissions = parsed.permissions;
  if (rawPermissions && typeof rawPermissions === "object") {
    const defaultVal = String((rawPermissions as any).default ?? "read-write");
    const projects = (rawPermissions as any).projects;
    if (Array.isArray(projects)) {
      const toPermissionLevel = (val: string): "none" | "read-only" | "read-write" => {
        if (val === "read-only") return "read-only";
        if (val === "none") return "none";
        return "read-write";
      };
      permissions = {
        default: toPermissionLevel(defaultVal),
        projects: projects.map((p: any) => ({
          name: String(p.name ?? ""),
          permission: toPermissionLevel(String(p.permission ?? "read-write")),
        })),
      };
    }
  }

  // Note: permissions config format:
  // {
  //   "default": "read-write",  // or "read-only" or "none"
  //   "projects": [
  //     { "name": "FOO", "permission": "read-write" },
  //     { "name": "BAR", "permission": "none" }
  //   ]
  // }
  // Project names are matched case-insensitively by name or issue key prefix.

  return { url: url.replace(/\/+$/, ""), email, apiToken, permissions };
}
