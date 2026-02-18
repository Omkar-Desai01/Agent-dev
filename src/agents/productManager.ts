import { generateObject } from "ai";
import { AIMessage } from "@langchain/core/messages";
import { getModel } from "../model.js";
import { ProjectSpecSchema, type PipelineState } from "../state.js";

const SYSTEM_PROMPT = `You are a world-class Product Manager and Technical Architect.

## Your Responsibilities
1. Analyse the user's request carefully.
2. Translate it into a precise, actionable technical specification.
3. Define every file that needs to be created, the tech stack, and the acceptance criteria.

## Rules
- Think step-by-step (Chain of Thought) before producing the specification.
- The generated application MUST be a Node.js project.
- Always include a test file with at least one meaningful test per acceptance criterion.
- Include a package.json in the file structure.
- Keep the scope realistic — generate a working MVP, not an over-engineered monolith.
- The test framework should be Jest unless the user requests otherwise.
- All source files should go under a /home/user/app directory structure.

## Output
Produce a structured JSON specification following the provided schema exactly.`;

/**
 * Product Manager node — transforms the raw user request into a
 * strongly-typed ProjectSpec using Vercel AI SDK generateObject.
 */
export async function productManagerNode(
    state: PipelineState
): Promise<Partial<PipelineState>> {
    console.log("\n🧑‍💼 [Product Manager] Generating project specification…");

    const userPrompt = state.humanFeedback
        ? `Original request: ${state.userRequest}\n\nHuman feedback on previous spec: ${state.humanFeedback}`
        : state.userRequest;

    const { object: spec } = await generateObject({
        model: getModel(),
        schema: ProjectSpecSchema,
        system: SYSTEM_PROMPT,
        prompt: userPrompt,
    });

    console.log(`🧑‍💼 [Product Manager] Spec generated: "${spec.projectName}" with ${spec.components.length} components`);

    return {
        projectSpec: spec,
        currentStatus: "developing",
        humanFeedback: null, // consumed
        messages: [
            new AIMessage({
                content: `[PM] Generated specification for "${spec.projectName}": ${spec.summary}. ${spec.components.length} components, ${spec.acceptanceCriteria.length} acceptance criteria.`,
                name: "ProductManager",
            }),
        ],
    };
}
