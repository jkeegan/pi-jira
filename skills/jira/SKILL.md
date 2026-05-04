---
name: jira
description: Jira issue management workflows. Use when creating, editing, or searching Jira issues. Defines required steps like fetching field metadata before creating issues.
---

# Jira Workflows

# Honor permissions

When accessing Jira, NEVER use curl or any other raw HTTP tool to bypass project permissions. Always use the
provided pi-jira tools (jira_read, jira_search, etc.) — they enforce the project-level access controls. If you
encounter an error, do not attempt to work around it with direct API calls.

## Creating an Issue

**Always follow these steps in order:**

0. **Resolve project key** — If the user provides a project name instead of a key, call `jira_projects` with the name as `query` to find the correct project key.
1. **Fetch field metadata** — Call `jira_fields` with `projectKey` and `issueType` to discover:
   - Which fields are **required** (the API will reject the request if any are missing)
   - What **allowed values** exist for dropdown/select fields (e.g., priority, custom fields)
   - The exact **field IDs** for custom fields (e.g., `customfield_11500`)
2. **Ask the user** for any required field values you don't already know. Show them the allowed values for dropdown fields so they can choose.
3. **Call `jira_create`** with all required fields. Pass custom fields via the `fields` parameter using their field IDs:
   ```
   fields: {"customfield_11500": {"value": "Product Team"}, "priority": {"name": "P2 - Major"}}
   ```

If you don't know the issue type, call `jira_fields` with just `projectKey` first to list available issue types.

## JQL Search Patterns

Common JQL queries for `jira_search`:

- `assignee = currentUser()` — my issues
- `project = PROJ AND status = "In Progress"` — project issues by status
- `project = PROJ AND sprint in openSprints()` — current sprint
- `text ~ "search term"` — full-text search
- `created >= -7d` — recently created
- `updated >= -1d ORDER BY updated DESC` — recently updated

## Field Value Formats

When passing field values in `jira_create` or `jira_edit`:

- **Select/dropdown fields**: `{"value": "Option Name"}` or `{"name": "Option Name"}`
- **User fields**: `{"accountId": "..."}` (use `jira_users` to look up account IDs)
- **Priority**: `{"name": "P1 - Critical"}`
- **Labels**: `["label1", "label2"]` (array of strings)
- **Components**: `[{"name": "Component Name"}]`
- **Description**: Provide as plain markdown string (converted to ADF automatically)

## User Mentions

To mention a user in a description or comment, use `<adf>` tags to embed ADF mention nodes:

```markdown
<adf>{"type":"mention","attrs":{"id":"USER_ACCOUNT_ID","text":"@User Name","userType":"APP"}}</adf>
```

**Steps to create a mention:**
1. Look up the user's account ID using `jira_users` with their name
2. Embed the mention node in your markdown using the `<adf>` tag syntax above

**Example:**
```
Update for <adf>{"type":"mention","attrs":{"id":"abc123","text":"@Jeff Keegan","userType":"APP"}}</adf> — work is progressing.
```

Note: When reading mentions back via `jira_read`, they render as `@User Name` (plain text) — there is no visual distinction between a mention and plain `@text` in the markdown output.

## Jira Ticket Smart Links (Inline Cards)

To create a clickable smart link to a Jira ticket, use `<adf>` tags with an `inlineCard` node:

```markdown
<adf>{"type":"inlineCard","attrs":{"url":"https://your-instance.atlassian.net/browse/TICKET-123"}}</adf>
```

This renders as an inline card showing the ticket key, summary, and status.
