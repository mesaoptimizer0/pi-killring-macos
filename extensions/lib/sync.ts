/**
 * Bidirectional sync between the editor kill ring and the OS clipboard.
 *
 * The kill ring stays the source of truth while editing: consecutive kills
 * merge into one entry (Ctrl+U prepends, Ctrl+K appends), and the clipboard
 * mirrors the newest entry after every change. A yank first seeds the ring
 * with the current clipboard, so text copied outside pi is yankable.
 */

export interface KillRingLike {
	/** Newest entry, without modifying the ring. */
	peek(): string | undefined;
	/** Add an entry, optionally merging it into the newest one. */
	push(text: string, opts: { prepend: boolean; accumulate?: boolean }): void;
	/** Move the newest entry to the front (yank-pop cycling). */
	rotate(): void;
	readonly length: number;
}

export interface Clipboard {
	read(): string;
	write(text: string): void;
}

/** Matches pi-tui paste markers like `[paste #1 +123 lines]` or `[paste #2 1234 chars]`. */
const PASTE_MARKER_REGEX = /\[paste #(\d+)(?: (?:\+\d+ lines|\d+ chars))?\]/g;

/**
 * Replace paste markers present in `pastes` with their stored text in a single pass.
 * Markers without a matching entry stay intact, and marker-like text inside a
 * paste payload is never re-expanded.
 */
export function expandPasteMarkers(text: string, pastes: ReadonlyMap<number, string>): string {
	if (pastes.size === 0 || !text.includes("[paste #")) return text;
	return text.replace(PASTE_MARKER_REGEX, (match, idGroup: string) => {
		const content = pastes.get(Number(idGroup));
		return content ?? match;
	});
}

/**
 * Wrap a kill ring so `push` expands active paste markers in each newly killed
 * slice before it enters or accumulates into `ring`. The getter is called on
 * every push because `Editor.undo()` replaces the `pastes` map reference.
 */
export function expandKillRingPushes(
	ring: KillRingLike,
	getPastes: () => ReadonlyMap<number, string>,
): KillRingLike {
	return {
		peek: () => ring.peek(),
		push: (text, opts) => {
			ring.push(expandPasteMarkers(text, getPastes()), opts);
		},
		rotate: () => ring.rotate(),
		get length() {
			return ring.length;
		},
	};
}

export class KillRingClipboardSync {
	private readonly ring: KillRingLike;
	private readonly clipboard: Clipboard;

	constructor(ring: KillRingLike, clipboard: Clipboard) {
		this.ring = ring;
		this.clipboard = clipboard;
	}

	/** Newest ring entry, used to detect whether a key changed the ring. */
	top(): string | undefined {
		return this.ring.peek();
	}

	/**
	 * Call before the editor handles a yank. When the clipboard holds text
	 * that is not already the newest ring entry (a copy made outside pi),
	 * push it so Ctrl+Y yanks it.
	 */
	beforeYank(): void {
		const text = this.clipboard.read();
		if (text.length === 0 || text === this.ring.peek()) return;
		this.ring.push(text, { prepend: false, accumulate: false });
	}

	/**
	 * Call after the editor handles a key. Mirrors the newest ring entry to
	 * the clipboard when the key changed it. Because the ring already merged
	 * consecutive kills, repeated Ctrl+U updates one clipboard entry instead
	 * of replacing it.
	 *
	 * @param previousTop - ring top before the key was handled
	 */
	afterKey(previousTop: string | undefined): void {
		const top = this.ring.peek();
		if (top === undefined || top === previousTop) return;
		this.clipboard.write(top);
	}
}
