import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { EXPLICIT_QUOTE_PROVIDER } from "./lib/explicit-quotes";
import { readComposerQuoteOutput, saveComposerQuoteOutput } from "./lib/explicit-quote-schemas";

// 컴포저 설정과 채팅에서 선택한 인용 원문을 등록한다.
export default function registerComposerServer(bb: BbPluginApi) {
  bb.settings.define({
    experimentalSlotPicker: {
      type: "boolean",
      label: "06 슬롯 실험 사용",
      default: false,
    },
  });

  // 카드와 전송 요청은 같은 저장 원문을 읽는다.
  async function readQuote(id: string) {
    const text = await bb.storage.kv.get<string>(`composer-quote:${id}`);
    return typeof text === "string" ? text : null;
  }

  bb.rpc.register({
    saveComposerQuote: {
      input: z.object({ text: z.string().refine(text => /\S/u.test(text)) }),
      output: saveComposerQuoteOutput,
    },
    readComposerQuote: {
      input: z.object({ id: z.uuid() }),
      output: readComposerQuoteOutput,
    },
  }, {
    // 초안을 갱신하기 전에 원문을 보존한다.
    async saveComposerQuote({ text }) {
      const id = randomUUID();
      await bb.storage.kv.set(`composer-quote:${id}`, text);
      return { id };
    },
    // 카드가 열릴 때 선택한 원문을 가져온다.
    async readComposerQuote({ id }) {
      return { text: await readQuote(id) };
    },
  });

  bb.ui.registerMentionProvider({
    id: EXPLICIT_QUOTE_PROVIDER,
    label: "인용",
    triggers: ["~"],
    // 저장한 인용은 일반 멘션 검색에서 제안하지 않는다.
    search() { return []; },
    // BB가 메시지를 전송할 때 인용 원문을 모델 문맥으로 제공한다.
    async resolve(id) {
      const context = await readQuote(id);
      if (context === null) throw new Error("인용 내용을 찾지 못했습니다.");
      return { context };
    },
  });
}
