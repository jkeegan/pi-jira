import type { JiraConfig } from "./config.js";

export async function jiraFetch(
  config: JiraConfig,
  method: string,
  apiPath: string,
  body?: unknown,
  signal?: AbortSignal,
  accept?: string,
): Promise<Response> {
  const url = `${config.url}/rest/api/3/${apiPath}`;
  const auth = Buffer.from(`${config.email}:${config.apiToken}`).toString("base64");

  const headers: Record<string, string> = {
    Authorization: `Basic ${auth}`,
    Accept: accept ?? "application/json",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const result = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
    return result;
  } catch (err: any) {
    // Let abort errors propagate so pi handles cancellation correctly
    if (err.name === "AbortError" || signal?.aborted) throw err;
    throw new Error(`Connection error: ${err.message}`);
  }
}

export async function jiraUpload(
  config: JiraConfig,
  apiPath: string,
  files: { name: string; filename: string; content: Buffer }[],
  signal?: AbortSignal,
): Promise<Response> {
  const url = `${config.url}/rest/api/3/${apiPath}`;
  const auth = Buffer.from(`${config.email}:${config.apiToken}`).toString("base64");

  // Step 1: Get XSRF token cookie by calling /rest/api/3/myself
  const xsrfResponse = await fetch(`${config.url}/rest/api/3/myself`, {
    method: "GET",
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
    },
    signal,
  });

  if (!xsrfResponse.ok) {
    throw new Error(`Failed to get XSRF token: ${xsrfResponse.status}`);
  }

  const xsrfCookie = xsrfResponse.headers.get("set-cookie");

  // Step 2: Create FormData and upload
  const formData = new FormData();
  for (const file of files) {
    const blob = new Blob([new Uint8Array(file.content)], { type: "application/octet-stream" });
    formData.append(file.name, blob, file.filename);
  }

  const headers: Record<string, string> = {
    Authorization: `Basic ${auth}`,
    "X-Atlassian-Token": "no-check",
  };

  if (xsrfCookie) {
    headers["Cookie"] = xsrfCookie;
  }

  try {
    return await fetch(url, {
      method: "POST",
      headers,
      body: formData,
      signal,
    });
  } catch (err: any) {
    if (err.name === "AbortError" || signal?.aborted) throw err;
    throw new Error(`Connection error: ${err.message}`);
  }
}

export async function throwIfError(response: Response, notFoundMsg?: string): Promise<void> {
  if (response.ok) return;
  if (response.status === 404 && notFoundMsg) throw new Error(notFoundMsg);
  throw new Error(await formatError(response));
}

export async function formatError(response: Response): Promise<string> {
  let detail = "";
  try {
    const json: any = await response.json();
    const messages: string[] = [];
    if (json.errorMessages?.length) messages.push(...json.errorMessages);
    if (json.errors) {
      for (const [field, msg] of Object.entries(json.errors)) {
        messages.push(`${field}: ${msg}`);
      }
    }
    if (messages.length) detail = " — " + messages.join("; ");
  } catch {
    // non-JSON error body
  }
  return `Jira API error ${response.status}${detail}`;
}
