import { generateText, streamText, type ModelMessage, type LanguageModel } from "ai";

type ProviderOptions = Record<string, Record<string, unknown>>;
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { env } from "@/lib/env";

const DEFAULT_MODELS: Record<string, string> = {
  google: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
  openrouter: "openai/gpt-4o-mini",
};

let _model: LanguageModel | undefined;
function getModel(): LanguageModel {
  if (_model) return _model;
  const provider = env.LLM_PROVIDER;
  const modelId = env.LLM_MODEL ?? DEFAULT_MODELS[provider];

  switch (provider) {
    case "openai": {
      if (!env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY required when LLM_PROVIDER=openai");
      _model = createOpenAI({ apiKey: env.OPENAI_API_KEY })(modelId);
      break;
    }
    case "openrouter": {
      if (!env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY required when LLM_PROVIDER=openrouter");
      _model = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY }).chat(modelId);
      break;
    }
    case "google":
    default: {
      _model = createGoogleGenerativeAI({ apiKey: env.GOOGLE_API_KEY })(modelId);
      break;
    }
  }
  return _model;
}

export interface ImagePart {
  mimeType: "image/png" | "image/jpeg";
  /** Base64-encoded image data (no data URL prefix). */
  data: string;
}

export interface LLMCallArgs {
  system?: string;
  prompt: string;
  /** Optional inline images appended to the user message. */
  images?: ImagePart[];
  /** Hint the model to return strict JSON. */
  json?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
}

function buildMessages(args: LLMCallArgs): ModelMessage[] {
  const userContent: Array<
    | { type: "text"; text: string }
    | { type: "image"; image: Uint8Array; mediaType: string }
  > = [{ type: "text", text: args.prompt }];

  for (const img of args.images ?? []) {
    userContent.push({
      type: "image",
      image: Buffer.from(img.data, "base64"),
      mediaType: img.mimeType,
    });
  }

  return [{ role: "user", content: userContent }];
}

export async function generateLLMText(args: LLMCallArgs): Promise<string> {
  const { text } = await generateText({
    model: getModel(),
    system: args.system,
    messages: buildMessages(args),
    maxOutputTokens: args.maxOutputTokens,
    temperature: args.temperature,
    ...(args.json ? { providerOptions: jsonProviderOptions() as never } : {}),
  });
  return text;
}

function jsonProviderOptions(): ProviderOptions {
  switch (env.LLM_PROVIDER) {
    case "google":
      return { google: { responseMimeType: "application/json" } };
    case "openai":
      return { openai: { responseFormat: { type: "json_object" } } };
    case "openrouter":
      return { openrouter: { responseFormat: { type: "json_object" } } };
    default:
      return {};
  }
}

export interface StreamMessage {
  role: "user" | "assistant";
  text: string;
}

export async function* streamLLMText(args: {
  system?: string;
  messages: StreamMessage[];
}): AsyncGenerator<string> {
  const result = streamText({
    model: getModel(),
    system: args.system,
    messages: args.messages.map((m) => ({ role: m.role, content: m.text })) as ModelMessage[],
  });
  for await (const delta of result.textStream) {
    if (delta) yield delta;
  }
}
