#!/bin/zsh -l
# Double-click to open the dashboard. Closing this window closes it; a send already
# in progress carries on.
cd "${0:A:h}/web" || exit 1
url=http://localhost:3000

# already running: just open it
if curl -s -o /dev/null $url; then open $url; exit; fi

[[ -d node_modules ]] || npm install || exit 1
[[ -f .env.local ]] || cp .env.example .env.local
npm run build || exit 1
(until curl -s -o /dev/null $url; do sleep 1; done; open $url) &
npm start
