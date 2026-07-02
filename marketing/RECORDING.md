# Recording the demo GIF

The tape is ready — `vhs` just wasn't installed on this machine when it
shipped, so nothing has been rendered yet. Everything below is the path from
zero to a publishable GIF.

## 1. Install vhs

```sh
brew install vhs   # pulls ttyd + ffmpeg as dependencies
```

(No npm dependencies involved — vhs is a standalone recording tool by Charm:
<https://github.com/charmbracelet/vhs>.)

## 2. Render

```sh
cd <repo root>            # paths in the tape are relative to the root
vhs marketing/demo.tape
```

Outputs land in `marketing/`: `demo.gif`, `demo.mp4`, `demo.webm`.
The gif is for the GitHub README; mp4/webm are for the landing page
(`site/`, when it exists) — they are ~10x smaller than the gif.

## 3. Check before publishing

- [ ] Total length ~31s (acceptance window: 25–40s — punchy, not the old 70s).
- [ ] Color rendered: green passes, red `❌ REJECTED`, amber `⚠️`, dim tainted/
      secondary lines, cyan section headers. The CLI colors its report on a TTY;
      demo-pace.sh forces it on through the pacing pipe (`FORCE_COLOR=1`).
- [ ] The recording ENDS on the verdict: `⚠️ APPROVED WITH WARNINGS` visible
      in the final frame, after the `❌ REJECTED` of run 1 earlier.
- [ ] `← THE ERROR IS HERE` and the 2-step minimized counterexample got their
      lingering pauses (the pacing script handles this — just confirm).
- [ ] No line wrapped. The widest report line is 142 chars; the tape's
      1280px/14pt terminal fits ~146. If something wraps, raise `Set Width`.
- [ ] The output wasn't cut at the end. If it was, the machine paced slower
      than measured — raise the `Sleep 26s` in the tape and re-render.
- [ ] File size: GitHub renders README gifs best under ~10 MB. Run the gifsicle
      step from the tape header (`-O3 --lossy=90 --colors 160` got 14 MB → 8.5 MB).
      If still heavy, lower `Set Framerate` to 20 or shrink `Set Width`/`FontSize`
      proportionally (keep ≥146 columns), and re-render.

## 4. Notes

- **Paths in the recording.** Rendered from the repo root, the report header
  prints repo-relative paths (`contract : examples/order-bot/contract.md`) —
  nothing to clean up. Absolute paths would only appear if the tape were run
  from a directory unrelated to the repo, so render from the repo root.
- **Why the visible command is `pacto demo`.** A hidden step sources
  `marketing/demo-pace.sh`, which defines a `pacto` function wrapping
  `node bin/pacto.js` with line-by-line pacing (the raw demo prints in <1s).
  `pacto demo` is exactly the command an installed user runs; the output is
  the real thing, byte-identical, just slowed to reading speed.
- **Determinism.** Fixed seed (0xC0FFEE), no AI, no network — re-rendering
  produces the same report, so the gif never goes stale unless the report
  format changes. If `src/report.js` or the demo output changes, re-measure
  the paced duration (`time (source marketing/demo-pace.sh && pacto demo)`)
  and update the tape's Sleep and this file.
