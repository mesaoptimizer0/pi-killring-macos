/**
 * Kill-ring clipboard sync.
 *
 * Ctrl+K / Ctrl+U (and the other kill commands) keep pi's kill ring as the
 * source of truth and mirror its newest entry to the OS clipboard, so
 * repeated Ctrl+U grows one clipboard entry. Ctrl+Y first seeds the ring
 * from the clipboard, so text copied outside pi can be yanked, and Alt+Y
 * (yank-pop) mirrors the cycled entry back.
 */

import {
	CustomEditor,
	type ExtensionAPI,
	type KeybindingsManager,
} from "@earendil-works/pi-coding-agent";
import type { EditorTheme, TUI } from "@earendil-works/pi-tui";
import { systemClipboard } from "./lib/clipboard.ts";
import { KillRingClipboardSync, type KillRingLike } from "./lib/sync.ts";

/** The editor keeps its kill ring private; the field exists at runtime. */
interface KillRingHost {
	killRing: KillRingLike;
}

class KillRingClipboardEditor extends CustomEditor {
	private readonly kb: KeybindingsManager;
	private readonly sync: KillRingClipboardSync;

	constructor(tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) {
		super(tui, theme, keybindings, { embedWorkingStatus: true });
		this.kb = keybindings;
		const ring = (this as unknown as KillRingHost).killRing;
		this.sync = new KillRingClipboardSync(ring, systemClipboard());
	}

	handleInput(data: string): void {
		const previousTop = this.sync.top();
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
