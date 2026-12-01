import type { ExperimentalComposerMentionTarget } from "@get-bb/plugin-sdk/app";
import { z } from "zod";

export const EXPLICIT_QUOTE_PROVIDER = "composer-quote-v1";
export const readComposerQuoteOutput = z.object({ text: z.string().nullable() });
export const saveComposerQuoteOutput = z.object({ id: z.uuid() });

export type QuoteMention = Extract<ExperimentalComposerMentionTarget, { kind: "plugin" }>;

// 카드가 해석할 명시적 인용과 기존 Chat UI 인용만 식별한다.
export function quoteReadMethod(mention: QuoteMention) {
  if (mention.provider === EXPLICIT_QUOTE_PROVIDER) return "readComposerQuote";
  if (mention.pluginId === "bb-chat-ui" && mention.provider === "quote") return "readQuote";
  return null;
}
