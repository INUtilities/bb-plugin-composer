export { thirdPartyComposerNotices } from "./composer/notices";
export { thirdPartyChatUiNotice } from "./lib/chat-ui-notice";
import { definePluginApp, type PluginMessageActionContext } from "@get-bb/plugin-sdk/app";
import { useInsertionEffect } from "react";
import { FluidComposer } from "./composer/FluidComposer";
import { DeviceChromeBridge } from "./lib/device-chrome";
import { useDeviceChrome } from "./lib/use-device";
import { injectFluidComposer } from "./lib/fluid-composer";
import { EXPLICIT_QUOTE_PROVIDER } from "./lib/explicit-quotes";

// 자식이 첫 높이를 재기 전에 스타일을 준비하고 선택된 컴포저 수명에만 연결한다.
export function Composer() {
  const chrome = useDeviceChrome();
  useInsertionEffect(() => injectFluidComposer(document), []);
  return <><DeviceChromeBridge chrome={chrome} /><FluidComposer device={chrome.device} /></>;
}

// 선택한 메시지 원문을 먼저 저장하고 대상 초안에 인용 카드를 추가한다.
async function addChatQuote({ composer, selectedText, message }: PluginMessageActionContext) {
  const text = selectedText ?? message.text;
  const firstLine = text.split("\n").find(line => line.trim().length > 0)?.trim();
  if (!composer || !firstLine) return;
  const characters = Array.from(firstLine);
  const label = characters.length > 60 ? `${characters.slice(0, 59).join("")}…` : firstLine;
  const response = await fetch("/api/v1/plugins/composer/rpc/saveComposerQuote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) throw new Error("인용을 저장하지 못했습니다.");
  const { savedQuoteResponse } = await import("./lib/explicit-quote-schemas");
  const { result } = savedQuoteResponse.parse(await response.json());
  composer.insert([{ provider: EXPLICIT_QUOTE_PROVIDER, id: result.id, label }], { at: "end", block: true });
  composer.focus();
}

// 독립 컴포저와 타임라인의 명시적 인용 메뉴를 등록한다.
export default definePluginApp(function registerComposer(app) {
  app.slots.experimental_composer({
    id: "composer",
    title: "Composer · Fluid Squircle",
    description: "Fluid 입력·옵션·음성 UI와 스쿼클을 쓰는 독립 컴포저",
    component: Composer,
  });
  app.slots.messageAction({
    id: "add-quote-card",
    title: "인용 카드 추가",
    icon: "Quote",
    run: addChatQuote,
  });
});
