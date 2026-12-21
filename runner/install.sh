#!/bin/sh
# Install the runner as a launchd agent so it starts at login and restarts if
# it crashes. Run again after moving the repo or changing node/claude.
set -e
RUNNER="$(cd "$(dirname "$0")" && pwd)"
NODE="$(command -v node)"
DEST="$HOME/Library/LaunchAgents/com.todolist.runner.plist"
command -v claude >/dev/null || { echo "claude CLI가 PATH에 없어요"; exit 1; }

sed -e "s#__NODE__#$NODE#g" -e "s#__RUNNER__#$RUNNER#g" \
    -e "s#__PATH__#$PATH#g" -e "s#__HOME__#$HOME#g" \
    "$RUNNER/com.todolist.runner.plist" > "$DEST"

launchctl bootout "gui/$(id -u)/com.todolist.runner" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DEST"
echo "설치됨. 로그: tail -f ~/Library/Logs/todolist-runner.log"
