import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { promptEditorExtensions } from "./prompt-editor-extensions";
import { Node, Slice } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import type { ComposerMention } from "@get-bb/plugin-sdk/app";
import {
  promptEditorClipboardTextFromSlice,
  promptEditorContentFromValue,
  promptEditorCopiedSlice,
  promptEditorDraftContentFromValue,
  promptEditorInlineContentFromValue,
  promptEditorSerializationFromDoc,
  promptEditorValueFromDoc,
  type PromptEditorValue,
} from "./prompt-editor-serialization";

const schema = getSchema(promptEditorExtensions({ getPlaceholder: () => "" }));

function roundTrip(value: PromptEditorValue): PromptEditorValue {
  const node = Node.fromJSON(schema, promptEditorContentFromValue(value));
  return promptEditorValueFromDoc(node);
}

describe("prompt editor serialization round-trip", () => {
  // 긴 초안을 나눠 복원해도 인용, 빈 줄, 멘션과 복사한 문자를 보존한다.
  it("preserves quote blocks and text when restoring a long draft", () => {
    const quote = "> 인용 😀\n>\n> 두 번째 줄\n\n";
    const body = Array.from({ length: 300 }, (_, index) =>
      index % 15 === 0 ? "" : `한글 😀 ${index}`,
    ).join("\n");
    const prefix = `${quote}${body}\n`;
    const label = "@thread";
    const value: PromptEditorValue = {
      text: `${prefix}${label}\n\n`,
      mentions: [{
        kind: "thread",
        threadId: "thr_123",
        label,
        from: prefix.length,
        to: prefix.length + label.length,
      }],
    };
    const original = Node.fromJSON(schema, promptEditorContentFromValue(value));
    const restored = Node.fromJSON(schema, promptEditorDraftContentFromValue(value));
    expect(original.firstChild?.type.name).toBe("blockquote");
    expect(restored.firstChild?.toJSON()).toEqual(original.firstChild?.toJSON());
    expect(restored.childCount).toBeGreaterThan(original.childCount);
    expect(promptEditorValueFromDoc(restored)).toEqual(promptEditorValueFromDoc(original));
    expect(promptEditorClipboardTextFromSlice(new Slice(restored.content, 0, 0), schema))
      .toBe(promptEditorClipboardTextFromSlice(new Slice(original.content, 0, 0), schema));
  });

  // 앞 문단을 사용자가 편집한 뒤 인용 안쪽에서 고른 문자와 멘션 위치를 지킨다.
  it("keeps quote selection and mention offsets after editing a different restored paragraph", () => {
    const body = Array.from({ length: 96 }, (_, index) => `본문 ${index}`).join("\n");
    const text = body + "\n> 인용 @quote 보존\n\n후속 @thread";
    const mentions: ComposerMention[] = ["@quote", "@thread"].map(label => ({
      kind: "thread", threadId: "thr_" + label.slice(1), label,
      from: text.indexOf(label), to: text.indexOf(label) + label.length,
    }));
    const doc = Node.fromJSON(schema, promptEditorDraftContentFromValue({ text, mentions }));
    expect(promptEditorValueFromDoc(doc)).toEqual({ text, mentions });

    const inserted = "앞 😀 ";
    const edited = EditorState.create({ doc }).tr.insertText(inserted, 1).doc;
    const shifted = mentions.map(mention => ({
      ...mention, from: mention.from + inserted.length, to: mention.to + inserted.length,
    }));
    expect(promptEditorValueFromDoc(edited)).toEqual({ text: inserted + text, mentions: shifted });
    const serialized = promptEditorSerializationFromDoc(edited);
    expect(serialized.mentions).toEqual(shifted);
    const quoteMention = serialized.offsetMapping.find(segment =>
      segment.kind === "mention" && segment.textFrom === shifted[0]?.from,
    );
    expect(quoteMention).toBeDefined();
    const selection = TextSelection.create(edited, quoteMention!.docFrom - 2, quoteMention!.docTo + 2);
    const copied = promptEditorCopiedSlice(selection.content(), selection);
    expect(promptEditorClipboardTextFromSlice(copied, schema)).toBe("용 @quote 보");
  });

  it.each([
    "hello there\nsecond line",
    "# Title\n- **bold**\n- _italic_\n1. `code`",
    "Open apps/app/src/snake_case_file.ts",
  ])(
    "round-trips literal text without applying Markdown formatting: %s",
    (text) => {
      const value: PromptEditorValue = { text, mentions: [] };
      expect(roundTrip(value)).toEqual(value);
    },
  );

  it("round-trips a single one-line quote", () => {
    const value: PromptEditorValue = { text: "> hello", mentions: [] };
    expect(roundTrip(value)).toEqual(value);
  });

  it("round-trips a multi-line quote", () => {
    const value: PromptEditorValue = { text: "> a\n> b", mentions: [] };
    expect(roundTrip(value)).toEqual(value);
  });

  it("canonicalizes a quote followed by a reply with a separator blank", () => {
    const value: PromptEditorValue = { text: "> a\nmy reply", mentions: [] };
    expect(roundTrip(value)).toEqual({
      text: "> a\n\nmy reply",
      mentions: [],
    });
  });

  it("canonicalizes two quotes each with a reply", () => {
    const value: PromptEditorValue = {
      text: "> q1\nr1\n> q2\nr2",
      mentions: [],
    };
    expect(roundTrip(value)).toEqual({
      text: "> q1\n\nr1\n> q2\n\nr2",
      mentions: [],
    });
  });

  it("round-trips a quote with an internal blank line", () => {
    const value: PromptEditorValue = { text: "> a\n>\n> b", mentions: [] };
    expect(roundTrip(value)).toEqual(value);
  });

  it("round-trips an empty string", () => {
    const value: PromptEditorValue = { text: "", mentions: [] };
    expect(roundTrip(value)).toEqual(value);
  });

  it("preserves a mention's offsets in a reply after a quote", () => {
    const prefix = "> a\n\nhey ";
    const mentionText = "@thread";
    const text = `${prefix}${mentionText} done`;
    const mention: ComposerMention = {
      from: prefix.length,
      to: prefix.length + mentionText.length,
      kind: "thread",
      threadId: "thr_123",
      projectId: "proj_1",
      label: "@thread",
    };
    const value: PromptEditorValue = { text, mentions: [mention] };

    expect(roundTrip(value)).toEqual(value);
  });
});

describe("prompt editor clipboard serialization", () => {
  function clipboardText(content: unknown[]): string {
    const doc = Node.fromJSON(schema, { type: "doc", content });
    return promptEditorClipboardTextFromSlice(
      new Slice(doc.content, 0, 0),
      schema,
    );
  }

  it("copies separate prompt lines with a single newline", () => {
    expect(
      clipboardText([
        { type: "paragraph", content: [{ type: "text", text: "first" }] },
        { type: "paragraph", content: [{ type: "text", text: "second" }] },
      ]),
    ).toBe("first\nsecond");
  });

  it("copies hard-break prompt lines with the same single newline", () => {
    expect(
      clipboardText([
        {
          type: "paragraph",
          content: [
            { type: "text", text: "first" },
            { type: "hardBreak" },
            { type: "text", text: "second" },
          ],
        },
      ]),
    ).toBe("first\nsecond");
  });

  it("copies a blockquote without adding a trailing blank line", () => {
    expect(
      clipboardText([
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "quoted" }],
            },
          ],
        },
      ]),
    ).toBe("> quoted");
  });
});

describe("promptEditorCopiedSlice", () => {
  function copiedText(markdown: string, from: string, to: string): string {
    const doc = Node.fromJSON(
      schema,
      promptEditorContentFromValue({ text: markdown, mentions: [] }),
    );
    const positionOf = (needle: string): number => {
      let position: number | null = null;
      doc.descendants((node, nodePosition) => {
        const index = node.isText ? (node.text ?? "").indexOf(needle) : -1;
        if (position === null && index >= 0) {
          position = nodePosition + index;
        }
      });
      if (position === null) {
        throw new Error(`Missing ${needle}`);
      }
      return position;
    };
    const selection = TextSelection.create(
      doc,
      positionOf(from),
      positionOf(to) + to.length,
    );
    return promptEditorClipboardTextFromSlice(
      promptEditorCopiedSlice(selection.content(), selection),
      schema,
    );
  }

  it("drops the quote around part of a line", () => {
    expect(copiedText("> hello world", "ello", "ello")).toBe("ello");
  });

  it("keeps the quote around a whole line", () => {
    expect(copiedText("> hello world", "hello", "world")).toBe("> hello world");
  });

  it("keeps the quote around one whole line of a multi-line quote", () => {
    expect(copiedText("> first\n> second", "second", "second")).toBe(
      "> second",
    );
    expect(copiedText("> first\n> second", "econ", "econ")).toBe("econ");
  });

  it("drops a quote around a partial selection spanning several of its paragraphs", () => {
    expect(copiedText("> first\n>\n> second", "irst", "sec")).toBe(
      "irst\n\nsec",
    );
  });

  it("keeps a quote the selection only partly covers", () => {
    expect(copiedText("> quoted\n\nafter", "uoted", "af")).toBe(
      "> uoted\n\naf",
    );
  });
});

describe("prompt editor serialization", () => {
  // Check text and editor positions across a shorter blank-line prefix.
  it("maps quote text and mentions after a blank quote line", () => {
    const prefix = "> 앞😀\n>\n> ";
    const text = prefix + "@thread 끝";
    const mention: ComposerMention = {
      from: prefix.length,
      to: prefix.length + "@thread".length,
      kind: "thread",
      threadId: "thr_123",
      label: "@thread",
    };
    const doc = Node.fromJSON(
      schema,
      promptEditorContentFromValue({ text, mentions: [mention] }),
    );

    const value = promptEditorSerializationFromDoc(doc);
    expect(value.text).toBe(text);
    expect(value.mentions).toEqual([mention]);
    expect(value.offsetMapping).toEqual([
      { textFrom: 2, textTo: 5, docFrom: 2, docTo: 5, kind: "text" },
      { textFrom: mention.from, textTo: mention.to, docFrom: 7, docTo: 8, kind: "mention" },
      { textFrom: mention.to, textTo: text.length, docFrom: 8, docTo: 10, kind: "text" },
    ]);
  });

  it("keeps mappings on the correct sides of consecutive quote line breaks", () => {
    const before = "앞\n>\n>\n> ";
    const between = "😀\n>\n>\n> ";
    const after = "@thread\n>\n\n뒤";
    const text = before + between + after;
    const mentionStart = before.length + between.length;
    const mention: ComposerMention = {
      from: mentionStart,
      to: mentionStart + "@thread".length,
      kind: "thread",
      threadId: "thr_123",
      label: "@thread",
    };
    const doc = Node.fromJSON(
      schema,
      promptEditorContentFromValue({ text, mentions: [mention] }),
    );

    expect(promptEditorSerializationFromDoc(doc)).toEqual({
      text,
      mentions: [mention],
      offsetMapping: [
        { textFrom: 0, textTo: 1, docFrom: 1, docTo: 2, kind: "text" },
        { textFrom: before.length, textTo: before.length + "😀".length, docFrom: 7, docTo: 9, kind: "text" },
        { textFrom: mention.from, textTo: mention.to, docFrom: 12, docTo: 13, kind: "mention" },
        { textFrom: text.length - 1, textTo: text.length, docFrom: 17, docTo: 18, kind: "text" },
      ],
    });
  });

  it.each([">", ">\n>\n>"])("serializes empty quote lines without text mappings: %j", (text) => {
    const doc = Node.fromJSON(
      schema,
      promptEditorContentFromValue({ text, mentions: [] }),
    );

    expect(promptEditorSerializationFromDoc(doc)).toEqual({
      text,
      mentions: [],
      offsetMapping: [],
    });
  });

  it("round-trips a project mention through the editor document", () => {
    const value: PromptEditorValue = {
      text: "look at @project:proj_abc please",
      mentions: [
        {
          from: "look at ".length,
          to: "look at @project:proj_abc".length,
          kind: "project",
          projectId: "proj_abc",
          label: "Alpha Service",
        },
      ],
    };

    expect(roundTrip(value)).toEqual(value);
  });

  it("serializes a selected skill as a pill without materializing argument hint text", () => {
    const text = "/review ";
    const mentions: ComposerMention[] = [
      {
        from: 0,
        to: "/review".length,
        kind: "command",
        trigger: "/",
        name: "review",
        source: "skill",
        origin: "user",
        label: "review",
        argumentHint: "<files>",
      },
    ];

    expect(promptEditorInlineContentFromValue({ text, mentions })).toEqual([
      {
        type: "mention",
        attrs: {
          mention: {
            kind: "command",
            trigger: "/",
            name: "review",
            source: "skill",
            origin: "user",
            label: "review",
            argumentHint: "<files>",
          },
          serializedText: "/review",
        },
      },
      { type: "text", text: " " },
    ]);
  });
});

describe("prompt editor mention word boundaries", () => {
  function skill(from: number, name: string): ComposerMention {
    return {
      from,
      to: from + 1 + name.length,
      kind: "command",
      trigger: "/",
      name,
      source: "skill",
      origin: "user",
      label: name,
      argumentHint: null,
    };
  }

  function thread(from: number, threadId: string): ComposerMention {
    return {
      from,
      to: from + "@thread:".length + threadId.length,
      kind: "thread",
      threadId,
      label: threadId,
    };
  }

  it.each([
    {
      name: "a word typed right after a pill",
      input: {
        text: "I am lost. /poteto-modeAlso testing",
        mentions: [skill(11, "poteto-mode")],
      },
      expected: {
        text: "I am lost. /poteto-mode Also testing",
        mentions: [skill(11, "poteto-mode")],
      },
    },
    {
      name: "a word typed right before a pill",
      input: { text: "hello/review", mentions: [skill(5, "review")] },
      expected: { text: "hello /review", mentions: [skill(6, "review")] },
    },
    {
      name: "two adjacent pills",
      input: {
        text: "@thread:thr_a@thread:thr_b",
        mentions: [thread(0, "thr_a"), thread(13, "thr_b")],
      },
      expected: {
        text: "@thread:thr_a @thread:thr_b",
        mentions: [thread(0, "thr_a"), thread(14, "thr_b")],
      },
    },
    {
      name: "a pill inside a quote",
      input: { text: "> /reviewAlso", mentions: [skill(2, "review")] },
      expected: { text: "> /review Also", mentions: [skill(2, "review")] },
    },
  ])("separates $name", ({ input, expected }) => {
    const separated = roundTrip(input);
    expect(separated).toEqual(expected);
    expect(roundTrip(separated)).toEqual(expected);
  });

  it.each([
    { text: "see /review, then", mentions: [skill(4, "review")] },
    { text: "(/review)", mentions: [skill(1, "review")] },
    { text: "/review world", mentions: [skill(0, "review")] },
    { text: "/review\nAlso", mentions: [skill(0, "review")] },
    { text: "/review", mentions: [skill(0, "review")] },
  ])("leaves punctuation, whitespace and line breaks alone: $text", (value) => {
    expect(roundTrip(value)).toEqual(value);
  });
});
