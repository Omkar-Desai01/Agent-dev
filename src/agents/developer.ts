import { generateText } from "ai";
import { AIMessage } from "@langchain/core/messages";
import { getModel } from "../model.js";
import type { PipelineState } from "../state.js";
import { sandboxTools } from "../sandbox/tools.js";
import { buildDefectArtifact } from "../context/compressor.js";

const SYSTEM_PROMPT_GENERATE = `You are a Senior Software Engineer with deep expertise in Node.js, TypeScript, and modern web development.

## Your Mission
Generate a complete, working Node.js application based on the provided project specification. Write every file needed for the application to run and pass its test suite.

## Rules
- Write files one at a time using the writeFile tool. The sandbox root is /home/user/app.
- Start by writing package.json, then source files, then test files.
- Use modern ES module syntax (import/export) where possible.
- Add proper error handling to all async code.
- Write clean, well-commented code following separation of concerns.
- After writing all files, run "cd /home/user/app && npm install" to install dependencies.
- Do NOT attempt to run the tests yourself — the QA agent will handle that.

## Output
After finishing, summarise what files you created and any important notes.`;

const SYSTEM_PROMPT_DEBUG = `You are a Senior Debugging Engineer. A previous version of the code has failing tests.

## Your Mission
Analyse the defect report below and fix ONLY the broken files. Do not rewrite unrelated code.

## Rules
- Use readFile to inspect the current state of files if needed.
- Use writeFile to overwrite only the files that need fixing.
- After writing fixes, run "cd /home/user/app && npm install" if you changed package.json.
- Do NOT run the tests — the QA agent will handle that.
- Be surgical: fix the root cause, not the symptoms.

## Output
Summarise exactly what you changed and why.`;

/**
 * Developer node — generates or fixes code inside the E2B sandbox.
 * On first invocation it creates files from the spec.
 * On subsequent invocations (bug-fix loop) it uses the defect artifact.
 */
export async function developerNode(
    state: PipelineState
): Promise<Partial<PipelineState>> {
    const isDebugging =
        state.testResults !== null && state.testResults.totalFailed > 0;

    if (isDebugging) {
        console.log(
            `\n👨‍💻 [Developer] Debugging iteration ${state.iterationCount + 1}/${state.maxIterations}…`
        );
    } else {
        console.log("\n👨‍💻 [Developer] Generating application code…");
    }

    // Build the user prompt
    let userPrompt: string;
    if (isDebugging) {
        const defect = buildDefectArtifact(state.testResults!, state.codeArtifacts);
        userPrompt = defect;
    } else {
        userPrompt = `## Project Specification\n\n${JSON.stringify(state.projectSpec, null, 2)}`;
    }

    const systemPrompt = isDebugging ? SYSTEM_PROMPT_DEBUG : SYSTEM_PROMPT_GENERATE;

    const result = await generateText({
        model: getModel(),
        system: systemPrompt,
        prompt: userPrompt,
        tools: sandboxTools,
        maxSteps: 30, // Allow up to 30 tool-call rounds
    });

    // Harvest written files from tool call results to update codeArtifacts
    const newArtifacts: Record<string, string> = {};
    for (const step of result.steps) {
        for (const tc of step.toolCalls) {
            if (tc.toolName === "writeFile") {
                const args = tc.args as { filePath: string; content: string };
                newArtifacts[args.filePath] = args.content;
            }
        }
    }

    const filesWritten = Object.keys(newArtifacts).length;
    console.log(
        `👨‍💻 [Developer] ${isDebugging ? "Fixed" : "Created"} ${filesWritten} file(s)`
    );

    return {
        codeArtifacts: newArtifacts,
        currentStatus: "testing",
        iterationCount: isDebugging ? state.iterationCount + 1 : state.iterationCount,
        messages: [
            new AIMessage({
                content: `[Dev] ${isDebugging ? "Bug-fix" : "Initial generation"}: wrote ${filesWritten} files. ${result.text.slice(0, 500)}`,
                name: "Developer",
            }),
        ],
    };
}
