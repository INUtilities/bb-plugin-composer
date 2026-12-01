import { Extension, isNodeEmpty } from "@tiptap/core";
import { Blockquote } from "../../tiptap-blockquote/blockquote";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions/undo-redo";
import { TrailingNode } from "@tiptap/extensions/trailing-node";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { AnyExtension } from "@tiptap/react";
import {
  PromptDecorationExtension,
  type PromptDecorationExtensionOptions,
} from "./prompt-decoration-extension";
import { PromptMentionExtension } from "./prompt-mention-extension";

interface PromptEditorExtensionsOptions extends PromptDecorationExtensionOptions {
  getPlaceholder: () => string;
  getCompactPlaceholder?: () => string | undefined;
}

const PlainInputBlockquote = Blockquote.extend({
  // 클립보드의 HTML 인용은 읽고 직접 입력한 >에는 서식을 적용하지 않는다.
  addInputRules() { return []; },
});
// 안내 문구에 필요한 첫 문단만 확인해 긴 초안의 화면 좌표를 읽지 않는다.
function promptPlaceholder(
  getPlaceholder: PromptEditorExtensionsOptions["getPlaceholder"],
  getCompactPlaceholder: PromptEditorExtensionsOptions["getCompactPlaceholder"],
) {
  return Extension.create({
    name: "placeholder",
    // 편집 가능한 빈 문서의 첫 문단에 기존 안내 문구 속성을 붙인다.
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [new Plugin({
        props: {
          // 빈 첫 문단에만 열린 상태와 접힌 상태의 안내 문구를 적용한다.
          decorations({ doc, selection }) {
            const first = doc.firstChild;
            if (!editor.isEditable || !first || first.type.name !== "paragraph" ||
              first.content.size > 0 || selection.anchor >= first.nodeSize ||
              (doc.childCount > 1 && !isNodeEmpty(doc))) return null;
            const compactPlaceholder = getCompactPlaceholder?.();
            return DecorationSet.create(doc, [Decoration.node(0, first.nodeSize, {
              class: "is-empty is-editor-empty",
              "data-placeholder": getPlaceholder(),
              ...(compactPlaceholder === undefined ? {} : {
                style: `--promptbox-container-compact-placeholder:${JSON.stringify(compactPlaceholder)}`,
              }),
            })]);
          },
        },
      })];
    },
  });
}

// 일반 본문과 멘션을 처리하는 컴포저 편집 확장을 구성한다.
export function promptEditorExtensions({
  getPlaceholder,
  getCompactPlaceholder,
  getDecorationSources,
  onRuleError,
}: PromptEditorExtensionsOptions): AnyExtension[] {
  return [
    PlainInputBlockquote,
    Document,
    HardBreak,
    UndoRedo,
    Paragraph,
    Text,
    TrailingNode,
    promptPlaceholder(getPlaceholder, getCompactPlaceholder),
    PromptMentionExtension,
    PromptDecorationExtension.configure({
      ...(getDecorationSources !== undefined ? { getDecorationSources } : {}),
      ...(onRuleError !== undefined ? { onRuleError } : {}),
    }),
  ];
}
