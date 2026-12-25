/**
 * Kill-ring clipboard sync.
 *
 * Ctrl+K / Ctrl+U (and the other kill commands) keep pi's kill ring as the
 * source of truth and mirror its newest entry to the OS clipboard, so
 * repeated Ctrl+U grows one clipboard entry. Paste markers (`[paste #1 ...]`)
 * are expanded when killed so neither the ring nor the clipboard stores a
 * dangling marker. Ctrl+Y first seeds the ring from the clipboard, so text
 * copied outside pi can be yanked verbatim, collapses large yanks (>10 lines
 * or >1000 chars) back into paste markers, and Alt+Y (yank-pop) removes the
 * marker cleanly and mirrors the cycled entry back.
 */

import {
	CustomEditor,
	type ExtensionAPI,
	type KeybindingsManager,
} from "@earendil-works/pi-coding-agent";
import type { EditorTheme, TUI } from "@earendil-works/pi-tui";
import { systemClipboard } from "./lib/clipboard.ts";
import {
	KillRingClipboardSync,
	collapseLargeYank,
	expandKillRingPushes,
	removeCollapsedYank,
	type CollapsedYank,
	type KillRingLike,
} from "./lib/sync.ts";

/** The editor keeps these fields and methods private; all exist at runtime. */
interface EditorInternals {
	killRing: KillRingLike;
	pastes: Map<number, string>;
	pasteCounter: number;
	state: { lines: string[]; cursorLine: number; cursorCol: number };
	insertYankedText(text: string): void;
	deleteYankedText(): void;
	setCursorCol(col: number): void;
}

class KillRingClipboardEditor extends CustomEditor {
	private readonly kb: KeybindingsManager;
	private readonly sync: KillRingClipboardSync;
	private lastYankedPaste: CollapsedYank | undefined;

	constructor(tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) {
		super(tui, theme, keybindings, { embedWorkingStatus: true });
		this.kb = keybindings;
		const host = this as unknown as EditorInternals;
		const rawRing = host.killRing;
		host.killRing = expandKillRingPushes(rawRing, () => host.pastes);
		this.sync = new KillRingClipboardSync(rawRing, systemClipboard());

		const rawInsertYankedText = host.insertYankedText.bind(this);
		const rawDeleteYankedText = host.deleteYankedText.bind(this);

		host.insertYankedText = (text: string) => {
			const collapsed = collapseLargeYank(text, host);
			if (!collapsed) {
				this.lastYankedPaste = undefined;
				rawInsertYankedText(text);
				return;
			}
			this.lastYankedPaste = collapsed;
			rawInsertYankedText(collapsed.marker);
		};

		host.deleteYankedText = () => {
			const yanked = this.lastYankedPaste;
			this.lastYankedPaste = undefined;
			if (!yanked) {
				rawDeleteYankedText();
				return;
			}
			const currentLine = host.state.lines[host.state.cursorLine] ?? "";
			const startCol = host.state.cursorCol - yanked.marker.length;
			if (startCol < 0 || currentLine.slice(startCol, host.state.cursorCol) !== yanked.marker) {
				rawDeleteYankedText();
				return;
			}
			host.state.lines[host.state.cursorLine] =
				currentLine.slice(0, startCol) + currentLine.slice(host.state.cursorCol);
			host.setCursorCol(startCol);
			removeCollapsedYank(yanked.id, host);
			this.onChange?.(this.getText());
		};
	}

	handleInput(data: string): void {
		const previousTop = this.sync.top();
		const isYankPop = this.kb.matches(data, "tui.editor.yankPop");
		if (!isYankPop) {
			this.lastYankedPaste = undefined;
		}
		if (this.kb.matches(data, "tui.editor.yank")) {
			this.sync.beforeYank();
		}
		super.handleInput(data);
		this.sync.afterKey(previousTop);
	}
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== "tui") return;
		ctx.ui.setEditorComponent((tui, theme, keybindings) => new KillRingClipboardEditor(tui, theme, keybindings));
	});
}
