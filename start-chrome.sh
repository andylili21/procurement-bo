#!/bin/bash
# 启动调试模式 Chrome，与日常 Chrome 并行运行
# 使用独立的用户数据目录，不影响日常浏览
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-cdp \
  --no-first-run \
  --no-default-browser-check \
  --new-window
