import { Textarea } from "@/components/ui/Field";

export const suspensionHelp = "Messaging suspended. Contact support for a review.";

type Props = {
  draft: string;
  change: (text: string) => void;
  busy: boolean;
  send: () => void;
};

export function MessageField({ draft, change, busy, send }: Props) {
  return (
    <Textarea
      aria-label="Message"
      aria-keyshortcuts="Control+Enter Meta+Enter"
      title="Enter for a new line. Ctrl or ⌘ + Enter to send."
      rows={2}
      autoComplete="off"
      disabled={busy}
      maxLength={2000}
      placeholder="Write a message…"
      value={draft}
      onChange={(e) => change(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
        e.preventDefault();
        if (!e.repeat && !busy && draft.trim()) send();
      }}
    />
  );
}
