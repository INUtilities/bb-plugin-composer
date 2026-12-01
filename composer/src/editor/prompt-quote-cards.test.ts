// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { expect, it } from "vitest";
import type { ComposerMention } from "@get-bb/plugin-sdk/app";
import { promptEditorExtensions } from "./prompt-editor-extensions";
import { promptEditorContentFromValue, promptEditorValueFromDoc } from "./prompt-editor-serialization";
import { promptQuoteCards, PromptQuoteCardsExtension } from "./prompt-quote-cards";

// 코드 인용 한 건을 원래 초안 형식으로 만든 편집기를 연다.
function createEditor(body: string) {
  const label = "> saved selection";
  const prefix = body ? `${body}\n` : "";
  const text = prefix + label;
  const mention: ComposerMention = {
    kind: "plugin", pluginId: "codes", provider: "composer-quote-v1", id: "code-quote-1",
    label, from: prefix.length, to: text.length,
  };
  return createDraftEditor(text, [mention]);
}

// 열기 직전의 초안을 되돌리기 이력에 추가하지 않고 편집기를 만든다.
function createDraftEditor(text: string, mentions: ComposerMention[]) {
  return new Editor({
    extensions: [...promptEditorExtensions({ getPlaceholder: () => "" }), PromptQuoteCardsExtension],
    content: promptEditorContentFromValue({ text, mentions }),
  });
}

// 일반 입력에서 전체 선택을 바꾸고 되돌려도 별도로 추가한 카드는 유지한다.
it("keeps the quote when the whole reply is replaced, including undo", () => {
  const editor = createEditor("first reply");
  try {
    editor.commands.selectAll();
    editor.commands.insertContent("> second reply");
    expect(promptEditorValueFromDoc(editor.state.doc)).toMatchObject({
      text: "> second reply\n> saved selection",
      mentions: [{ id: "code-quote-1" }],
    });
    editor.commands.undo();
    expect(promptEditorValueFromDoc(editor.state.doc)).toMatchObject({
      text: "first reply\n> saved selection",
      mentions: [{ id: "code-quote-1" }],
    });
    const rehydrated = promptEditorContentFromValue(promptEditorValueFromDoc(editor.state.doc));
    editor.commands.selectAll();
    editor.commands.insertContent(rehydrated.content ?? []);
    expect(promptEditorValueFromDoc(editor.state.doc).mentions).toHaveLength(1);
    editor.commands.selectAll();
    editor.commands.setContent(promptEditorContentFromValue({ text: "", mentions: [] }), { emitUpdate: false });
    expect(promptEditorValueFromDoc(editor.state.doc)).toEqual({ text: "", mentions: [] });
  } finally {
    editor.destroy();
  }
});

// 인용 카드만 남은 초안에도 > 기호를 사용해 답장을 쓸 수 있다.
it("keeps a literal greater-than reply next to a quote-only draft", () => {
  const editor = createEditor("");
  try {
    editor.chain().setTextSelection(1).insertContent("> 100이면 알려줘").run();
    const draft = promptEditorValueFromDoc(editor.state.doc);
    expect(draft.text).toContain("> 100이면 알려줘");
    expect(draft.mentions).toMatchObject([{ id: "code-quote-1" }]);
    expect(editor.getHTML()).not.toContain("<blockquote");
  } finally {
    editor.destroy();
  }
});

// 편집기 키보드 삭제가 숨겨진 인용을 대상으로 삼지 않는지 확인한다.
it.each(["Backspace", "Delete"] as const)("keeps the card on %s beside a hidden quote", key => {
  const editor = createEditor("my reply");
  try {
    const bodyEnd = 1 + "my reply".length;
    const quoteEnd = editor.state.doc.content.size - 1;
    editor.commands.setTextSelection(key === "Backspace" ? quoteEnd : bodyEnd);
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    expect(promptEditorValueFromDoc(editor.state.doc)).toMatchObject({
      text: "my reply\n> saved selection", mentions: [{ id: "code-quote-1" }],
    });
    expect(editor.state.selection.from).toBe(key === "Backspace" ? bodyEnd : quoteEnd);
  } finally {
    editor.destroy();
  }
});

// 본문 부분 선택으로 인용을 건너편까지 지워도 인용 순서는 보존한다.
it("keeps earlier quotes before later ones when a body range crosses a card", () => {
  const labels = ["first quote", "second quote"];
  const text = `left\n${labels[0]}\nmiddle\n${labels[1]}\nright`;
  const mentions: ComposerMention[] = labels.map(label => ({
    kind: "plugin", pluginId: "codes", provider: "composer-quote-v1", id: label, label,
    from: text.indexOf(label), to: text.indexOf(label) + label.length,
  }));
  const editor = createDraftEditor(text, mentions);
  try {
    const first = promptQuoteCards(editor.state.doc)[0]!;
    editor.commands.setTextSelection({ from: first.from - 1, to: first.from + 4 });
    editor.commands.insertContent("changed");
    const draft = promptEditorValueFromDoc(editor.state.doc);
    expect(draft.mentions.map(mention => mention.label)).toEqual(labels);
    expect(draft.text).toContain("changed");
    expect(draft.text).toContain("right");
    editor.commands.undo();
    expect(promptEditorValueFromDoc(editor.state.doc)).toEqual({ text, mentions });
  } finally {
    editor.destroy();
  }
});
