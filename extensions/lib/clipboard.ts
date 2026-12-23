import { execFileSync } from "node:child_process";
import type { Clipboard } from "./sync.ts";

/** macOS clipboard via pbcopy / pbpaste. */
export class MacOsClipboard implements Clipboard {
	read(): string {
		try {
			return execFileSync("pbpaste", [], { encoding: "utf8" });
		} catch {
			return "";
		}
	}

	write(text: string): void {
		try {
			execFileSync("pbcopy", [], { input: text });
		} catch {
			// Clipboard tool missing: editing keeps working, sync is a no-op.
		}
	}
}

/** macOS clipboard on darwin, an inert clipboard elsewhere. */
export function systemClipboard(): Clipboard {
	if (process.platform === "darwin") return new MacOsClipboard();
	return {
		read: () => "",
		write: () => {},
	};
}
