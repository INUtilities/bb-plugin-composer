import type { BbPluginApi, PluginMentionProviderRegistration } from "@get-bb/plugin-sdk";
import { expect, it, vi } from "vitest";
import registerComposerServer from "../server";
import { saveComposerQuoteOutput } from "../lib/explicit-quote-schemas";

type QuoteHandlers = {
  saveComposerQuote(input: { text: string }): Promise<unknown>;
  readComposerQuote(input: { id: string }): Promise<unknown>;
};

// 실제 등록 함수에 같은 메모리 저장소를 전달해 서버 다시 읽기를 재현한다.
function loadPlugin(storage: Map<string, string>) {
  const register = vi.fn<(contract: unknown, handlers: QuoteHandlers) => void>();
  const registerMentionProvider = vi.fn<(provider: PluginMentionProviderRegistration) => void>();
  registerComposerServer({
    settings: { define: vi.fn() },
    rpc: { register },
    ui: { registerMentionProvider },
    storage: { kv: storage },
  } as unknown as BbPluginApi);
  return { handlers: register.mock.calls[0]![1], provider: registerMentionProvider.mock.calls[0]![0] };
}

// 플러그인을 다시 읽은 뒤에도 미리보기와 모델 전송에 같은 원문을 제공하는지 확인한다.
it("resolves the saved original for preview and sending after reload", async () => {
  const storage = new Map<string, string>();
  const initial = loadPlugin(storage);
  const text = "  > selection with whitespace\n다음 줄\n";
  const saved = saveComposerQuoteOutput.parse(await initial.handlers.saveComposerQuote({ text }));
  const reloaded = loadPlugin(storage);
  expect(reloaded.provider.id).toBe("composer-quote-v1");
  expect(await reloaded.provider.resolve(saved.id)).toEqual({ context: text });
  expect(await reloaded.handlers.readComposerQuote(saved)).toEqual({ text });
});
