import { describe, it, expect } from "vitest";
import {
    ProjectSpecSchema,
    TestResultSchema,
} from "../state.js";

// ─── Zod Schema Validation ──────────────────────────────────────────────────

describe("ProjectSpecSchema", () => {
    const validSpec = {
        projectName: "hello-app",
        summary: "A simple hello world Express server",
        techStack: {
            runtime: "Node.js",
            framework: "Express",
            testFramework: "Jest",
            additionalDeps: ["express"],
        },
        components: [
            {
                name: "Server",
                description: "Main Express server",
                filePath: "src/index.ts",
            },
        ],
        acceptanceCriteria: [
            {
                id: "AC-1",
                description: "GET /health returns 200",
                testStrategy: "integration test",
            },
        ],
        fileStructure: ["package.json", "src/index.ts", "tests/health.test.ts"],
    };

    it("accepts a valid project spec", () => {
        const result = ProjectSpecSchema.safeParse(validSpec);
        expect(result.success).toBe(true);
    });

    it("rejects a spec missing projectName", () => {
        const { projectName, ...rest } = validSpec;
        const result = ProjectSpecSchema.safeParse(rest);
        expect(result.success).toBe(false);
    });

    it("rejects a spec with invalid techStack", () => {
        const result = ProjectSpecSchema.safeParse({
            ...validSpec,
            techStack: { runtime: 123 }, // wrong type
        });
        expect(result.success).toBe(false);
    });
});

describe("TestResultSchema", () => {
    const validResult = {
        passed: ["test1", "test2"],
        failed: [
            {
                testName: "test3",
                error: "Expected 200 got 500",
                file: "tests/health.test.ts",
            },
        ],
        stderr: "",
        stdout: "Tests: 1 failed, 2 passed, 3 total",
        totalPassed: 2,
        totalFailed: 1,
    };

    it("accepts valid test results", () => {
        const result = TestResultSchema.safeParse(validResult);
        expect(result.success).toBe(true);
    });

    it("rejects test results with missing fields", () => {
        const result = TestResultSchema.safeParse({ passed: [] });
        expect(result.success).toBe(false);
    });
});

// ─── Code Artifacts Merge Reducer ───────────────────────────────────────────

describe("codeArtifacts merge reducer logic", () => {
    // Replicate the reducer behavior
    function mergeCodeArtifacts(
        existing: Record<string, string>,
        update: Record<string, string>
    ): Record<string, string> {
        return { ...existing, ...update };
    }

    it("merges new files without overwriting existing ones", () => {
        const existing = {
            "src/index.ts": 'console.log("hello");',
            "src/utils.ts": "export const x = 1;",
        };
        const update = {
            "src/routes.ts": "export default {};",
        };
        const result = mergeCodeArtifacts(existing, update);
        expect(result).toEqual({
            "src/index.ts": 'console.log("hello");',
            "src/utils.ts": "export const x = 1;",
            "src/routes.ts": "export default {};",
        });
    });

    it("overwrites a specific file when updated", () => {
        const existing = { "src/index.ts": "v1" };
        const update = { "src/index.ts": "v2" };
        const result = mergeCodeArtifacts(existing, update);
        expect(result["src/index.ts"]).toBe("v2");
    });

    it("handles empty updates gracefully", () => {
        const existing = { "src/a.ts": "a" };
        const result = mergeCodeArtifacts(existing, {});
        expect(result).toEqual(existing);
    });
});
