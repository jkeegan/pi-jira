// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PermissionLevel = "none" | "read-only" | "read-write";

export interface ProjectPermission {
  name: string;
  permission: PermissionLevel;
}

export interface PermissionConfig {
  default: PermissionLevel;
  projects: ProjectPermission[];
}

// ---------------------------------------------------------------------------
// Permission checking
// ---------------------------------------------------------------------------

/**
 * Resolve the permission for a given project key (e.g., "FOO", "BAR").
 * Returns the effective permission level.
 */
export function getPermissionForProject(
  projectKey: string,
  config: PermissionConfig | null,
): PermissionLevel {
  if (!config) return "read-write"; // default to read-write if no config

  // Check if project is explicitly listed
  for (const proj of config.projects) {
    if (proj.name.toUpperCase() === projectKey.toUpperCase()) {
      return proj.permission;
    }
  }

  // Fall back to default
  return config.default;
}

/**
 * Check if the given permission level allows read operations.
 */
export function canRead(permission: PermissionLevel): boolean {
  return permission === "read-only" || permission === "read-write";
}

/**
 * Check if the given permission level allows write operations.
 */
export function canWrite(permission: PermissionLevel): boolean {
  return permission === "read-write";
}

/**
 * Throw a permission error if the given permission level doesn't allow read.
 */
export function requireRead(
  permission: PermissionLevel,
  projectKey: string,
  projectName: string,
): void {
  if (!canRead(permission)) {
    throw new Error(
      `Permission error: Configuration doesn't allow read permissions for the ${projectName} (${projectKey}) project.`,
    );
  }
}

/**
 * Throw a permission error if the given permission level doesn't allow write.
 */
export function requireWrite(
  permission: PermissionLevel,
  projectKey: string,
  projectName: string,
): void {
  if (!canWrite(permission)) {
    throw new Error(
      `Permission error: Configuration doesn't allow write permissions for the ${projectName} (${projectKey}) project.`,
    );
  }
}
