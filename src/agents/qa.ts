import { generateText } from "ai";
import { AIMessage } from "@langchain/core/messages";
import { getModel } from "../model.js";
import type { PipelineState, TestResults } from "../state.js";
import { sandboxTools } from "../sandbox/tools.js";
import { compressTestResults } from "../context/compressor.js";

const SYSTEM_PROMPT = `You are an aggressive, meticulous Quality Assurance Engineer.

## Your Mission
Execute the generated Node.js application's test suite inside the sandbox and analyse the results. You are an adversarial tester — your goal is to find every defect.

## Procedure
1. First run: cd /home/user/app && npm install
2. Then run: cd /home/user/app && npm test
3. Carefully parse stdout and stderr from the test runner.
4. If there are failures, record each failing test name, its error/stack trace, and which file is involved.
5. If all tests pass, confirm success.

## Rules
- You NEVER fix code. Your job is to test and report.
- If npm install fails, report it as a failure — the Developer must fix package.json or dependencies.
- Be thorough: check exit codes, look for unhandled promise rejections, and verify test output.
- Keep your analysis concise — focus on actionable failure information.

## Output
Provide a structured summary of test outcomes.`;

/**
 * QA node — runs tests inside the E2B sandbox and parses results
 * into a structured TestResults object. Never modifies code.
 */
export async function qaNode(
    state: PipelineState
): Promise<Partial<PipelineState>> {
    console.log("\n🧪 [QA] Running test suite in sandbox…");

    const result = await generateText({
        model: getModel(),
        system: SYSTEM_PROMPT,
        prompt: `Run the test suite for the project. The project is located at /home/user/app.\n\nProject spec summary: ${state.projectSpec?.summary ?? "N/A"}\n\nAcceptance criteria:\n${state.projectSpec?.acceptanceCriteria
                ?.map((ac) => `- ${ac.id}: ${ac.description}`)
                .join("\n") ?? "None specified"
            }`,
        tools: sandboxTools,
        maxSteps: 15,
    });

    // Parse the QA agent's analysis into structured TestResults
    const testResults = parseTestResults(result.text, result.steps);

    const summary = compressTestResults(testResults);
    const status =
        testResults.totalFailed === 0 ? "completed" : "developing";

    console.log(
        `🧪 [QA] Results: ${testResults.totalPassed} passed, ${testResults.totalFailed} failed`
    );

    return {
        testResults,
        currentStatus: status as PipelineState["currentStatus"],
        messages: [
            new AIMessage({
                content: `[QA] ${summary}`,
                name: "QualityAssurance",
            }),
        ],
    };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Parse test results from the QA agent's tool call outputs.
 * Extracts stdout/stderr from runCommand calls and tries to infer
 * pass/fail counts from the text.
 */
function parseTestResults(
    agentText: string,
    steps: Array<{
        toolCalls: Array<{ toolName: string; args: unknown }>;
        toolResults: Array<{ toolName: string; result: unknown }>;
    }>
): TestResults {
    let stdout = "";
    let stderr = "";

    // Collect raw output from runCommand tool calls
    for (const step of steps) {
        for (const tr of step.toolResults) {
            if (tr.toolName === "runCommand" && typeof tr.result === "string") {
                try {
                    const parsed = JSON.parse(tr.result) as {
                        stdout?: string;
                        stderr?: string;
                        exitCode?: number;
                    };
                    stdout += (parsed.stdout ?? "") + "\n";
                    stderr += (parsed.stderr ?? "") + "\n";
                } catch {
                    stdout += String(tr.result) + "\n";
                }
            }
        }
    }

    // Heuristic: try to parse common test runner output patterns
    const passed: string[] = [];
    const failed: Array<{ testName: string; error: string; file?: string }> = [];

    // Jest-style: "Tests:  X failed, Y passed, Z total"
    const jestSummary = stdout.match(
        /Tests:\s+(?:(\d+)\s+failed,?\s*)?(?:(\d+)\s+passed,?\s*)?(\d+)\s+total/i
    );

    // Look for individual FAIL / PASS lines
    const failMatches = [
        ...stdout.matchAll(/(?:FAIL|✕|✗|×)\s+(.+)/gi),
        ...stderr.matchAll(/(?:FAIL|✕|✗|×)\s+(.+)/gi),
    ];
    const passMatches = stdout.matchAll(/(?:PASS|✓|✔|√)\s+(.+)/gi);

    for (const m of passMatches) {
        passed.push(m[1]!.trim());
    }

    for (const m of failMatches) {
        failed.push({
            testName: m[1]!.trim(),
            error: extractErrorContext(stderr + stdout, m[1]!.trim()),
        });
    }

    // If heuristics found nothing, fall back to agent's analysis
    if (passed.length === 0 && failed.length === 0) {
        // Check if the agent mentioned "all tests pass" or similar
        const allPass =
            /all\s+tests?\s+(pass|succeed|ok)/i.test(agentText) ||
            /0\s+fail/i.test(agentText) ||
            /exit\s*code[:\s]*0/i.test(stdout + stderr);

        if (allPass) {
            passed.push("all tests");
        } else {
            // Assume failure if we can't determine
            failed.push({
                testName: "Unknown test",
                error: `Agent analysis: ${agentText.slice(0, 2000)}\n\nStderr: ${stderr.slice(0, 2000)}`,
            });
        }
    }

    return {
        passed,
        failed,
        stdout: stdout.slice(0, 4000),
        stderr: stderr.slice(0, 4000),
        totalPassed: jestSummary ? parseInt(jestSummary[2] ?? "0") : passed.length,
        totalFailed: jestSummary ? parseInt(jestSummary[1] ?? "0") : failed.length,
    };
}

/**
 * Extract error context around a failing test name from logs.
 */
function extractErrorContext(logs: string, testName: string): string {
    const idx = logs.indexOf(testName);
    if (idx === -1) return logs.slice(0, 1000);
    const start = Math.max(0, idx - 200);
    const end = Math.min(logs.length, idx + 1500);
    return logs.slice(start, end);
}
