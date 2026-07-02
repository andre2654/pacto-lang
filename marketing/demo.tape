# Pacto demo — vhs tape
# =====================
#
# HOW TO RENDER (see marketing/RECORDING.md for the full checklist):
#
#   brew install vhs gifsicle   # vhs pulls ttyd + ffmpeg
#   cd <repo root>              # the tape uses paths relative to the root
#   vhs marketing/demo.tape     # writes demo.gif / demo.mp4 / demo.webm
#   gifsicle -O3 --lossy=80 --colors 200 marketing/demo.gif \
#     -o marketing/demo.gif     # keep the gif under GitHub's ~10 MB inline budget
#
# WHAT IT RECORDS: `pacto demo` — one contract, two implementations. The gate
# rejects the buggy bot with stage-level blame and a minimized 2-step
# counterexample, then approves the fix. Same seed, same verdict, every time.
# The CLI colors its report (green pass / red REJECTED / amber unchecked / dim
# tainted) when writing to a terminal; marketing/demo-pace.sh forces that color
# on through the pacing pipe and replays the output at reading speed.
#
# TIMING (measured 2026-07-02): paced output ~25s; with intro + final hold the
# recording lands at ~31s and ENDS ON THE VERDICT. If a machine paces slower and
# the output gets cut, raise the "Sleep 26s" below.

Output marketing/demo.gif
Output marketing/demo.mp4
Output marketing/demo.webm

Require node

Set Theme "Catppuccin Mocha"
Set Shell "bash"
Set FontSize 14
Set Width 1280
Set Height 640
Set Padding 26
Set TypingSpeed 60ms
Set Framerate 24

# Hidden setup: pacing wrapper + clean screen. The visible command is
# `pacto demo` — exactly what a user of the published package types.
Hide
Type "source marketing/demo-pace.sh && clear"
Enter
Sleep 500ms
Show

Sleep 1.2s
Type "pacto demo"
Sleep 500ms
Enter

# The paced output runs ~25s. This sleep must outlast it (margin included).
Sleep 26s

# Hold the final frame: the VERDICT stays on screen.
Sleep 3s
