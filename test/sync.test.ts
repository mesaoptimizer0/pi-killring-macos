import assert from "node:assert/strict";
import { test } from "node:test";
import { KillRingClipboardSync, type Clipboard, type KillRingLike } from "../extensions/lib/sync.ts";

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
