#!/usr/bin/env bash
# MCP for Blender (github.com/ahujasid/blender-mcp, PyPI "mcp-for-blender") for this project.
# The bridge talks to an add-on running inside Blender. If Blender isn't already serving the
# add-on, start it (on a virtual display when there is no screen), then run the bridge on stdio.
set -euo pipefail

VERSION=2.2.4
PORT="${BLENDER_PORT:-9876}"
BLENDER="${BLENDER_BIN:-$(command -v blender || echo /opt/blender-4.2.3-linux-x64/blender)}"
STATE="${XDG_STATE_HOME:-$HOME/.local/state}/raserz-blender-mcp"
LOG="$STATE/blender.log"

listening() { (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; }

if ! listening; then
  mkdir -p "$STATE/scripts/addons"
  # Use the add-on that ships with this exact bridge version.
  ADDON_DIR=$(uvx --quiet --from "mcp-for-blender==$VERSION" python -c 'import os, blender_mcp.bundled as b; print(os.path.dirname(b.__file__))')
  cp "$ADDON_DIR/addon.py" "$STATE/scripts/addons/blender_mcp_addon.py"
  # The add-on refuses `blender -b`; a GUI session auto-starts its server on load.
  if [ -z "${DISPLAY:-}" ] && command -v xvfb-run >/dev/null; then RUN=(xvfb-run -a); else RUN=(); fi
  BLENDER_USER_SCRIPTS="$STATE/scripts" nohup "${RUN[@]}" "$BLENDER" --addons blender_mcp_addon >"$LOG" 2>&1 &
  for _ in $(seq 1 90); do listening && break; sleep 1; done
  listening || echo "Blender MCP add-on did not start on port $PORT; see $LOG" >&2
fi

exec uvx --quiet --from "mcp-for-blender==$VERSION" mcp-for-blender
