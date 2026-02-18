import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";
import { z } from "zod";

// ─── Zod Schemas (reusable for validation + generateObject) ────────────────

export const ComponentSchema = z.object({
    name: z.string().describe("Component or module name"),
    description: z.string().describe("What this component does"),
    filePath: z.string().describe("Relative path for this file, e.g. src/routes/auth.ts"),
});

export const AcceptanceCriterionSchema = z.object({
    id: z.string().describe("Short identifier, e.g. AC-1"),
    description: z.string().describe("What must be true for this criterion to pass"),
    testStrategy: z
        .string()
        .describe("How to verify: unit test, integration test, manual, etc."),
});

export const ProjectSpecSchema = z.object({
    projectName: z.string().describe("Machine-friendly project slug"),
    summary: z.string().describe("One-paragraph description of the application"),
    techStack: z.object({
        runtime: z.string().default("Node.js"),
        framework: z.string().describe("e.g. Express, Fastify, Hono"),
        testFramework: z.string().describe("e.g. Jest, Vitest"),
        additionalDeps: z.array(z.string()).describe("NPM packages needed"),
    }),
    components: z.array(ComponentSchema).describe("Files / modules to create"),
    acceptanceCriteria: z
        .array(AcceptanceCriterionSchema)
        .describe("List of acceptance criteria the QA agent will validate"),
    fileStructure: z
        .array(z.string())
        .describe("Flat list of file paths that should exist after generation"),
});

export type ProjectSpec = z.infer<typeof ProjectSpecSchema>;

export const TestResultSchema = z.object({
    passed: z.array(z.string()).describe("Names of passing test cases"),
    failed: z
        .array(
            z.object({
                testName: z.string(),
                error: z.string().describe("Error message or stack trace"),
                file: z.string().optional().describe("File where the failure originated"),
            })
        )
        .describe("Failing test details"),
    stderr: z.string().describe("Raw stderr output from the test runner"),
    stdout: z.string().describe("Raw stdout output from the test runner"),
    totalPassed: z.number(),
    totalFailed: z.number(),
});

export type TestResults = z.infer<typeof TestResultSchema>;

// ─── Reducer: merge code artifacts (filepath → source) without overwriting ──

function mergeCodeArtifacts(
    existing: Record<string, string>,
    update: Record<string, string>
): Record<string, string> {
    return { ...existing, ...update };
}

// ─── LangGraph State Annotation ─────────────────────────────────────────────

export const PipelineAnnotation = Annotation.Root({
    /** Full message history — append-only via built-in reducer */
    messages: Annotation<BaseMessage[]>({
        reducer: messagesStateReducer,
        default: () => [],
    }),

    /** User's original request text */
    userRequest: Annotation<string>({
        reducer: (_prev, next) => next,
        default: () => "",
    }),

    /** Structured spec produced by the Product Manager */
    projectSpec: Annotation<ProjectSpec | null>({
        reducer: (_prev, next) => next,
        default: () => null,
    }),

    /** Virtual filesystem: filepath → source code */
    codeArtifacts: Annotation<Record<string, string>>({
        reducer: mergeCodeArtifacts,
        default: () => ({}),
    }),

    /** Structured test results from the QA agent */
    testResults: Annotation<TestResults | null>({
        reducer: (_prev, next) => next,
        default: () => null,
    }),

    /** How many Dev↔QA iterations have executed */
    iterationCount: Annotation<number>({
        reducer: (_prev, next) => next,
        default: () => 0,
    }),

    /** Hard ceiling on Dev↔QA loops */
    maxIterations: Annotation<number>({
        reducer: (_prev, next) => next,
        default: () => 5,
    }),

    /** Pipeline phase indicator */
    currentStatus: Annotation<
        "planning" | "developing" | "testing" | "completed" | "failed"
    >({
        reducer: (_prev, next) => next,
        default: () => "planning" as const,
    }),

    /** Human feedback injected at HITL breakpoints */
    humanFeedback: Annotation<string | null>({
        reducer: (_prev, next) => next,
        default: () => null,
    }),
});

/** Convenience type for the full graph state */
export type PipelineState = typeof PipelineAnnotation.State;
