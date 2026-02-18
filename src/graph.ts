import { StateGraph, START, END, MemorySaver } from "@langchain/langgraph";
import { AIMessage } from "@langchain/core/messages";
import { PipelineAnnotation, type PipelineState } from "./state.js";
import { productManagerNode } from "./agents/productManager.js";
import { developerNode } from "./agents/developer.js";
import { qaNode } from "./agents/qa.js";
import { requirementsBreakpoint, deploymentBreakpoint } from "./hitl.js";

// ─── Wrapper nodes (integrate HITL breakpoints) ────────────────────────────

/**
 * PM node with requirements-approval breakpoint.
 */
async function pmNodeWithHITL(
    state: PipelineState
): Promise<Partial<PipelineState>> {
    const pmResult = await productManagerNode(state);

    // Temporarily apply the result to inspect with breakpoint
    const updatedState = { ...state, ...pmResult };
    const feedback = requirementsBreakpoint(updatedState);

    if (feedback && feedback.toLowerCase() !== "approve") {
        // Human wants revisions — feed back to PM on next invocation
        return {
            ...pmResult,
            currentStatus: "planning",
            humanFeedback: feedback,
        };
    }

    return pmResult;
}

/**
 * Deployment gate node — only reached after QA passes.
 */
async function deploymentGateNode(
    state: PipelineState
): Promise<Partial<PipelineState>> {
    const feedback = deploymentBreakpoint(state);

    if (feedback && feedback.toLowerCase() !== "approve") {
        return {
            humanFeedback: feedback,
            currentStatus: "developing",
            messages: [
                new AIMessage({
                    content: `[Deployment Gate] Human requested changes: ${feedback}`,
                    name: "System",
                }),
            ],
        };
    }

    return {
        currentStatus: "completed",
        messages: [
            new AIMessage({
                content: "[Deployment Gate] Human approved deployment. Pipeline complete.",
                name: "System",
            }),
        ],
    };
}

// ─── Conditional routing ────────────────────────────────────────────────────

/**
 * After PM: if human requested revisions, loop back to PM; otherwise go to Dev.
 */
function routeAfterPM(state: PipelineState): string {
    if (state.currentStatus === "planning") {
        console.log("🔄 [Router] Human requested PM revisions — looping back to PM");
        return "product_manager";
    }
    return "developer";
}

/**
 * After QA: determines whether to loop back to Developer, fail, or proceed.
 */
function routeAfterQA(state: PipelineState): string {
    if (state.testResults && state.testResults.totalFailed === 0) {
        console.log("✅ [Router] All tests passed — proceeding to deployment gate");
        return "deployment_gate";
    }

    if (state.iterationCount >= state.maxIterations) {
        console.log(
            `❌ [Router] Max iterations (${state.maxIterations}) reached — marking as failed`
        );
        return "failure_report";
    }

    console.log(
        `🔁 [Router] ${state.testResults?.totalFailed ?? "?"} tests failed — routing back to Developer (iteration ${state.iterationCount + 1}/${state.maxIterations})`
    );
    return "developer";
}

/**
 * After deployment gate: if human rejected, loop back to developer; else end.
 */
function routeAfterDeployment(state: PipelineState): string {
    if (state.currentStatus === "developing") {
        return "developer";
    }
    return "__end__";
}

// ─── Failure report node ────────────────────────────────────────────────────

async function failureReportNode(
    state: PipelineState
): Promise<Partial<PipelineState>> {
    console.log("\n❌ [Failure Report] Pipeline exhausted all iterations.");
    console.log(`   Last test results: ${state.testResults?.totalFailed ?? "?"} failures remain.`);

    return {
        currentStatus: "failed",
        messages: [
            new AIMessage({
                content: `[System] Pipeline FAILED after ${state.iterationCount} iterations. ${state.testResults?.totalFailed ?? 0} test(s) still failing. Manual intervention required.`,
                name: "System",
            }),
        ],
    };
}

// ─── Build the graph ────────────────────────────────────────────────────────

export function buildGraph() {
    const graph = new StateGraph(PipelineAnnotation)
        // Nodes
        .addNode("product_manager", pmNodeWithHITL)
        .addNode("developer", developerNode)
        .addNode("qa", qaNode)
        .addNode("deployment_gate", deploymentGateNode)
        .addNode("failure_report", failureReportNode)

        // Edges
        .addEdge(START, "product_manager")
        .addConditionalEdges("product_manager", routeAfterPM, [
            "product_manager",
            "developer",
        ])
        .addEdge("developer", "qa")
        .addConditionalEdges("qa", routeAfterQA, [
            "developer",
            "deployment_gate",
            "failure_report",
        ])
        .addConditionalEdges("deployment_gate", routeAfterDeployment, [
            "developer",
            "__end__",
        ])
        .addEdge("failure_report", END);

    const checkpointer = new MemorySaver();
    return graph.compile({ checkpointer });
}
