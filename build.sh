#!/bin/sh
set -eu
cd "$(dirname "$0")"
{
  printf '%s\n' '// Variables used by Scriptable.' '// These must be at the very top of the file. Do not edit.' '// icon-color: green; icon-glyph: globe;' ''
  cat src/core.js
  printf '\n'
  cat src/widget.js
} > overlap-radar.js
node --input-type=module --check < overlap-radar.js
