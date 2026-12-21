#!/bin/sh
launchctl bootout "gui/$(id -u)/com.todolist.runner" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.todolist.runner.plist"
echo "제거됨."
