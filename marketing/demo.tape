# Pacto demo — vhs tape
# =====================
#
# HOW TO RENDER (see marketing/RECORDING.md for the full checklist):
#
#   brew install vhs          # pulls ttyd + ffmpeg; no npm deps involved
#   cd <repo root>            # the tape uses paths relative to the root
#   vhs marketing/demo.tape   # writes demo.gif / demo.mp4 / demo.webm
#                             # into marketing/
#
# WHAT IT RECORDS: `pacto demo` — one contract, two implementations. The gate
# rejects the buggy bot with stage-level blame and a minimized 2-step
# counterexample, then approves the fix. Same seed, same verdict, every time.
#
# The demo prints its report in under a second, so a hidden step sources
# marketing/demo-pace.sh: it runs the real command and replays the output at
# reading speed, pausing on blame lines and verdicts. Nothing is staged.
#
# TIMING (measured 2026-07-02): paced output takes ~57s; with the intro and
# the final hold the recording lands at ~70s and ENDS ON THE VERDICT
# (⚠️ APPROVED WITH WARNINGS on screen, mid-frame). If a machine paces
# slower and the output gets cut, raise the 62s Sleep below.

Output marketing/demo.gif
Output marketing/demo.mp4
Output marketing/demo.webm

Require node

Set Shell "bash"
Set FontSize 14
Set Width 1280
Set Height 640
Set Padding 24
Set TypingSpeed 65ms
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
Sleep 600ms
Enter

# The paced output runs ~57s. This sleep must outlast it (margin included).
Sleep 62s

# Hold the final frame: the VERDICT stays on screen.
Sleep 6s
