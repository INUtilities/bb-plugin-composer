import * as z from "zod/mini";
import type { ComposerMention } from "@get-bb/plugin-sdk/app";
import type { JSONContent } from "@tiptap/react";
import {
  Fragment,
  Slice,
  type Node as ProseMirrorNode,
  type Schema,
} from "@tiptap/pm/model";
import type { Selection } from "@tiptap/pm/state";
import {
  compareMentions,
  mentionInRange,
  mentionTarget,
  mentionTargetSchema,
  shiftMention,
  type MentionTarget,
} from "./composer-mentions";

export interface PromptEditorValue {
  text: string;
  mentions: ComposerMention[];
}

export interface PromptEditorOffsetSegment {
  textFrom: number;
  textTo: number;
  docFrom: number;
  docTo: number;
  kind: "text" | "mention";
}

interface PromptEditorSerialization extends PromptEditorValue {
  offsetMapping: PromptEditorOffsetSegment[];
}

interface PromptEditorContentValue {
  text: string;
  mentions: readonly ComposerMention[];
}

const serializedParagraphs = new WeakMap<ProseMirrorNode, PromptEditorValue>();

export interface PromptEditorMentionAttrs {
  mention: MentionTarget;
  serializedText: string;
}

const promptEditorMentionAttrsSchema = z.object({
  mention: mentionTargetSchema,
  serializedText: z.string().check(z.minLength(1)),
});

const parsedMentionAttrs = new WeakMap<
  ProseMirrorNode["attrs"],
  PromptEditorMentionAttrs | null
>();

export function parsePromptEditorMentionAttrs(
  attrs: ProseMirrorNode["attrs"],
): PromptEditorMentionAttrs | null {
  const cached = parsedMentionAttrs.get(attrs);
  if (cached !== undefined) return cached;
  const result = promptEditorMentionAttrsSchema.safeParse(attrs);
  const parsed = result.success ? result.data : null;
  parsedMentionAttrs.set(attrs, parsed);
  return parsed;
}

const WORD_CHARACTER_AT_START = /^[\p{L}\p{N}]/u;
const WORD_CHARACTER_AT_END = /[\p{L}\p{N}]$/u;
const DRAFT_PARAGRAPH_LINE_LIMIT = 32;

function needsMentionSeparator(
  previous: ProseMirrorNode | null,
  next: ProseMirrorNode,
): boolean {
  if (previous === null) return false;
  if (next.type.name === "mention") {
    return (
      previous.type.name === "mention" ||
      (previous.isText && WORD_CHARACTER_AT_END.test(previous.text ?? ""))
    );
  }
  return (
    previous.type.name === "mention" &&
    next.isText &&
    WORD_CHARACTER_AT_START.test(next.text ?? "")
  );
}

function splitTextContent(text: string): JSONContent[] {
  if (text.length === 0) {
    return [];
  }

  const nodes: JSONContent[] = [];
  const parts = text.split("\n");
  for (const [index, part] of parts.entries()) {
    if (index > 0) {
      nodes.push({ type: "hardBreak" });
    }
    if (part.length > 0) {
      nodes.push({ type: "text", text: part });
    }
  }
  return nodes;
}

function normalizeMentions(value: PromptEditorContentValue): ComposerMention[] {
  return value.mentions
    .filter(
      (mention) =>
        mention.from >= 0 &&
        mention.to > mention.from &&
        mention.to <= value.text.length,
    )
    .sort(compareMentions);
}

function isQuoteLine(line: string): boolean {
  return line === ">" || line.startsWith("> ");
}

function isBlankLine(line: string): boolean {
  return line.length === 0;
}

function stripQuotePrefix(line: string): string {
  if (line.startsWith("> ")) return line.slice(2);
  if (line === ">") return "";
  return line;
}

interface StrippedLineSpan {
  contentStart: number;
  contentEnd: number;
  innerStart: number;
}

function rebaseMentionsToSpan(
  value: PromptEditorContentValue,
  lineSpans: readonly StrippedLineSpan[],
): ComposerMention[] {
  const rebased: ComposerMention[] = [];
  for (const mention of value.mentions) {
    for (const span of lineSpans) {
      if (mention.from >= span.contentStart && mention.to <= span.contentEnd) {
        rebased.push(
          shiftMention(mention, span.innerStart - span.contentStart),
        );
        break;
      }
    }
  }
  return rebased;
}

function blockquoteFromLines(
  value: PromptEditorContentValue,
  lines: readonly string[],
  lineGlobalStarts: readonly number[],
): JSONContent {
  const strippedLines = lines.map((line) => stripQuotePrefix(line));
  const innerText = strippedLines.join("\n");

  const lineSpans: StrippedLineSpan[] = [];
  let innerCursor = 0;
  for (const [index, line] of lines.entries()) {
    const prefixLength = line.length - strippedLines[index]!.length;
    const contentStart = lineGlobalStarts[index]! + prefixLength;
    const contentEnd = lineGlobalStarts[index]! + line.length;
    lineSpans.push({
      contentStart,
      contentEnd,
      innerStart: innerCursor,
    });
    innerCursor += strippedLines[index]!.length + 1;
  }

  const innerMentions = rebaseMentionsToSpan(value, lineSpans);
  return {
    type: "blockquote",
    content: [
      {
        type: "paragraph",
        content: promptEditorInlineContentFromValue({
          text: innerText,
          mentions: innerMentions,
        }),
      },
    ],
  };
}

function paragraphFromSpan(
  value: PromptEditorContentValue,
  spanStart: number,
  spanEnd: number,
): JSONContent {
  return {
    type: "paragraph",
    content: promptEditorInlineContentFromSourceSpan({
      sourceEnd: spanEnd,
      sourceStart: spanStart,
      value,
    }),
  };
}

function promptEditorContentValueFromSourceSpan({
  sourceEnd,
  sourceStart,
  value,
}: {
  sourceEnd: number;
  sourceStart: number;
  value: PromptEditorContentValue;
}): PromptEditorContentValue {
  const subText = value.text.slice(sourceStart, sourceEnd);
  const subMentions = value.mentions.flatMap((mention) =>
    mention.from >= sourceStart && mention.to <= sourceEnd
      ? [shiftMention(mention, -sourceStart)]
      : [],
  );
  return { text: subText, mentions: subMentions };
}

function promptEditorInlineContentFromSourceSpan({
  sourceEnd,
  sourceStart,
  value,
}: {
  sourceEnd: number;
  sourceStart: number;
  value: PromptEditorContentValue;
}): JSONContent[] {
  return promptEditorInlineContentFromValue(
    promptEditorContentValueFromSourceSpan({
      sourceEnd,
      sourceStart,
      value,
    }),
  );
}

export function promptEditorContentFromValue(
  value: PromptEditorContentValue,
): JSONContent {
  if (value.text.length === 0) {
    return {
      type: "doc",
      content: [{ type: "paragraph", content: [] }],
    };
  }

  const lines = value.text.split("\n");
  const lineGlobalStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineGlobalStarts.push(offset);
    offset += line.length + 1;
  }

  const blocks: JSONContent[] = [];
  let index = 0;
  while (index < lines.length) {
    const quote = isQuoteLine(lines[index]!);
    let end = index;
    while (end < lines.length && isQuoteLine(lines[end]!) === quote) {
      end += 1;
    }
    const groupLines = lines.slice(index, end);
    const groupStarts = lineGlobalStarts.slice(index, end);
    if (quote) {
      blocks.push(blockquoteFromLines(value, groupLines, groupStarts));
      if (
        isBlankLine(lines[end] ?? "") &&
        end + 1 < lines.length &&
        !isQuoteLine(lines[end + 1]!)
      ) {
        end += 1;
      }
    } else {
      const spanStart = groupStarts[0]!;
      const lastLine = groupLines[groupLines.length - 1]!;
      const spanEnd = groupStarts[groupStarts.length - 1]! + lastLine.length;
      blocks.push(paragraphFromSpan(value, spanStart, spanEnd));
    }
    index = end;
  }

  if (blocks.length === 0) {
    blocks.push({ type: "paragraph", content: [] });
  }

  return { type: "doc", content: blocks };
}

// 저장된 장문 초안의 일반 문단을 나눠 입력할 때 다시 읽는 범위를 줄인다.
export function promptEditorDraftContentFromValue(
  value: PromptEditorContentValue,
): JSONContent {
  const draft = promptEditorContentFromValue(value);
  const blocks: JSONContent[] = [];
  for (const block of draft.content ?? []) {
    const inline = block.content;
    if (block.type !== "paragraph" || !inline || inline.length <= DRAFT_PARAGRAPH_LINE_LIMIT) {
      blocks.push(block);
      continue;
    }

    let start = 0;
    let breaks = 0;
    for (let index = 1; index < inline.length - 1; index += 1) {
      if (inline[index]?.type !== "hardBreak") continue;
      breaks += 1;
      if (breaks < DRAFT_PARAGRAPH_LINE_LIMIT) continue;
      const before = inline[index - 1];
      const after = inline[index + 1];
      if (
        before?.type !== "text" || !before.text?.trim() ||
        after?.type !== "text" || !after.text?.trim()
      ) continue;
      blocks.push({ type: "paragraph", content: inline.slice(start, index) });
      start = index + 1;
      breaks = 0;
    }
    blocks.push(start === 0 ? block : { type: "paragraph", content: inline.slice(start) });
  }
  return { type: "doc", content: blocks };
}

export function promptEditorInlineContentFromValue(
  value: PromptEditorContentValue,
): JSONContent[] {
  const content: JSONContent[] = [];
  let cursor = 0;

  for (const mention of normalizeMentions(value)) {
    if (mention.from < cursor) {
      continue;
    }
    content.push(...splitTextContent(value.text.slice(cursor, mention.from)));
    content.push({
      type: "mention",
      attrs: {
        mention: mentionTarget(mention),
        serializedText: value.text.slice(mention.from, mention.to),
      } satisfies PromptEditorMentionAttrs,
    });
    cursor = mention.to;
  }

  content.push(...splitTextContent(value.text.slice(cursor)));

  return content;
}

// 본문과 멘션을 읽고 요청한 경우에만 편집기 위치 표를 채운다.
function serializePromptEditorNode(
  doc: ProseMirrorNode,
  rootPosition: number,
  offsetMapping?: PromptEditorOffsetSegment[],
): PromptEditorValue {
  let text = "";
  let previousSerializedBlockWasBlockquote: boolean | null = null;
  const mentions: ComposerMention[] = [];
  let previousInline: ProseMirrorNode | null = null;

  // 텍스트를 추가하고 본문에 기록한 시작 위치를 반환한다.
  const appendInlineText = (
    value: string,
    docFrom: number,
    docTo: number,
    kind: PromptEditorOffsetSegment["kind"],
  ): number => {
    const start = text.length;
    text += value;
    offsetMapping?.push({
      textFrom: start,
      textTo: text.length,
      docFrom,
      docTo,
      kind,
    });
    return start;
  };

  const appendBlockBoundary = (blockIsBlockquote: boolean) => {
    previousInline = null;
    if (previousSerializedBlockWasBlockquote !== null) {
      text +=
        previousSerializedBlockWasBlockquote && !blockIsBlockquote
          ? "\n\n"
          : "\n";
    }
    previousSerializedBlockWasBlockquote = blockIsBlockquote;
  };

  // 텍스트, 줄바꿈과 멘션을 본문에 순서대로 추가한다.
  const appendInline = (node: ProseMirrorNode, nodePosition: number) => {
    if (node.type.name === "text") {
      const value = node.text ?? "";
      if (value.length === 0) {
        return;
      }
      if (needsMentionSeparator(previousInline, node)) {
        text += " ";
      }
      previousInline = node;
      appendInlineText(
        value,
        nodePosition,
        nodePosition + node.nodeSize,
        "text",
      );
      return;
    }
    if (node.type.name === "hardBreak") {
      text += "\n";
      previousInline = null;
      return;
    }
    if (node.type.name === "mention") {
      const attrs = parsePromptEditorMentionAttrs(node.attrs);
      if (attrs) {
        if (needsMentionSeparator(previousInline, node)) {
          text += " ";
        }
        previousInline = node;
        const start = appendInlineText(
          attrs.serializedText,
          nodePosition,
          nodePosition + node.nodeSize,
          "mention",
        );
        mentions.push(mentionInRange(attrs.mention, start, text.length));
      }
      return;
    }
    appendChildren(node, nodePosition);
  };

  // Serialize the quote and index how many prefix characters each line adds.
  const appendBlockquote = (node: ProseMirrorNode, nodePosition: number) => {
    const innerOffsets: PromptEditorOffsetSegment[] | undefined = offsetMapping ? [] : undefined;
    const inner = serializePromptEditorNode(node, nodePosition, innerOffsets);
    const lineOffsets: { end: number; prefixLength: number }[] = [];
    let lineEnd = -1;
    let prefixLength = 0;
    const prefixedLines = inner.text.split("\n").map((line) => {
      const prefix = line.length > 0 ? "> " : ">";
      lineEnd += line.length + 1;
      prefixLength += prefix.length;
      lineOffsets.push({ end: lineEnd, prefixLength });
      return prefix + line;
    });

    const blockStart = text.length;
    text += prefixedLines.join("\n");

    // An offset on the newline belongs to the line that ends there.
    const prefixedOffset = (offset: number): number => {
      let first = 0;
      let last = lineOffsets.length - 1;
      while (first < last) {
        const middle = first + Math.floor((last - first) / 2);
        if (offset <= lineOffsets[middle]!.end) last = middle;
        else first = middle + 1;
      }
      return offset + lineOffsets[first]!.prefixLength;
    };

    if (offsetMapping && innerOffsets) {
      for (const segment of innerOffsets) {
        offsetMapping.push({
          ...segment,
          textFrom: blockStart + prefixedOffset(segment.textFrom),
          textTo: blockStart + prefixedOffset(segment.textTo),
        });
      }
    }

    for (const innerMention of inner.mentions) {
      mentions.push({
        ...innerMention,
        from: blockStart + prefixedOffset(innerMention.from),
        to: blockStart + prefixedOffset(innerMention.to),
      });
    }
  };

  // 변경되지 않은 문단의 본문을 재사용하고 현재 초안의 멘션 위치를 계산한다.
  const appendNode = (node: ProseMirrorNode, nodePosition: number) => {
    if (
      node.type.name === "text" ||
      node.type.name === "hardBreak" ||
      node.type.name === "mention"
    ) {
      appendInline(node, nodePosition);
      return;
    }

    if (node.type.name === "blockquote") {
      appendBlockBoundary(true);
      appendBlockquote(node, nodePosition);
      return;
    }

    if (node.isBlock && node.type.name !== "doc") {
      appendBlockBoundary(false);
      if (!offsetMapping && node.type.name === "paragraph") {
        let paragraph = serializedParagraphs.get(node);
        if (!paragraph) {
          paragraph = serializePromptEditorNode(node, 0);
          serializedParagraphs.set(node, paragraph);
        }
        const start = text.length;
        text += paragraph.text;
        for (const mention of paragraph.mentions) mentions.push(shiftMention(mention, start));
        return;
      }
      appendChildren(node, nodePosition);
      return;
    }
    appendChildren(node, nodePosition);
  };

  const appendChildren = (node: ProseMirrorNode, nodePosition: number) => {
    let childPosition =
      node.type.name === "doc" ? nodePosition : nodePosition + 1;
    for (let index = 0; index < node.childCount; index += 1) {
      const child = node.child(index);
      appendNode(child, childPosition);
      childPosition += child.nodeSize;
    }
  };

  appendChildren(doc, rootPosition);

  return { text, mentions };
}

// 본문과 멘션에 대응하는 편집기 위치표를 함께 읽는다.
export function promptEditorSerializationFromDoc(
  doc: ProseMirrorNode,
): PromptEditorSerialization {
  const offsetMapping: PromptEditorOffsetSegment[] = [];
  return { ...serializePromptEditorNode(doc, 0, offsetMapping), offsetMapping };
}

// 초안에 저장할 본문과 멘션을 읽는다.
export function promptEditorValueFromDoc(
  doc: ProseMirrorNode,
): PromptEditorValue {
  return serializePromptEditorNode(doc, 0);
}

export function promptEditorValueFromSlice(
  slice: Slice,
  schema: Schema,
): PromptEditorValue {
  const doc = schema.topNodeType.createAndFill(null, slice.content);
  if (doc) {
    return promptEditorValueFromDoc(doc);
  }

  return {
    text: slice.content.textBetween(0, slice.content.size, "\n"),
    mentions: [],
  };
}

function selectionCoversWholeLines({ $from, $to }: Selection): boolean {
  const startsLine =
    $from.parentOffset === 0 || $from.nodeBefore?.type.name === "hardBreak";
  const endsLine =
    $to.parentOffset === $to.parent.content.size ||
    $to.nodeAfter?.type.name === "hardBreak";
  return startsLine && endsLine;
}

export function promptEditorCopiedSlice(
  slice: Slice,
  selection: Selection,
): Slice {
  if (selectionCoversWholeLines(selection)) {
    return slice;
  }

  const schema = selection.$from.doc.type.schema;
  let { content, openStart, openEnd } = slice;
  let result = slice;
  while (openStart > 0 && openEnd > 0 && content.childCount === 1) {
    const ancestor = content.firstChild!;
    if (ancestor.isTextblock) {
      return new Slice(
        Fragment.from(schema.nodes.paragraph!.create(null, ancestor.content)),
        1,
        1,
      );
    }
    content = ancestor.content;
    openStart -= 1;
    openEnd -= 1;
    if (schema.topNodeType.validContent(content)) {
      result = new Slice(content, openStart, openEnd);
    }
  }
  return result;
}

export function promptEditorClipboardTextFromSlice(
  slice: Slice,
  schema: Schema,
): string {
  return promptEditorValueFromSlice(slice, schema).text;
}
