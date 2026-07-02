# Pacing wrapper for the vhs recording (marketing/demo.tape).
#
# `pacto demo` prints its whole report in under a second — too fast to watch.
# This wrapper runs the REAL command and replays its output line by line at
# reading speed, lingering on the money lines (blame, minimized
# counterexample, verdicts). Nothing about the output is staged or edited.
#
# Usage (from the repo root):
#   source marketing/demo-pace.sh
#   pacto demo
#
# The tape sources this file in a hidden step, so the recording shows the
# command a user of the published package would type: `pacto demo`.

pacto() {
  node bin/pacto.js "$@" | awk '
    {
      print; fflush();
      extra = 0;
      if      ($0 ~ /THE ERROR IS HERE/)         extra = 1.6;
      else if ($0 ~ /minimized counterexample/)  extra = 1.2;
      else if ($0 ~ /REJECTED|APPROVED/)         extra = 1.8;
      else if ($0 ~ /RUN [12]\/2/)               extra = 1.0;
      base = ($0 == "" ? 0.18 : 0.38);
      system("sleep " base + extra);
    }'
}
