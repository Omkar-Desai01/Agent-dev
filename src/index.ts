import "dotenv/config";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { HumanMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import { buildGraph } from "./graph.js";
import { destroySandbox } from "./sandbox/manager.js";

// ─── Banner ─────────────────────────────────────────────────────────────────

function printBanner() {
    console.log(`
╔══════════════════════════════════════════════════════════════════╗
║        🤖  Multi-Agent Software Development Pipeline  🤖        ║
║   PM → Developer → QA  (LangGraph.js + Vercel AI SDK + E2B)    ║
╚══════════════════════════════════════════════════════════════════╝
  `);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main() {
    printBanner();

    // Collect user prompt
    const prompt =
        process.argv.slice(2).join(" ") ||
        (await askUser("Describe the application you want to build:\n> "));

    if (!prompt.trim()) {
        console.error("❗ No prompt provided. Exiting.");
        process.exit(1);
    }

    // Validate API keys
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
        console.error("❗ Missing GOOGLE_GENERATIVE_AI_API_KEY in .env");
        process.exit(1);
    }
    if (!process.env.E2B_API_KEY) {
        console.warn("⚠️  No E2B_API_KEY set — sandbox calls will fail at runtime.\n");
    }

    const maxIterations = parseInt(process.env.MAX_ITERATIONS ?? "5", 10);
    console.log(`\n📝 Prompt: "${prompt}"`);
    console.log(`🔁 Max Dev↔QA iterations: ${maxIterations}\n`);

    // Build and invoke the graph
    const graph = buildGraph();
    const threadId = `thread-${Date.now()}`;
    const config = { configurable: { thread_id: threadId } };

    const initialInput = {
        userRequest: prompt,
        maxIterations,
        messages: [new HumanMessage({ content: prompt })],
    };

    try {
        let result = await graph.invoke(initialInput, config);

        // Handle HITL interrupts — the graph may pause multiple times
        while (true) {
            const snapshot = await graph.getState(config);

            if (
                !snapshot.tasks ||
                snapshot.tasks.length === 0 ||
                !snapshot.tasks.some(
                    (t: { interrupts?: unknown[] }) =>
                        t.interrupts && t.interrupts.length > 0
                )
            ) {
                // No active interrupts — graph has completed
                break;
            }

            // Process the interrupt
            const task = snapshot.tasks.find(
                (t: { interrupts?: unknown[] }) =>
                    t.interrupts && t.interrupts.length > 0
            );
            const interruptData = task?.interrupts?.[0] as {
                value?: { type?: string; question?: string };
            };
            const question =
                interruptData?.value?.question ??
                "Approve? (type 'approve' or provide feedback)";

            console.log(`\n💬 ${question}`);
            const humanInput = await askUser("> ");

            // Resume the graph with human input
            result = await graph.invoke(
                new Command({ resume: humanInput }),
                config
            );
        }

        // ── Final output ──────────────────────────────────────────────────────
        console.log("\n╔══════════════════════════════════════════════════╗");
        console.log("║              Pipeline Complete                   ║");
        console.log("╚══════════════════════════════════════════════════╝\n");

        console.log(`Status: ${result.currentStatus}`);
        console.log(
            `Iterations: ${result.iterationCount}/${result.maxIterations}`
        );

        if (result.currentStatus === "completed") {
            console.log("\n📁 Generated Files:\n");
            for (const [filePath, content] of Object.entries(
                result.codeArtifacts as Record<string, string>
            )) {
                console.log(`──── ${filePath} ────`);
                console.log(content);
                console.log("");
            }
        } else if (result.currentStatus === "failed") {
            console.log(
                "\n❌ Pipeline failed. Review the test results and message history above."
            );
            if (result.testResults) {
                console.log(`Remaining failures: ${result.testResults.totalFailed}`);
                for (const f of result.testResults.failed) {
                    console.log(`  • ${f.testName}: ${f.error.slice(0, 200)}`);
                }
            }
        }
    } catch (err) {
        console.error("\n❗ Pipeline error:", err);
    } finally {
        await destroySandbox();
    }
}

// ─── Readline helper ────────────────────────────────────────────────────────

async function askUser(prompt: string): Promise<string> {
    const rl = readline.createInterface({ input, output });
    const answer = await rl.question(prompt);
    rl.close();
    return answer;
}

// Run
main().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
});
