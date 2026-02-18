import { interrupt } from "@langchain/langgraph";
import type { PipelineState } from "./state.js";

/**
 * Requirements-approval breakpoint.
 * Pauses the graph after PM generates a spec, presenting it for human review.
 * Returns the (possibly modified) human feedback string.
 */
export function requirementsBreakpoint(state: PipelineState): string | null {
    console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("📋 HUMAN-IN-THE-LOOP: Requirements Approval");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log(JSON.stringify(state.projectSpec, null, 2));
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

    // interrupt() suspends graph execution and emits to the caller.
    // The caller (CLI) will collect human input and resume with Command.
    const feedback = interrupt({
        type: "requirements_approval",
        question:
            "Review the project specification above. Type 'approve' to proceed, or provide feedback to revise.",
        spec: state.projectSpec,
    });

    return typeof feedback === "string" ? feedback : null;
}

/**
 * Deployment-approval breakpoint.
 * Pauses the graph after QA passes all tests, presenting code for human review.
 */
export function deploymentBreakpoint(state: PipelineState): string | null {
    console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("🚀 HUMAN-IN-THE-LOOP: Deployment Approval");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

    const files = Object.keys(state.codeArtifacts);
    console.log(`Generated ${files.length} file(s):`);
    for (const f of files) {
        console.log(`  📄 ${f}`);
    }

    console.log(
        `\nTest results: ${state.testResults?.totalPassed ?? 0} passed, ${state.testResults?.totalFailed ?? 0} failed`
    );
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

    const feedback = interrupt({
        type: "deployment_approval",
        question:
            "Review the generated files. Type 'approve' to finalise, or provide feedback.",
        files,
    });

    return typeof feedback === "string" ? feedback : null;
}
