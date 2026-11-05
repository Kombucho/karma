#!/bin/zsh
# Daily wallet memory, run on the Mac by launchd (~/Library/LaunchAgents/wtf.karma.memory.plist, weekdays 10:00 local, when the Mac is awake), from an
# installed copy: cp scripts/local/daily-memory.sh "~/Library/Application Support/karma/" after editing.
# Works in its own clone at ~/karma-memory, outside ~/Desktop: macOS privacy protection blocks launchd jobs from
# working inside Desktop folders. That clone has its own node_modules, cache and a chmod-600 copy of .env.local, and
# never touches files being edited in the main checkout.
#   1. side-wallet hunt: today's 25-caller slice of a 100-caller priority pool (SIDE_ROTATE), so ~4 days per pass
#   2. /proof rebuilt from wallet memory
#   3. crews across coins rebuilt from every stored scan and memory
#   4. pump.fun X links: 400 more profiles of the follow-graph crawl (resumes from .cache, re-reads 30d-old ones)
#   5. callers re-read: the 40 most overdue graded callers (new calls, open calls now settled)
#   5b. relationships between wallets: the lead-up rounds (no prices, the edges don't need them) over the hunt's cached
#      trades, then every rel: row rebuilt (scripts/relations.ts; refuses to shrink by half). Lives in the store, not seed/
#   6. X links from GMGN's OpenAPI: wallets whose owner bound an X account on GMGN (seed/gmgn_x.json)
#   6b. the receipts rebuilt over the callers re-read in step 5 (seed/receipts.json, the home RECEIPTS tile and /receipts)
#   7. seed/ results committed and pushed to main (Vercel redeploys)
# Log: ~/Library/Logs/karma-memory.log. Run by hand: zsh scripts/local/daily-memory.sh
set -u
WT="${KARMA_MEMORY_WT:-$HOME/karma-memory}"
NODE_BIN="${KARMA_NODE_BIN:-$HOME/.local/share/fnm/node-versions/v22.22.1/installation/bin}"
export PATH="$NODE_BIN:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export SIDE_CALLERS="${SIDE_CALLERS:-25}" SIDE_CALLS="${SIDE_CALLS:-30}" SIDE_ROTATE=1

echo "== $(date -u +%FT%TZ) daily memory start"
cd "$WT" || { echo "no worktree at $WT"; exit 1; }
git fetch -q origin main && git checkout -q --detach origin/main || { echo "git sync failed"; exit 1; }
# Dependencies follow the lockfile: reinstall only when it changed since the last run.
lock=$(shasum package-lock.json | cut -d' ' -f1)
[[ "$(cat .lock-installed 2>/dev/null)" == "$lock" ]] || { npm ci --silent && echo "$lock" > .lock-installed; }

# caffeinate: keep the Mac awake for the run (it can take a couple of hours).
# Side-wallet hunt paused 2026-10-20 (Pedro). SIDE_HUNT=1 runs it.
if [[ "${SIDE_HUNT:-0}" == "1" ]]; then caffeinate -i npm run -s side-wallets || echo "side-wallets failed (continuing)"; else echo "side-wallet hunt paused"; fi
npm run -s proof || echo "proof failed (continuing)"
npm run -s co-crews || echo "co-crews failed (continuing)"
PUMPX_MAX=400 caffeinate -i npm run -s harvest-pump-x || echo "harvest-pump-x failed (continuing)"
# Callers keep calling after they're graded and open calls settle a day later: re-read the most overdue (settled
# calls reused, only new and open ones priced) so grades, the board and the lead-up read current records.
REFRESH_MAX=40 REFRESH_MINUTES=60 caffeinate -i npm run -s refresh-callers || echo "refresh-callers failed (continuing)"
{ npx tsx scripts/lead-up.ts --no-price && caffeinate -i npm run -s relations; } || echo "relations failed (continuing)"
# X links from GMGN's OpenAPI (needs GMGN_API_KEY in the clone's .env.local): pump.fun refuses its follow graph since Oct 2026.
GMGNX_MAX=1500 caffeinate -i npm run -s harvest-gmgn-x || echo "harvest-gmgn-x failed (continuing)"
# The receipts: grades set on each caller's earlier calls, checked on the later ones, over the newest stored records.
npm run -s receipts || echo "receipts failed (continuing)"

git add seed/side_wallets.json seed/proof.json seed/co_crews.json seed/pump_x.json seed/gmgn_x.json seed/receipts.json
if git diff --cached --quiet; then
  echo "no change"
else
  git commit -q -m "Daily wallet memory: side-wallet hunt (${SIDE_CALLERS} callers), the proof, crews across coins, pump.fun X links and the receipts rebuilt"
  # seed/ files are rebuilt whole from the store each run: on a conflict this run's copy wins (-X theirs in a rebase).
  git pull -q --rebase -X theirs origin main && git push -q origin HEAD:main && echo "pushed $(git rev-parse --short HEAD)"
fi
echo "== $(date -u +%FT%TZ) daily memory done"
