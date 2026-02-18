import { google } from "@ai-sdk/google";

/**
 * Returns the configured Vercel AI SDK model instance.
 * Centralised here so every agent uses the same provider / model.
 */
export function getModel() {
    const modelName = process.env.MODEL_NAME ?? "gemini-2.0-flash";
    return google(modelName);
}
