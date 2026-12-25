/**
 * Kill-ring clipboard sync.
 *
 * Ctrl+K / Ctrl+U (and the other kill commands) keep pi's kill ring as the
 * source of truth and mirror its newest entry to the OS clipboard, so
 * repeated Ctrl+U grows one clipboard entry. Paste markers (`[paste #1 ...]`)
 * are expanded when killed so neither the ring nor the clipboard stores a
 * dangling marker. Ctrl+Y first seeds the ring from the clipboard, so text
 * copied outside pi can be yanked verbatim, and Alt+Y (yank-pop) mirrors
 * the cycled entry back.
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
	expandKillRingPushes,
	type KillRingLike,
} from "./lib/sync.ts";

/** The editor keeps its kill ring and paste table private; both exist at runtime. */
interface KillRingHost {
	killRing: KillRingLike;
	pastes: ReadonlyMap<number, string>;
}

class KillRingClipboardEditor extends CustomEditor {
	private readonly kb: KeybindingsManager;
	private readonly sync: KillRingClipboardSync;

	constructor(tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) {
		super(tui, theme, keybindings, { embedWorkingStatus: true });
		this.kb = keybindings;
		const host = this as unknown as KillRingHost;
		const rawRing = host.killRing;
		host.killRing = expandKillRingPushes(rawRing, () => host.pastes);
		this.sync = new KillRingClipboardSync(rawRing, systemClipboard());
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
