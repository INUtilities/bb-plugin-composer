// @vitest-environment jsdom
import { Editor } from "@tiptap/react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComposerQuoteCards } from "./ComposerQuoteCards";
import { promptEditorExtensions } from "./editor/prompt-editor-extensions";
import { promptEditorContentFromValue } from "./editor/prompt-editor-serialization";
import { PromptQuoteCardsExtension } from "./editor/prompt-quote-cards";

vi.mock("@get-bb/plugin-sdk/app", async importOriginal => {
  const app = await importOriginal<typeof import("@get-bb/plugin-sdk/app")>();
  const sdk = { plugins: { callRpc: vi.fn().mockResolvedValue({ text: "quoted source" }) } };
  return {
    ...app,
    useSdk: () => sdk,
    experimental_PromptMentionIcon: ({ mention }: { mention: { pluginId: string } }) => (
      <span data-plugin-icon={mention.pluginId} />
    ),
  };
});

afterEach(cleanup);

const label = "saved selection";

function createEditor() {
  return new Editor({
    extensions: [...promptEditorExtensions({ getPlaceholder: () => "" }), PromptQuoteCardsExtension],
    content: promptEditorContentFromValue({ text: label, mentions: [{
      kind: "plugin", pluginId: "codes", provider: "composer-quote-v1", id: "quote-1",
      label, from: 0, to: label.length,
    }] }),
  });
}

it("opens the desktop quote outside the composer and closes it with Escape", async () => {
  const editor = createEditor();
  const view = render(<ComposerQuoteCards editor={editor} locked={false} device="desktop" />);
  try {
    const trigger = screen.getByRole("button", { name: `Open quote: ${label}` });
    expect(trigger.querySelector("[data-promptbox-quote-card-icon] [data-plugin-icon='codes']")).toBeTruthy();
    fireEvent.click(trigger);
    const preview = screen.getByRole("dialog", { name: `Quote preview: ${label}` });
    expect(view.container.contains(preview)).toBe(false);
    expect(await within(preview).findByText("quoted source")).toBeTruthy();
    fireEvent.keyDown(preview, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  } finally {
    view.unmount();
    editor.destroy();
  }
});

it("keeps the phone quote in a drawer", async () => {
  const editor = createEditor();
  const view = render(<ComposerQuoteCards editor={editor} locked={false} device="phone" />);
  try {
    fireEvent.click(screen.getByRole("button", { name: `Open quote: ${label}` }));
    const drawer = await screen.findByRole("dialog", { name: `Quote preview: ${label}` });
    expect(drawer.classList.contains("composer-quote-preview-drawer")).toBe(true);
    expect(await within(drawer).findByText("quoted source")).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: "Close quote" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  } finally {
    view.unmount();
    editor.destroy();
  }
});
