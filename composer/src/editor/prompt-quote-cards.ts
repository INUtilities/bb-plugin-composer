import { Extension } from "@tiptap/core";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { quoteReadMethod, type QuoteMention } from "../../../lib/explicit-quotes";
import { parsePromptEditorMentionAttrs } from "./prompt-editor-serialization";

export type PromptQuoteCard = {
  from: number;
  node: ProseMirrorNode;
  label: string;
  mention: QuoteMention;
  method: NonNullable<ReturnType<typeof quoteReadMethod>>;
};

const quotesByBlock = new WeakMap<ProseMirrorNode, readonly PromptQuoteCard[]>();
const quotesByDocument = new WeakMap<ProseMirrorNode, readonly PromptQuoteCard[]>();
export const promptQuoteRemovalKey = new PluginKey("promptQuoteRemoval");

// 편집되지 않은 문단에서는 문단 내부의 인용 위치를 재사용한다.
function quotesInBlock(block: ProseMirrorNode): readonly PromptQuoteCard[] {
  const cached = quotesByBlock.get(block);
  if (cached) return cached;
  const cards: PromptQuoteCard[] = [];
  block.descendants((node, offset) => {
    if (node.type.name !== "mention") return;
    const mention = parsePromptEditorMentionAttrs(node.attrs)?.mention;
    if (mention?.kind !== "plugin") return;
    const method = quoteReadMethod(mention);
    if (method) cards.push({ from: offset + 1, node, label: mention.label, mention, method });
  });
  quotesByBlock.set(block, cards);
  return cards;
}

// 문단 앞에서 일어난 편집을 현재 인용 위치에 반영한다.
export function promptQuoteCards(doc: ProseMirrorNode): readonly PromptQuoteCard[] {
  const cached = quotesByDocument.get(doc);
  if (cached) return cached;
  const cards: PromptQuoteCard[] = [];
  doc.forEach((block, offset) => {
    for (const card of quotesInBlock(block)) {
      cards.push(offset === 0 ? card : { ...card, from: offset + card.from });
    }
  });
  quotesByDocument.set(doc, cards);
  return cards;
}

type QuoteRange = { from: number; to: number };
type DraftLine = {
  quotePositions: number[];
  hasBody: boolean;
  spaces: { node: ProseMirrorNode; from: number }[];
};
type QuoteLayout = { spacing: Decoration[]; removals: Map<number, QuoteRange> };

const quoteLayoutByDocument = new WeakMap<ProseMirrorNode, QuoteLayout>();

// 카드만 남은 줄의 구분을 화면에서 접고 전송 원문은 보존한다.
function quoteCardLayout(doc: ProseMirrorNode, cards: readonly PromptQuoteCard[]): QuoteLayout {
  const cached = quoteLayoutByDocument.get(doc);
  if (cached) return cached;
  const paragraphs = new Map<number, Set<number>>();
  for (const { from } of cards) {
    const position = doc.resolve(from);
    if (position.depth !== 1 || position.parent.type.name !== "paragraph") continue;
    const start = position.before();
    let mentions = paragraphs.get(start);
    if (!mentions) paragraphs.set(start, mentions = new Set());
    mentions.add(from);
  }
  const spacing: Decoration[] = [];
  const removals = new Map<number, QuoteRange>();
  const hidden = { "data-promptbox-quote-source": "spacing" };
  // 마지막 카드와 함께만 지울 수 있는 연결 구분을 그 카드에 붙인다.
  const hide = ({ node, from }: DraftLine["spaces"][number], onlyQuote?: number) => {
    const to = from + node.nodeSize;
    spacing.push(node.isText ? Decoration.inline(from, to, hidden) : Decoration.node(from, to, hidden));
    if (onlyQuote === undefined) return;
    const span = removals.get(onlyQuote);
    removals.set(onlyQuote, { from: Math.min(from, span?.from ?? from), to: Math.max(to, span?.to ?? to) });
  };
  for (const [position, mentionPositions] of paragraphs) {
    const paragraph = doc.nodeAt(position)!;
    const lines: DraftLine[] = [];
    let line: DraftLine = { quotePositions: [], hasBody: false, spaces: [] };
    paragraph.forEach((node, offset) => {
      const from = position + offset + 1;
      if (mentionPositions.has(from)) {
        line.quotePositions.push(from);
      } else if (node.type.name === "hardBreak") {
        line.spaces.push({ node, from });
        lines.push(line);
        line = { quotePositions: [], hasBody: false, spaces: [] };
      } else if (node.isText && !node.text?.trim()) {
        line.spaces.push({ node, from });
      } else {
        line.hasBody = true;
      }
    });
    lines.push(line);
    for (let first = 0; first < lines.length;) {
      if (lines[first]!.hasBody) { first++; continue; }
      let end = first;
      while (end < lines.length && !lines[end]!.hasBody) end++;
      const group = lines.slice(first, end);
      const quotes = group.flatMap(item => item.quotePositions);
      if (quotes.length > 0) {
        const onlyQuote = quotes.length === 1 ? quotes[0] : undefined;
        for (const item of group) for (const space of item.spaces) hide(space, onlyQuote);
        if (end === lines.length && first > 0) {
          const precedingBreak = lines[first - 1]!.spaces.at(-1);
          if (precedingBreak?.node.type.name === "hardBreak") hide(precedingBreak, onlyQuote);
        }
      }
      first = end;
    }
  }
  const layout = { spacing, removals };
  quoteLayoutByDocument.set(doc, layout);
  return layout;
}

// 삭제하는 카드에만 속한 공백은 같이 지워 빈 입력 줄을 남기지 않는다.
export function promptQuoteRemoval(doc: ProseMirrorNode, card: PromptQuoteCard): QuoteRange {
  const spaces = quoteCardLayout(doc, promptQuoteCards(doc)).removals.get(card.from);
  const to = card.from + card.node.nodeSize;
  return { from: Math.min(card.from, spaces?.from ?? card.from), to: Math.max(to, spaces?.to ?? to) };
}
const decorationsByDocument = new WeakMap<ProseMirrorNode, DecorationSet>();

// 인용 카드를 표시하는 동안 편집기 안의 저장용 멘션만 숨긴다.
function quoteCardDecorations(doc: ProseMirrorNode) {
  const cards = promptQuoteCards(doc);
  if (cards.length === 0) return DecorationSet.empty;
  const cached = decorationsByDocument.get(doc);
  if (cached) return cached;
  const decorations = cards.map(({ node, from }) => Decoration.node(from, from + node.nodeSize, {
    "data-promptbox-quote-source": "mention",
  }));
  const result = DecorationSet.create(doc, [...decorations, ...quoteCardLayout(doc, cards).spacing]);
  decorationsByDocument.set(doc, result);
  return result;
}

// 다시 구문 분석한 인용도 같은 원문 참조로 비교한다.
function quoteIdentity({ mention: { pluginId, provider, id } }: PromptQuoteCard) {
  return JSON.stringify([pluginId, provider, id]);
}

// 본문 편집에서 지워진 카드는 같은 문서 위치에 복원한다.
function retainQuotesAfterEditing(transactions: readonly Transaction[], before: EditorState, after: EditorState) {
  if (!transactions.some(transaction => transaction.docChanged) || transactions.some(transaction =>
    transaction.getMeta(promptQuoteRemovalKey) || transaction.getMeta("preventUpdate") || isHistoryTransaction(transaction)
  )) return null;
  const { doc, selection } = before;
  const existing = promptQuoteCards(doc);
  if (existing.length === 0) return null;
  const current = new Map<string, number>();
  for (const card of promptQuoteCards(after.doc)) {
    const key = quoteIdentity(card);
    current.set(key, (current.get(key) ?? 0) + 1);
  }
  const removed = existing.filter(card => {
    const key = quoteIdentity(card);
    const count = current.get(key) ?? 0;
    if (count === 0) return true;
    current.set(key, count - 1);
    return false;
  });
  if (!removed.length) return null;
  const { paragraph, hardBreak } = after.schema.nodes;
  if (!paragraph || !hardBreak) return null;
  if (selection.empty || selection.from > Selection.atStart(doc).from || selection.to < Selection.atEnd(doc).to) {
    const map = new Mapping();
    for (const transaction of transactions) map.appendMapping(transaction.mapping);
    const restored = after.tr;
    for (const card of removed) {
      const at = restored.mapping.map(map.map(card.from));
      restored.insert(at, restored.doc.resolve(at).parent.inlineContent ? card.node : paragraph.create(null, card.node));
    }
    return restored;
  }
  const quoteNodes = removed.flatMap(({ node }, index) => index === 0 ? [node] : [hardBreak.create(), node]);
  const { lastChild } = after.doc;
  const editEnd = after.doc.content.size - 1;
  if (lastChild?.type === paragraph && lastChild.content.size === 0) return after.tr.insert(editEnd, quoteNodes);
  return after.tr.insert(after.doc.content.size, paragraph.create(null, quoteNodes));
}

// 삭제 키는 숨은 카드와 구분자를 건너뛴 위치에서 기본 편집 동작을 실행한다.
function skipHiddenQuoteOnDelete(view: EditorView, event: KeyboardEvent) {
  if ((event.key !== "Backspace" && event.key !== "Delete") || event.isComposing || !view.state.selection.empty) return false;
  const { doc, selection, tr } = view.state;
  const hidden = quoteCardDecorations(doc);
  const backward = event.key === "Backspace";
  let caret = selection.head;
  for (;;) {
    const neighbor = hidden.find(caret, caret).find(span => backward ? span.from < caret : span.to > caret);
    if (!neighbor) break;
    caret = backward ? neighbor.from : neighbor.to;
  }
  if (caret !== selection.head) view.dispatch(tr.setSelection(TextSelection.create(doc, caret)));
  return false;
}

export const PromptQuoteCardsExtension = Extension.create({
  name: "promptQuoteCards",
  priority: 110,
  // 카드가 나타나도 인용 노드와 편집 이력은 ProseMirror 문서에 둔다.
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction: retainQuotesAfterEditing,
      props: {
        handleKeyDown: skipHiddenQuoteOnDelete,
        // 렌더러에는 현재 문서의 인용 표시 속성을 전달한다.
        decorations({ doc }) {
          return quoteCardDecorations(doc);
        },
      },
    })];
  },
});
