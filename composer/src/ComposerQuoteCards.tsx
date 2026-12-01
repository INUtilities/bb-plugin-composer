import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useSdk } from "@get-bb/plugin-sdk/app";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import type { Device } from "../../lib/device";
import { readComposerQuoteOutput } from "../../lib/explicit-quotes";
import { Icon } from "../components/ui/icon";
import { ResponsiveDrawerShell } from "../components/ui/responsive-overlay";
import { promptQuoteCards, promptQuoteRemoval, promptQuoteRemovalKey, type PromptQuoteCard } from "./editor/prompt-quote-cards";
import "./composer-quote-cards.css";

type QuoteDetail = { phase: "loading" } | { phase: "ready"; text: string } | { phase: "unavailable" };

// 열린 카드의 원문을 등록한 플러그인에서 읽어 그대로 표시한다.
function ComposerQuoteDetail({ card }: { card: PromptQuoteCard }) {
  const sdk = useSdk();
  const { id, pluginId } = card.mention;
  const [detail, setDetail] = useState<QuoteDetail>({ phase: "loading" });

  // 카드를 닫거나 다른 카드를 열면 이전 조회를 정리한다.
  useEffect(() => {
    const controller = new AbortController();
    void sdk.plugins.callRpc({
      pluginId,
      method: card.method,
      input: { id },
      outputSchema: readComposerQuoteOutput,
      signal: controller.signal,
    }).then(({ text }) => {
      if (controller.signal.aborted) return;
      setDetail(text === null ? { phase: "unavailable" } : { phase: "ready", text });
    }).catch(() => {
      if (!controller.signal.aborted) setDetail({ phase: "unavailable" });
    });
    return () => controller.abort();
  }, [sdk, pluginId, card.method, id]);

  return (
    <div data-promptbox-quote-detail="" role="region" aria-label={`Quote preview: ${card.label}`} tabIndex={0}>
      {detail.phase === "ready" ? <pre>{detail.text}</pre> : (
        <span role="status">{detail.phase === "loading" ? "Loading quote…" : "Could not load quote."}</span>
      )}
    </div>
  );
}

// 편집 문서의 인용을 입력 위 카드로 투영한다.
export function ComposerQuoteCards({ editor, locked, device }: { editor: Editor | null; locked: boolean; device: Device }) {
  // 입력 동작과 호스트 초안 교체를 같은 문서 변경으로 관찰한다.
  const subscribe = useCallback((listener: () => void) => {
    editor?.on("transaction", listener);
    return () => { editor?.off("transaction", listener); };
  }, [editor]);
  const readCards = useMemo(() => {
    let previous: readonly PromptQuoteCard[] = [];
    // 다른 문장을 입력할 때 같은 인용 카드 목록을 재사용한다.
    return () => {
      const next = editor ? promptQuoteCards(editor.state.doc) : [];
      if (next.length !== previous.length || next.some((card, index) => card.from !== previous[index]?.from || card.node !== previous[index]?.node)) {
        previous = next;
      }
      return previous;
    };
  }, [editor]);
  const cards = useSyncExternalStore(subscribe, readCards, readCards);
  const [expandedNode, setExpandedNode] = useState<ProseMirrorNode | null>(null);
  const expanded = cards.find(card => card.node === expandedNode);
  if (!editor || cards.length === 0) return null;

  // 카드에 표시된 인용만 편집 이력에 남는 거래로 삭제한다.
  const remove = (card: PromptQuoteCard) => {
    if (locked || editor.isDestroyed || !editor.isEditable || editor.state.doc.nodeAt(card.from) !== card.node) return;
    const { from, to } = promptQuoteRemoval(editor.state.doc, card);
    editor.view.dispatch(editor.state.tr.delete(from, to).setMeta(promptQuoteRemovalKey, true));
    editor.commands.focus("end");
  };

  // 한 번에 카드 하나의 원문을 연다.
  const toggleDetail = (card: PromptQuoteCard) => {
    setExpandedNode(current => current === card.node ? null : card.node);
  };

  // 드로어를 닫으면 원문 조회와 카드의 열림 상태를 함께 정리한다.
  const onDrawerOpenChange = (open: boolean) => {
    if (!open) setExpandedNode(null);
  };
  const detail = expanded && <ComposerQuoteDetail key={`${expanded.mention.pluginId}:${expanded.method}:${expanded.mention.id}`} card={expanded} />;

  return (
    <>
      <ul data-promptbox-quote-cards="" aria-label="Quotes">
        {cards.map(card => (
          <li key={`${card.from}:${card.mention.id}`}>
            <button
              type="button"
              data-promptbox-quote-card-preview=""
              aria-label={`Open quote: ${card.label}`}
              title={card.label}
              disabled={locked}
              aria-expanded={expandedNode === card.node}
              aria-haspopup={device === "phone" ? "dialog" : undefined}
              onClick={() => toggleDetail(card)}
            >
              <span data-promptbox-quote-card-icon="" aria-hidden="true">
                <span data-icon-root=""><Icon name={card.mention.icon ?? "Quote"} className="size-3.5" /></span>
              </span>
              <span data-promptbox-quote-card-label="">
                <span>{card.label}</span>
                <span>Quote</span>
              </span>
            </button>
            <button type="button" data-promptbox-quote-card-remove="" aria-label={`Remove quote: ${card.label}`} disabled={locked} onClick={() => remove(card)}>
              <Icon name="X" className="size-3" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {device === "phone" ? (
        <ResponsiveDrawerShell
          open={Boolean(expanded)}
          srLabel={expanded ? `Quote preview: ${expanded.label}` : "Quote preview"}
          contentClassName="composer-quote-preview-drawer"
          onOpenChange={onDrawerOpenChange}
        >
          {expanded && (
            <div data-promptbox-quote-drawer-heading="">
              <span>{expanded.label}</span>
              <button type="button" aria-label="Close quote" onClick={() => onDrawerOpenChange(false)}>
                <Icon name="X" className="size-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {detail}
        </ResponsiveDrawerShell>
      ) : detail}
    </>
  );
}
