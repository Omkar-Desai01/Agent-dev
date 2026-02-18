import type { TestResults } from "../state.js";

/**
 * Compress raw test results into a concise debugging context.
 * Strips noisy npm lifecycle output and focuses on stack traces.
 */
export function compressTestResults(results: TestResults): string {
    const lines: string[] = [];

    if (results.totalFailed === 0) {
        return `All ${results.totalPassed} tests passed.`;
    }

    lines.push(`## Test Summary: ${results.totalPassed} passed, ${results.totalFailed} failed\n`);

    for (const failure of results.failed) {
        lines.push(`### FAIL: ${failure.testName}`);
        if (failure.file) lines.push(`File: ${failure.file}`);
        lines.push("```");
        // Keep only the first 40 lines of each error to avoid noise
        const errorLines = failure.error.split("\n").slice(0, 40);
        lines.push(errorLines.join("\n"));
        lines.push("```\n");
    }

    return lines.join("\n");
}

/**
 * Build a focused defect artifact that cross-references test failures
 * with the current code artifacts for targeted debugging.
 */
export function buildDefectArtifact(
    results: TestResults,
    codeArtifacts: Record<string, string>
): string {
    const sections: string[] = [];

    sections.push("# Defect Report\n");
    sections.push(compressTestResults(results));

    // Identify files mentioned in failures and include their source code
    const relevantFiles = new Set<string>();
    for (const failure of results.failed) {
        if (failure.file) {
            // Look for matching code artifact (partial path match)
            for (const artifactPath of Object.keys(codeArtifacts)) {
                if (artifactPath.includes(failure.file) || failure.file.includes(artifactPath)) {
                    relevantFiles.add(artifactPath);
                }
            }
        }
        // Also scan error message for file references
        const fileRefs = failure.error.match(/[\w/.-]+\.(ts|js|json|mjs|cjs)/g);
        if (fileRefs) {
            for (const ref of fileRefs) {
                for (const artifactPath of Object.keys(codeArtifacts)) {
                    if (artifactPath.includes(ref) || ref.includes(artifactPath)) {
                        relevantFiles.add(artifactPath);
                    }
                }
            }
        }
    }

    if (relevantFiles.size > 0) {
        sections.push("\n## Relevant Source Files\n");
        for (const filePath of relevantFiles) {
            sections.push(`### ${filePath}`);
            sections.push("```typescript");
            sections.push(codeArtifacts[filePath]!);
            sections.push("```\n");
        }
    }

    sections.push("\n## Instructions");
    sections.push(
        "Fix ONLY the files related to the failures above. Do not modify unrelated files. " +
        "Focus on the root cause indicated by the stack traces."
    );

    return sections.join("\n");
}
