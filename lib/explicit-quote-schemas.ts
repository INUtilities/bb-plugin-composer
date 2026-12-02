import { z } from "zod";

export const readComposerQuoteOutput = z.object({ text: z.string().nullable() });
export const saveComposerQuoteOutput = z.object({ id: z.uuid() });
export const savedQuoteResponse = z.object({ ok: z.literal(true), result: saveComposerQuoteOutput });
