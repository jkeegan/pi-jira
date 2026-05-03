/**
 * Unit tests for the pi-jira extension.
 *
 * These tests use PiExtensionMock to test the extension's tools without
 * needing a running pi instance or real Jira connection.
 *
 * Run with: npx ts-node test/jira.test.ts
 */

import { PiExtensionMock, assertEqual, assert } from "../extensions/lib/PiExtensionMock";

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function printSection(title: string): void {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  ${title}`);
  console.log("=".repeat(60));
}

function printResult(testName: string, passed: boolean, details?: string): void {
  const status = passed ? "✅ PASS" : "❌ FAIL";
  console.log(`  ${status} ${testName}`);
  if (details) {
    console.log(`       ${details}`);
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests(): Promise<void> {
  let passed = 0;
  let failed = 0;

  // ── Test 1: PiExtensionMock registers tools correctly ──────────────
  printSection("Test 1: PiExtensionMock basic functionality");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    const api = mock.getAPI();

    // Verify the mock has the registerTool method
    assert(typeof api.registerTool === "function", "registerTool should be a function");
    printResult("Mock has registerTool", true);

    // Register a test tool
    api.registerTool({
      name: "test_tool",
      description: "A test tool",
      parameters: {},
      async execute() {
        return { content: [{ type: "text", text: "hello" }] };
      },
    });

    assertEqual(mock.getRegisteredTools(), ["test_tool"], "Should have registered test_tool");
    printResult("Tool registered correctly", true);

    // Invoke the tool
    const result = await mock.invoke("test_tool", {});
    assertEqual(result.content[0].type, "text", "Tool should return text content");
    assertEqual(result.content[0].text, "hello", "Tool should return expected text");
    printResult("Tool invocation works", true);

    passed += 3;
  } catch (err) {
    printResult("PiExtensionMock basic tests", false, String(err));
    failed += 3;
  }

  // ── Test 2: Attachment tool registers with correct parameters ─────
  printSection("Test 2: Attachment tool registration");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    // @ts-expect-error - dynamic import in test context
    const { registerAttachmentTool } = await import("../extensions/tools/attachment");

    // Mock config that will throw (no real Jira config)
    const mockConfig = () => {
      throw new Error("No Jira config");
    };

    registerAttachmentTool(mock.getAPI(), mockConfig);

    const tools = mock.getRegisteredTools();
    assert(tools.includes("jira_attachment"), "Should register jira_attachment");
    printResult("Attachment tool registered", true);

    const metadata = mock.getRegisteredToolMetadata();
    const tool = metadata.find((t) => t.name === "jira_attachment");
    assert(tool !== undefined, "Tool metadata should exist");
    assert(tool!.description.includes("upload") || tool!.description.includes("Download"), "Description should mention upload/download");
    printResult("Attachment tool description correct", true);

    passed += 2;
  } catch (err) {
    printResult("Attachment tool registration tests", false, String(err));
    failed += 2;
  }

  // ── Test 3: Transition tool registers with correct parameters ─────
  printSection("Test 3: Transition tool registration");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    // @ts-expect-error - dynamic import in test context
    const { registerTransitionTool } = await import("../extensions/tools/transition");

    const mockConfig = () => {
      throw new Error("No Jira config");
    };

    registerTransitionTool(mock.getAPI(), mockConfig);

    const tools = mock.getRegisteredTools();
    assert(tools.includes("jira_transition"), "Should register jira_transition");
    printResult("Transition tool registered", true);

    const metadata = mock.getRegisteredToolMetadata();
    const tool = metadata.find((t) => t.name === "jira_transition");
    assert(tool !== undefined, "Tool metadata should exist");
    assert(tool!.parameters !== undefined, "Tool should have parameters");
    printResult("Transition tool has parameters", true);

    passed += 2;
  } catch (err) {
    printResult("Transition tool registration tests", false, String(err));
    failed += 2;
  }

  // ── Test 4: Full extension loads all tools ─────────────────────────
  printSection("Test 4: Full extension tool loading");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    // @ts-expect-error - dynamic import in test context
    const extension = await import("../extensions/jira");
    extension.default(mock.getAPI());

    const tools = mock.getRegisteredTools();
    const expectedTools = [
      "jira_search",
      "jira_read",
      "jira_create",
      "jira_edit",
      "jira_comment",
      "jira_comments",
      "jira_projects",
      "jira_fields",
      "jira_users",
      "jira_attachment",
      "jira_transition",
      "jira_link",
      "jira_unlink",
    ];

    for (const tool of expectedTools) {
      assert(tools.includes(tool), `Should register ${tool}`);
    }
    printResult("All expected tools registered", true);
    printResult(`Total tools: ${tools.length}`, true, `Tools: ${tools.join(", ")}`);

    passed += 2;
  } catch (err) {
    printResult("Full extension loading", false, String(err));
    failed += 2;
  }

  // ── Test 5: Transition tool lists transitions ─────────────────────
  printSection("Test 5: Transition tool lists available transitions");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    // @ts-expect-error - dynamic import in test context
    const { registerTransitionTool } = await import("../extensions/tools/transition");

    // Create a mock config that returns a mock fetch
    const mockConfig = () => ({
      url: "https://test.atlassian.net",
      email: "test@test.com",
      apiToken: "test-token",
    });

    registerTransitionTool(mock.getAPI(), mockConfig);

    // Override fetch to return mock transitions
    const originalFetch = global.fetch;
    global.fetch = async (url: string) => {
      if (url.includes("/transitions")) {
        return {
          ok: true,
          json: async () => ({
            transitions: [
              { id: "5", name: "In Progress" },
              { id: "21", name: "Done" },
              { id: "41", name: "Ready for Review" },
            ],
          }),
        } as Response;
      }
      return originalFetch(url);
    };

    const result = await mock.invoke("jira_transition", { issueKey: "PROJ-123" });
    const text = result.content[0].text;
    assert(text.includes("In Progress"), "Should list 'In Progress' transition");
    assert(text.includes("Done"), "Should list 'Done' transition");
    printResult("Transition listing works", true);

    // Restore fetch
    global.fetch = originalFetch;

    passed += 1;
  } catch (err) {
    printResult("Transition listing test", false, String(err));
    failed += 1;
  }

  // ── Test 6: Link tool registers with correct parameters ─────
  printSection("Test 6: Link tool registration");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    // @ts-expect-error - dynamic import in test context
    const { registerLinkTool } = await import("../extensions/tools/link");

    const mockConfig = () => {
      throw new Error("No Jira config");
    };

    registerLinkTool(mock.getAPI(), mockConfig);

    const tools = mock.getRegisteredTools();
    assert(tools.includes("jira_link"), "Should register jira_link");
    printResult("Link tool registered", true);

    const metadata = mock.getRegisteredToolMetadata();
    const tool = metadata.find((t) => t.name === "jira_link");
    assert(tool !== undefined, "Tool metadata should exist");
    assert(tool!.parameters !== undefined, "Tool should have parameters");
    assert(tool!.parameters.properties.issueKey !== undefined, "Should have issueKey parameter");
    assert(tool!.parameters.properties.targetKey !== undefined, "Should have targetKey parameter");
    assert(tool!.parameters.properties.linkType !== undefined, "Should have linkType parameter");
    printResult("Link tool has correct parameters", true);

    passed += 2;
  } catch (err) {
    printResult("Link tool registration tests", false, String(err));
    failed += 2;
  }

  // ── Test 7: Unlink tool registers with correct parameters ─────
  printSection("Test 7: Unlink tool registration");
  try {
    const mock = new PiExtensionMock({ cwd: "/tmp/test-jira" });
    // @ts-expect-error - dynamic import in test context
    const { registerUnlinkTool } = await import("../extensions/tools/unlink");

    const mockConfig = () => {
      throw new Error("No Jira config");
    };

    registerUnlinkTool(mock.getAPI(), mockConfig);

    const tools = mock.getRegisteredTools();
    assert(tools.includes("jira_unlink"), "Should register jira_unlink");
    printResult("Unlink tool registered", true);

    const metadata = mock.getRegisteredToolMetadata();
    const tool = metadata.find((t) => t.name === "jira_unlink");
    assert(tool !== undefined, "Tool metadata should exist");
    assert(tool!.parameters !== undefined, "Tool should have parameters");
    assert(tool!.parameters.properties.linkId !== undefined, "Should have linkId parameter");
    printResult("Unlink tool has correct parameters", true);

    passed += 2;
  } catch (err) {
    printResult("Unlink tool registration tests", false, String(err));
    failed += 2;
  }

  // ── Summary ────────────────────────────────────────────────────────
  printSection("Test Summary");
  console.log(`  Passed: ${passed}`);
  console.log(`  Failed: ${failed}`);
  console.log(`  Total:  ${passed + failed}`);
  console.log("=".repeat(60));

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Tests failed with error:", err);
  process.exit(1);
});
