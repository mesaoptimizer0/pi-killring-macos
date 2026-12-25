import assert from "node:assert/strict";
import { test } from "node:test";
import {
	KillRingClipboardSync,
	collapseLargeYank,
	expandKillRingPushes,
	expandPasteMarkers,
	removeCollapsedYank,
	type Clipboard,
	type KillRingLike,
	type PasteStore,
} from "../extensions/lib/sync.ts";

/** Mirrors the semantics of @earendil-works/pi-tui's KillRing. */
class FakeKillRing implements KillRingLike {
	private ring: string[] = [];

	peek(): string | undefined {
		return this.ring.at(-1);
	}

	push(text: string, opts: { prepend: boolean; accumulate?: boolean }): void {
		if (!text) return;
		if (opts.accumulate && this.ring.length > 0) {
			const last = this.ring.pop() as string;
			this.ring.push(opts.prepend ? text + last : last + text);
		} else {
			this.ring.push(text);
		}
	}

	rotate(): void {
		if (this.ring.length > 1) this.ring.unshift(this.ring.pop() as string);
	}

	get length(): number {
		return this.ring.length;
	}
}

class FakeClipboard implements Clipboard {
	value = "";
	writes: string[] = [];

	read(): string {
		return this.value;
	}

	write(text: string): void {
		this.value = text;
		this.writes.push(text);
	}
}

test("mirrors repeated Ctrl+U as one accumulated clipboard entry", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);

	let before = sync.top();
	ring.push("cd", { prepend: true, accumulate: false });
	sync.afterKey(before);

	before = sync.top();
	ring.push("ab", { prepend: true, accumulate: true });
	sync.afterKey(before);

	assert.deepEqual(clipboard.writes, ["cd", "abcd"]);
	assert.equal(ring.length, 1);
	assert.equal(clipboard.value, "abcd");
});

test("mirrors mixed Ctrl+U then Ctrl+K accumulation", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);

	let before = sync.top();
	ring.push("tail", { prepend: true, accumulate: false });
	sync.afterKey(before);

	before = sync.top();
	ring.push("more", { prepend: false, accumulate: true });
	sync.afterKey(before);

	assert.equal(clipboard.value, "tailmore");
});

test("does not write when the key left the ring unchanged", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);
	ring.push("kept", { prepend: false });

	sync.afterKey(sync.top());

	assert.deepEqual(clipboard.writes, []);
});

test("seeds the ring from an external clipboard copy before yanking", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);
	ring.push("older", { prepend: false });
	clipboard.value = "external";

	sync.beforeYank();

	assert.equal(sync.top(), "external");
	assert.equal(ring.length, 2);
});

test("does not duplicate a clipboard entry the ring already has on top", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);
	ring.push("same", { prepend: false });
	clipboard.value = "same";

	sync.beforeYank();

	assert.equal(ring.length, 1);
});

test("ignores an empty clipboard before yanking", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);

	sync.beforeYank();

	assert.equal(ring.length, 0);
});

test("mirrors the cycled entry after yank-pop", () => {
	const ring = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const sync = new KillRingClipboardSync(ring, clipboard);
	ring.push("a", { prepend: false });
	ring.push("b", { prepend: false });
	ring.push("c", { prepend: false });

	const before = sync.top();
	ring.rotate();
	sync.afterKey(before);

	assert.equal(clipboard.value, "b");
});

test("expands paste markers in a single pass and keeps unknown markers", () => {
	const pastes = new Map<number, string>([
		[1, "first [paste #2 10 chars]"],
		[2, "second"],
		[3, "third"],
	]);

	const expanded = expandPasteMarkers(
		"a [paste #1 1167 chars] b [paste #2 +12 lines] c [paste #3] d [paste #9 5 chars]",
		pastes,
	);

	assert.equal(expanded, "a first [paste #2 10 chars] b second c third d [paste #9 5 chars]");
});

test("preserves dollar replacement patterns inside pasted text", () => {
	const pastes = new Map<number, string>([[1, "$& $` $' $1"]]);

	assert.equal(expandPasteMarkers("x [paste #1 1167 chars] y", pastes), "x $& $` $' $1 y");
});

test("expands killed paste markers into the ring and clipboard", () => {
	const rawRing = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const pastes = new Map<number, string>([[1, "full pasted body"]]);
	const editorRing = expandKillRingPushes(rawRing, () => pastes);
	const sync = new KillRingClipboardSync(rawRing, clipboard);

	const before = sync.top();
	editorRing.push("prefix [paste #1 1167 chars] suffix", { prepend: true, accumulate: false });
	sync.afterKey(before);

	assert.equal(rawRing.peek(), "prefix full pasted body suffix");
	assert.equal(clipboard.value, "prefix full pasted body suffix");
});

test("does not re-expand marker-like text from earlier accumulated kills", () => {
	const rawRing = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const pastes = new Map<number, string>([
		[1, "contains [paste #2 10 chars]"],
		[2, "SHOULD NOT APPEAR"],
	]);
	const editorRing = expandKillRingPushes(rawRing, () => pastes);
	const sync = new KillRingClipboardSync(rawRing, clipboard);

	let before = sync.top();
	editorRing.push("[paste #1 1167 chars]", { prepend: true, accumulate: false });
	sync.afterKey(before);

	before = sync.top();
	editorRing.push("lead ", { prepend: true, accumulate: true });
	sync.afterKey(before);

	assert.equal(rawRing.peek(), "lead contains [paste #2 10 chars]");
	assert.equal(clipboard.value, "lead contains [paste #2 10 chars]");
});

test("reads the current pastes map after undo replaces the reference", () => {
	const rawRing = new FakeKillRing();
	let pastes = new Map<number, string>([[1, "old"]]);
	const editorRing = expandKillRingPushes(rawRing, () => pastes);

	pastes = new Map<number, string>([[1, "restored"]]);
	editorRing.push("[paste #1 1167 chars]", { prepend: false, accumulate: false });

	assert.equal(rawRing.peek(), "restored");
});

test("does not expand marker text copied from the external clipboard on yank", () => {
	const rawRing = new FakeKillRing();
	const clipboard = new FakeClipboard();
	const pastes = new Map<number, string>([[1, "unrelated active paste"]]);
	expandKillRingPushes(rawRing, () => pastes);
	const sync = new KillRingClipboardSync(rawRing, clipboard);
	clipboard.value = "[paste #1 1167 chars]";

	sync.beforeYank();

	assert.equal(rawRing.peek(), "[paste #1 1167 chars]");
});

test("keeps short yanks inline without touching the paste store", () => {
	const store: PasteStore = { pastes: new Map(), pasteCounter: 0 };

	assert.equal(collapseLargeYank("a".repeat(1000), store), undefined);
	assert.equal(collapseLargeYank(Array(10).fill("line").join("\n"), store), undefined);
	assert.equal(store.pastes.size, 0);
	assert.equal(store.pasteCounter, 0);
});

test("collapses yanks over 1000 chars into a char-count paste marker", () => {
	const store: PasteStore = { pastes: new Map(), pasteCounter: 0 };
	const body = "A".repeat(1167);

	const collapsed = collapseLargeYank(body, store);

	assert.deepEqual(collapsed, { id: 1, marker: "[paste #1 1167 chars]" });
	assert.equal(store.pastes.get(1), body);
	assert.equal(store.pasteCounter, 1);
});

test("collapses yanks over 10 lines into a line-count paste marker", () => {
	const store: PasteStore = { pastes: new Map(), pasteCounter: 0 };
	const body = Array(11).fill("x").join("\r\n");

	const collapsed = collapseLargeYank(body, store);

	assert.deepEqual(collapsed, { id: 1, marker: "[paste #1 +11 lines]" });
	assert.equal(store.pastes.get(1), Array(11).fill("x").join("\n"));
});

test("removes collapsed yank entries and only rolls back the latest counter", () => {
	const store: PasteStore = {
		pastes: new Map([
			[1, "first"],
			[2, "second"],
		]),
		pasteCounter: 2,
	};

	removeCollapsedYank(2, store);
	assert.equal(store.pastes.has(2), false);
	assert.equal(store.pasteCounter, 1);

	store.pastes.set(2, "newer");
	store.pasteCounter = 2;
	removeCollapsedYank(1, store);
	assert.equal(store.pastes.has(1), false);
	assert.equal(store.pasteCounter, 2);
});
