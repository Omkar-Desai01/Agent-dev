import { describe, it, expect } from "vitest";
import { compressTestResults, buildDefectArtifact } from "../context/compressor.js";
import type { TestResults } from "../state.js";

describe("compressTestResults", () => {
    it("returns a success message when all tests pass", () => {
        const results: TestResults = {
            passed: ["test1", "test2"],
            failed: [],
            stderr: "",
            stdout: "",
            totalPassed: 2,
            totalFailed: 0,
        };
        const output = compressTestResults(results);
        expect(output).toContain("All 2 tests passed");
    });

    it("produces a structured failure report for failing tests", () => {
        const results: TestResults = {
            passed: ["test1"],
            failed: [
                {
                    testName: "GET /health returns 200",
                    error: "Error: expected 200 received 500\n    at Object.<anonymous> (test.ts:10:5)",
                    file: "tests/health.test.ts",
                },
            ],
            stderr: "npm ERR! Test failed",
            stdout: "Tests: 1 failed, 1 passed",
            totalPassed: 1,
            totalFailed: 1,
        };
        const output = compressTestResults(results);
        expect(output).toContain("1 passed");
        expect(output).toContain("1 failed");
        expect(output).toContain("GET /health returns 200");
        expect(output).toContain("expected 200 received 500");
    });

    it("truncates very long error messages to 40 lines", () => {
        const longError = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
        const results: TestResults = {
            passed: [],
            failed: [{ testName: "bigFail", error: longError }],
            stderr: "",
            stdout: "",
            totalPassed: 0,
            totalFailed: 1,
        };
        const output = compressTestResults(results);
        const codeBlockContent = output.split("```")[1]!;
        const lines = codeBlockContent.trim().split("\n");
        expect(lines.length).toBeLessThanOrEqual(40);
    });
});

describe("buildDefectArtifact", () => {
    it("includes relevant source files from code artifacts", () => {
        const results: TestResults = {
            passed: [],
            failed: [
                {
                    testName: "auth test",
                    error: "Cannot read property of undefined",
                    file: "src/auth.ts",
                },
            ],
            stderr: "",
            stdout: "",
            totalPassed: 0,
            totalFailed: 1,
        };
        const codeArtifacts = {
            "/home/user/app/src/auth.ts": 'export function login() { return null; }',
            "/home/user/app/src/utils.ts": 'export const helper = () => {};',
        };

        const artifact = buildDefectArtifact(results, codeArtifacts);
        expect(artifact).toContain("Defect Report");
        expect(artifact).toContain("auth test");
        expect(artifact).toContain("login");
        // utils.ts should NOT be included since it's unrelated
        expect(artifact).not.toContain("helper");
    });

    it("includes fix-only instructions", () => {
        const results: TestResults = {
            passed: [],
            failed: [{ testName: "x", error: "fail" }],
            stderr: "",
            stdout: "",
            totalPassed: 0,
            totalFailed: 1,
        };
        const artifact = buildDefectArtifact(results, {});
        expect(artifact).toContain("Fix ONLY");
    });
});
