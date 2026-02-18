import { tool } from "ai";
import { z } from "zod";
import { getSandbox } from "./manager.js";

/**
 * Vercel AI SDK tool definitions that wrap E2B sandbox primitives.
 * These are injected into the Developer and QA agent tool sets.
 */

export const writeFileTool = tool({
    description:
        "Write (or overwrite) a file inside the secure sandbox. Use this to create source code, config files, package.json, etc.",
    parameters: z.object({
        filePath: z
            .string()
            .describe("Absolute path inside the sandbox, e.g. /home/user/app/src/index.ts"),
        content: z.string().describe("Full file content to write"),
    }),
    execute: async ({ filePath, content }) => {
        const sandbox = await getSandbox();
        await sandbox.files.write(filePath, content);
        return `✓ Wrote ${content.length} bytes to ${filePath}`;
    },
});

export const readFileTool = tool({
    description:
        "Read the contents of a file inside the secure sandbox. Useful to inspect existing code before modifying it.",
    parameters: z.object({
        filePath: z
            .string()
            .describe("Absolute path inside the sandbox to read"),
    }),
    execute: async ({ filePath }) => {
        const sandbox = await getSandbox();
        const content = await sandbox.files.read(filePath);
        return content;
    },
});

export const listFilesTool = tool({
    description:
        "List files and directories at a given path inside the secure sandbox.",
    parameters: z.object({
        dirPath: z
            .string()
            .describe("Absolute directory path inside the sandbox, e.g. /home/user/app"),
    }),
    execute: async ({ dirPath }) => {
        const sandbox = await getSandbox();
        const entries = await sandbox.files.list(dirPath);
        return entries.map((e) => `${e.type === "dir" ? "📁" : "📄"} ${e.name}`).join("\n");
    },
});

export const runCommandTool = tool({
    description:
        "Execute a shell command inside the secure sandbox. Returns stdout, stderr, and exit code. Use for npm install, npm test, starting servers, curl, etc.",
    parameters: z.object({
        command: z.string().describe("Shell command to execute, e.g. 'npm install' or 'npm test'"),
        timeoutMs: z
            .number()
            .optional()
            .default(60_000)
            .describe("Timeout in milliseconds (default 60 s)"),
    }),
    execute: async ({ command, timeoutMs }) => {
        const sandbox = await getSandbox();
        const result = await sandbox.commands.run(command, { timeoutMs });
        return JSON.stringify(
            {
                exitCode: result.exitCode,
                stdout: result.stdout.slice(0, 8000), // cap to avoid token bloat
                stderr: result.stderr.slice(0, 4000),
            },
            null,
            2
        );
    },
});

/** All sandbox tools bundled for easy injection */
export const sandboxTools = {
    writeFile: writeFileTool,
    readFile: readFileTool,
    listFiles: listFilesTool,
    runCommand: runCommandTool,
};
