# Pacing wrapper for the vhs recording (marketing/demo.tape).
#
# `pacto demo` prints its whole report in well under a second — too fast to
# watch. This wrapper runs the REAL command and replays its output line by line
# at reading speed, lingering on the money lines (blame, minimized
# counterexample, verdicts). Nothing about the output is staged or edited.
#
# FORCE_COLOR=1: the CLI only emits ANSI color to a TTY, but here its output is
# piped into awk (not a TTY), so we force color on — the terminal being recorded
# renders it. Written .report.md / .json files stay plain (they don't go through
# this path).
#
# Usage (from the repo root):
#   source marketing/demo-pace.sh
#   pacto demo
#
# The tape sources this file in a hidden step, so the recording shows the
# command a user of the published package would type: `pacto demo`.

pacto() {
  FORCE_COLOR=1 node bin/pacto.js "$@" | awk '
    {
      print; fflush();
      extra = 0;
      if      ($0 ~ /THE ERROR IS HERE/)         extra = 1.1;
      else if ($0 ~ /minimized counterexample/)  extra = 0.9;
      else if ($0 ~ /REJECTED|APPROVED/)         extra = 1.3;
      else if ($0 ~ /RUN [12]\/2/)               extra = 0.5;
      base = ($0 == "" ? 0.05 : 0.13);
      system("sleep " base + extra);
    }'
}
