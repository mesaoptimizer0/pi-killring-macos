# pi-killring-macos

It's a [pi](https://pi.dev) extension that allows bidirectional sync of the native input clipboard of pi's TUI with the macOS desktop clipboard.

By default, a pi process has its own internal clipboard that stores any cut or copied text inside it. This prevents other pi processes or any other macOS application from accessing the text.

## Install

```sh
pi install https://github.com/mesaoptimizer0/pi-killring-macos
```

## How it behaves

`Ctrl-K` cuts (or 'kills') the text into pi's [kill ring](https://github.com/earendil-works/pi/blob/main/packages/tui/src/kill-ring.ts) and copies it to the macOS clipboard via `pbcopy` (`Ctrl-W` and `Alt-D` do this too).

After three consecutive `Ctrl-U` actions, you have one clipboard entry that contains all the text that was killed.

`Alt-Y` changes the clipboard to point to a previous entry in the pi clipboard history, and then syncs it via `pbcopy` to the macOS clipboard.

When you press `Ctrl-Y`, the extension gets the latest cut or copied text from the macOS clipboard using `pbpaste` if it isn't empty, and then pastes it into the pi input box at the cursor.

You can clear your macOS clipboard and it doesn't affect your pi kill ring, because if `pbpaste` sees an empty clipboard, it doesn't override the pi clipboard entry.

If `pbcopy` and `pbpaste` aren't installed or fail, writes are silently skipped and reads return empty, and pi keeps working, just without bidirectional clipboard sync.

The extension only supports macOS with `pbcopy` and `pbpaste` (plain text only) and while you can install the extension on a Linux or Windows machine, pi will simply not do any bidirectional clipboard sync, even if pi will still work as expected.

## Tests

```sh
npm test
```

## License

MIT + NO CLAUDE License (MITNC-1.0), Copyright 2026 mesaoptimizer. See [LICENSE](LICENSE).
