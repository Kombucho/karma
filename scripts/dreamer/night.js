export const meta = {
  name: 'karma-dreamer-night',
  description: 'Karma dreamer night: 3 dream-work dreamers (labels stripped), preconscious translator + censor, ego tester + leak monitor, superego',
  phases: [
    { title: 'Unconscious', detail: 'condensation, displacement, the repressed (labels stripped)', model: 'sonnet' },
    { title: 'Preconscious', detail: 'translator then censor', model: 'sonnet' },
    { title: 'Ego', detail: 'reality test on the waking half vs shuffled null, then leak monitor', model: 'sonnet' },
    { title: 'Superego', detail: 'harm, actionability, plain language', model: 'sonnet' },
  ],
}

// Run from Claude Code: Workflow({scriptPath: 'scripts/dreamer/night.js', args: {dir, memdir, journal}}). See data/lab/dreams/README.md.
const DIR = args.dir
const MEM = args.memdir
const JOURNAL = args.journal // data/lab/dreams: earlier nights. Only the censor reads it, after the dream, to mark what came back.
const M = 'sonnet'

const COMMON = `Material lives in ${DIR}. Read ${DIR}/README.md first. Data is every coin (mostly Solana pump.fun memecoins) that the Karma app and its research twin Dexter recorded: Karma scans with wallets and roles, caller calls with every wallet that bought before the call, hunter reads, and sweep reads with holder stats. Wallet addresses are public on-chain data. Files are ndjson (one JSON record per line) and too big to read whole: explore them with python3 -I scripts. Write any scratch scripts under ${DIR}/work/ (create it). Do not modify any file in ${DIR} except under work/ and tests/.`

const FRAG = {
  type: 'object',
  properties: {
    fragments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          image: { type: 'string', description: 'the dream image, one or two sentences, concrete, no explanation' },
          traces: { type: 'array', items: { type: 'string' }, description: 'exact mints, wallets, field names or values the image is made of' },
          count: { type: 'string', description: 'how many coins/wallets carry the trace, as counted in the data' },
        },
        required: ['image', 'traces', 'count'],
      },
    },
  },
  required: ['fragments'],
}

const DREAMERS = [
  {
    key: 'condensation',
    file: 'dream_records.ndjson',
    prompt: `Your mechanism is CONDENSATION. In a dream, many people collapse into one figure who carries a bit of each. Look for entities that share ANY trace (a wallet across scans and pre-call tapes, a funder, a creator, a caller, an entry second, a SOL amount, a supply percentage, an age, a routed_from, a handle, an also_in, a name fragment, a round number) and fuse them into one figure. Prefer fusions across coins and across distant dates. Follow chains: A shares X with B, B shares Y with C, so A-B-C is one figure. Count how many coins each figure touches.`,
  },
  {
    key: 'displacement',
    file: 'dream_records.ndjson',
    prompt: `Your mechanism is DISPLACEMENT. In a dream the emotional charge moves off the important thing onto a trivial detail. Ignore the obvious fields (top10_pct, sniper_pct, clusters, holder % supply, roles, big pre-call buyers). Spend your attention only on what looks unimportant: exact seconds (entry_t, after_launch_s, s_before_call_first_buy) and their last digits, exact SOL amounts and their decimals, wallet age_days, which sweep file a coin came from, discovered_via, the time of day and weekday of t, gaps between coins, string lengths, the ordering of wallets, decimals, symbols, names, logo urls, chart_ref, anything that looks like noise. Find where the trivial detail behaves oddly: clumps, repeats, impossible regularities, near-identical values across unrelated coins.`,
  },
  {
    key: 'repressed',
    file: 'dream_records.ndjson',
    prompt: `Your mechanism is THE RETURN OF THE REPRESSED. Work only on what the app's conscious rules set aside: in karma_store_scan the token_safety, market_structure, holder_entry, chart_ref, refusal_reasons, provisional/eligible flags, names/symbols/logos, and minor wallets (not top-ranked, under 0.5% of supply); in caller_call the dust pre-buyers (under 0.1 SOL) and the early ones (first buy more than 1 hour before the call), which the lead-up study cut off at 30 minutes; in sweep_read the launch_forensics, exit_impact_top10_price_left_pct, discovered_via, gmgn fields like entrapment and wash; in dexter_scan the aged wallets and crews_holding; and everywhere the fields that came back null, zero or empty, and the coins a scan refused. The conscious system decided none of this matters. Find what keeps coming back anyway: the same minor wallet in many coins, a null that only appears together with another null, a safety field that clusters, a refusal reason that repeats, a name pattern, a minor wallet whose entry timing mirrors a major one.`,
  },
]

phase('Unconscious')
const dreams = await parallel(DREAMERS.map(d => () =>
  agent(`You are one part of a dreamer: the unconscious, working by primary process. ${COMMON}
Read ONLY ${DIR}/${d.file} and README.md. Never open wake_records.ndjson, wake_labels.ndjson or dream_labels_SEALED.ndjson, and never look up outcomes or verdicts anywhere else (not in Karma's store, not in Dexter's folders). You have no idea which coins went well or badly, and that is the point.

${d.prompt}

Rules of the dream:
- Produce 8 to 14 fragments. Each is an IMAGE: what you saw, concrete, with the exact traces (mints, wallets, values) it is made of, and a count you actually measured.
- Never write "because", "suggests", "indicates", "likely", "this means". No explanations, no judgement of good or bad, no trading advice. Just the image.
- Strange is good. Previously unseen is the goal. But every trace must be real and checkable in the file.`,
    { label: `dream:${d.key}`, phase: 'Unconscious', schema: FRAG, model: M })
    .then(r => r && r.fragments.map((f, i) => ({ ...f, id: `${d.key}-${i + 1}`, mechanism: d.key })))))
const fragments = dreams.filter(Boolean).flat()
log(`${fragments.length} fragments dreamt (${dreams.map((d, i) => `${DREAMERS[i].key}: ${d ? d.length : 'failed'}`).join(', ')})`)

phase('Preconscious')
const HYP = {
  type: 'object',
  properties: {
    hypotheses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          from: { type: 'array', items: { type: 'string' }, description: 'fragment ids' },
          latent: { type: 'string', description: 'the latent content: what the image could mean about the market, in plain words' },
          operational: { type: 'string', description: 'exact computation over the JSON fields, runnable on another set of coins' },
          replication_test: { type: 'string', description: 'does the structure reappear in the waking half beyond a shuffled null; what is shuffled' },
          outcome_test: { type: 'string', description: 'if relevant: how coins with the trait vs without should differ on outcome.human / state; else "none"' },
          kills_it: { type: 'string', description: 'the result that would falsify it' },
        },
        required: ['id', 'from', 'latent', 'operational', 'replication_test', 'outcome_test', 'kills_it'],
      },
    },
  },
  required: ['hypotheses'],
}
const translated = await agent(`You are the preconscious translator in a dreamer. The unconscious dreamt these fragments over the dream half of a coin set. ${COMMON}
You may read dream_records.ndjson to check traces. Do NOT open wake_records.ndjson, wake_labels.ndjson or dream_labels_SEALED.ndjson.

Fragments:
${JSON.stringify(fragments, null, 1)}

Turn the manifest content into latent content: for each fragment, or several fragments that condense into one idea, write a testable hypothesis. Keep the strangeness, do not water it down into something already obvious, but make it computable: exact fields, thresholds fixed NOW (before anyone sees the waking data), and a shuffled null (e.g. shuffle wallets across coins keeping per-coin counts, shuffle timestamps within day, shuffle names). Drop fragments that are just artefacts of how the data was collected (e.g. a field the scanner always fills the same way) and say so in latent. Aim for 6 to 12 hypotheses.`,
  { label: 'preconscious:translator', phase: 'Preconscious', schema: HYP, model: M })

const CENSOR = {
  type: 'object',
  properties: {
    rulings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          ruling: { type: 'string', enum: ['novel', 'known', 'artefact'] },
          reason: { type: 'string', description: 'for known: which memory/code already holds it; for artefact: what produces it' },
          recurs: { type: 'string', description: 'id and date of the earlier night\'s hypothesis or fragment this one repeats, or "none"' },
        },
        required: ['id', 'ruling', 'reason', 'recurs'],
      },
    },
  },
  required: ['rulings'],
}
const censored = await agent(`You are the censor at the border of consciousness. Your job is to stop the dreamer from rediscovering what the Karma app already knows, and from mistaking scanner artefacts for patterns.
What Karma already knows: read ${MEM}/MEMORY.md and the memory files it points to that look relevant (sybil bundles, crews, lead-up rounds, dev karma, wallet memory, coin dissection, grade v5, fomo, holder mining). You may grep the code in /Users/Pedro/Desktop/03_Code/Karma/src/lib/karma (scoring.config.ts, checks.ts, engine/) to see what rules already exist. You may peek at ${DIR}/dream_records.ndjson to check how a field is produced, and grep Dexter's code in /Users/Pedro/Desktop/03_Code/Dexter/src (precall-wide.ts, the hunter) for what Dexter already measured. Do not open wake_*.ndjson or dream_labels_SEALED.ndjson.
Earlier nights: ${JOURNAL ? `read every *.json in ${JOURNAL} (fragments, hypotheses, rulings, what survived). For each hypothesis fill recurs: the earlier one it repeats (same mechanism, same wallets or same structure), or "none". A hypothesis that comes back on new coins without anyone asking is worth more than a fresh one; one that was killed before stays known unless it is now seen from a genuinely new angle.` : 'none (first night): recurs is "none".'}

Hypotheses:
${JSON.stringify(translated ? translated.hypotheses : [], null, 1)}

Rule each one: "known" (already a Karma rule, memory or measured finding: name it), "artefact" (comes from how the scanner records data, not from the market: say how), or "novel". Be strict on known: same idea in different words is known. But a known idea seen from a genuinely new angle (different field, different population) is novel.`,
  { label: 'preconscious:censor', phase: 'Preconscious', schema: CENSOR, model: M })

const rulings = new Map((censored ? censored.rulings : []).map(r => [r.id, r]))
const all = translated ? translated.hypotheses : []
const novel = all.filter(h => (rulings.get(h.id) || {}).ruling === 'novel')
log(`${all.length} hypotheses: ${novel.length} novel, ${all.length - novel.length} stopped by the censor`)

phase('Ego')
const TEST = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          script: { type: 'string', description: 'path of the test script' },
          dream_half: { type: 'string', description: 'effect size + null in the dream half (sealed labels allowed for outcome tests)' },
          waking_half: { type: 'string', description: 'effect size, null distribution (mean, 95th pct), p-value or CI, n, on the waking half' },
          outcome: { type: 'string', description: 'outcome difference with CI on waking half, or "not tested"' },
          verdict: { type: 'string', enum: ['replicates', 'replicates_no_outcome', 'fails', 'untestable'] },
          note: { type: 'string' },
        },
        required: ['id', 'script', 'dream_half', 'waking_half', 'outcome', 'verdict', 'note'],
      },
    },
  },
  required: ['results'],
}
const tested = novel.length ? await agent(`You are the ego: the reality principle. Hypotheses came out of a dream; most will be noise. Test each against reality with code, not opinion. ${COMMON}
For each hypothesis write a python script ${DIR}/tests/<id>.py (create tests/), run it with python3 -I, and report numbers.
- First compute it on the dream half (dream_records.ndjson; for outcome tests you may now open dream_labels_SEALED.ndjson). Then run the SAME code with the SAME thresholds on the waking half (wake_records.ndjson + wake_labels.ndjson). Do not tune anything after seeing the waking half. Join labels to records on (src, mint, t) or (mint, caller) for calls.
- Replication: compare the observed statistic to a shuffled null (at least 1000 shuffles, fixed seed), as the hypothesis specifies. Report observed, null mean, null 95th percentile, p.
- Outcome (only where outcome_test is not "none"): the best outcome is caller_call label (WIN vs LOSS/RUG/DUMP, NEUTRAL apart; settled). For karma_store_scan coins use trade.human (a $100 trade sim from first sight; many never traded: report with and without the fee-only -4 rows; trade.candle_step_s says how coarse the price path was) and trade.ath_confirmed / trade.fake_peak (a high counts only when lifetime volume reached half of it: never use a raw ATH as an outcome, a bot can print it in one trade). sweep_later peak/ret24 where present. Trait vs no trait: rate difference or mean difference with a bootstrap 90% CI.
- Multiple testing: there are ${novel.length} hypotheses, apply Bonferroni.
- verdict: replicates (structure beyond null on waking half AND outcome separates with CI excluding 0), replicates_no_outcome (structure real, outcome null or not tested), fails, untestable (say why).

Hypotheses:
${JSON.stringify(novel, null, 1)}`,
  { label: 'ego:tester', phase: 'Ego', schema: TEST, model: M }) : { results: [] }

const LEAK = {
  type: 'object',
  properties: {
    audits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          leak: { type: 'string', enum: ['clean', 'leaky', 'flawed'] },
          problem: { type: 'string' },
          corrected_verdict: { type: 'string', enum: ['replicates', 'replicates_no_outcome', 'fails', 'untestable'] },
        },
        required: ['id', 'leak', 'problem', 'corrected_verdict'],
      },
    },
  },
  required: ['audits'],
}
const audited = (tested && tested.results.length) ? await agent(`You are the leak monitor on the ego. Your default stance: the test is wrong until shown otherwise. ${COMMON}
Read each test script under ${DIR}/tests/ and its reported numbers, rerun anything you doubt. Look for:
- time leak: a field captured after first sight (stored scan refreshed later, flag scan_refreshed_later; the caller_call pre fields sol_sold_15min_after, s_after_call_first_sell, bought_again_after happen AFTER the call and must not be used to predict that call's outcome), outcomes defined over windows that differ between groups (the newest Karma store coins have hours, the oldest weeks), calendar regimes (check the material's date span), a raw pump.fun/GMGN ATH used as an outcome (printable by one trade; dossier.ath_mcap is one, ath_confirmed is not);
- coin leak: the same wallet or dev across halves making replication automatic rather than a new finding (say whether that is a flaw or the actual pattern);
- outcome leak: a trait that is itself a consequence of the price move;
- null too weak: a shuffle that breaks structure the real data must keep (per-coin counts, launch time), inflating significance;
- tuning after seeing the waking half, small n, Bonferroni skipped.
Results:
${JSON.stringify(tested.results, null, 1)}
Hypotheses:
${JSON.stringify(novel, null, 1)}`,
  { label: 'ego:leak-monitor', phase: 'Ego', schema: LEAK, model: M }) : { audits: [] }

const audit = new Map((audited ? audited.audits : []).map(a => [a.id, a]))
const survivors = (tested ? tested.results : []).filter(r => {
  const a = audit.get(r.id)
  const v = a ? a.corrected_verdict : r.verdict
  return v === 'replicates' || v === 'replicates_no_outcome'
})
log(`${survivors.length} survive the reality test`)

phase('Superego')
const SUPER = {
  type: 'object',
  properties: {
    judgements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          plain: { type: 'string', description: 'the finding in one plain sentence a newcomer understands' },
          harm: { type: 'string', description: 'could surfacing it mislabel a real person or wallet; what guard it needs' },
          use: { type: 'string', description: 'what Karma could do with it, or "nothing yet"' },
          ruling: { type: 'string', enum: ['admit', 'admit_with_guard', 'keep_in_journal'] },
        },
        required: ['id', 'plain', 'harm', 'use', 'ruling'],
      },
    },
  },
  required: ['judgements'],
}
const judged = survivors.length ? await agent(`You are the superego of the Karma dreamer: conscience and ideals. Karma grades Solana wallets and coins publicly; a wrong label hurts a real person, and Pedro wants every user-facing line in plain language a newcomer understands. For each finding that survived the reality test, judge: can it be said plainly, could it mislabel a real person (e.g. calling a busy trader a cabal), and what would Karma actually do with it. A finding with structure but no outcome separation can still be useful as a description, never as a prediction.
Findings:
${JSON.stringify(survivors.map(r => ({ ...r, hypothesis: novel.find(h => h.id === r.id), audit: audit.get(r.id) })), null, 1)}`,
  { label: 'superego', phase: 'Superego', schema: SUPER, model: M }) : { judgements: [] }

return { fragments, hypotheses: all, rulings: censored ? censored.rulings : [], tested: tested ? tested.results : [], audits: audited ? audited.audits : [], judgements: judged ? judged.judgements : [] }
