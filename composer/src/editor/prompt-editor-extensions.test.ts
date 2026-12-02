// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { expect, it } from "vitest";
import { promptEditorExtensions } from "./prompt-editor-extensions";

// 실제 편집기의 첫 문단에 표시되는 안내 문구를 읽는다.
function visiblePlaceholder(editor: Editor) {
  return editor.view.dom.querySelector("p.is-editor-empty:first-child")?.getAttribute("data-placeholder");
}

// 본문 편집과 잠금 전환에서 빈 편집기의 안내 문구를 검사한다.
it("shows the current placeholder only in the editable empty first paragraph", () => {
  let placeholder = "초안을 작성하세요";
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: promptEditorExtensions({ getPlaceholder: () => placeholder }),
  });
  try {
    expect(visiblePlaceholder(editor)).toBe(placeholder);

    editor.commands.setContent("<p></p><p>남은 내용</p>");
    editor.commands.setTextSelection(1);
    expect(visiblePlaceholder(editor)).toBeUndefined();

    editor.commands.setContent("<p></p><p></p>");
    editor.commands.setTextSelection(3);
    expect(visiblePlaceholder(editor)).toBeUndefined();
    editor.commands.setTextSelection(1);
    expect(visiblePlaceholder(editor)).toBe(placeholder);

    editor.setEditable(false);
    expect(visiblePlaceholder(editor)).toBeUndefined();
    placeholder = "새 안내 문구";
    editor.setEditable(true);
    expect(visiblePlaceholder(editor)).toBe(placeholder);
  } finally {
    editor.destroy();
  }
});
