"""Dreamer material: merge Karma's coins with Dexter's export, strip every label, split into a dream half and a waking half.

  python3 -I scripts/dreamer/build.py <karma.json> <dexter_export_dir> <out_dir> [outcomes.json]

karma.json         from scripts/dreamer/extract-karma.ts
dexter_export_dir  Dexter's ndjson export: dexter-karma-scans, dexter-precall-wide-tapes, dexter-hunter-reads-*,
                   and the quant sweep files it indexes (dexter-coin-index.ndjson lists their paths)
outcomes.json      optional: [{mint, ...trade sim}] for Karma coins (src/lib/karma/trader.ts), sealed with the labels

A coin belongs to the half of the 6-hour block where it FIRST appears in any source (alternating blocks), so no coin is
in both halves. Labels, readouts, call outcomes, trade results, later-price fields and backtest rows go to the label
files only. Night one (2026-10-21) found 18k backtest rows and peak/ret24 fields inside Dexter's sweep files: left in,
the dreamers would have "discovered" prices they were handed.
"""
import glob, json, os, sys
from datetime import datetime

LABELS = {'verdict', 'readout', 'label', 'signals', 'grade', 'score', 'tags', 'outcome', 'pnl', 'win', 'wins', 'karma_life',
          'karma_now', 'karma_chart', 'stage', 'vs_ath', 'human', 'hold', 'state', 'result', 'good', 'bad', 'flagged',
          'severity', 'market_severity', 'line'}
LATER = {'peak', 'ret24', 'hits', 'r', 'filled', 'rr1', 'plan_r', 'plan_filled', 'ath_mcap_usd', 'off_ath', 'why',
         'breakeven_drop_pct', 'blind', 'position', 'bucket', 'style', 'plan_style', 'confirmed', 'action', 'note', 'jev'}
BACKTEST = ('ichi-backtest', 'combo-backtest')
STATIC = ('name', 'symbol', 'creator', 'mint', 'chain', 'logo_url')
PRE = ['wallet', 'sol_bought_before', 's_before_call_first_buy', 'sol_sold_before', 'sol_sold_15min_after',
       's_after_call_first_sell', 'bought_again_after']


def ts(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return v / 1000 if v > 1e11 else v
    try:
        return datetime.fromisoformat(str(v).replace('Z', '+00:00')).timestamp()
    except ValueError:
        return None


def strip(x):
    if isinstance(x, dict):
        return {k: strip(v) for k, v in x.items() if k not in LABELS}
    if isinstance(x, list):
        return [strip(v) for v in x]
    return x


def nd(p):
    return [json.loads(l) for l in open(p) if l.strip()] if os.path.exists(p) else []


def main(karma_path, dex, out, outcomes_path=None):
    os.makedirs(out, exist_ok=True)
    trade = {o['mint']: o for o in json.load(open(outcomes_path))} if outcomes_path else {}
    recs, sealed = [], []

    for r in json.load(open(karma_path)):
        t = ts(r['run']['t'])
        refreshed = r['coin_scan_updated'] and ts(r['coin_scan_updated']) - t > 3600
        cs = {k: v for k, v in (r['coin_scan'] or {}).items() if (not refreshed or k in STATIC) and k != 'summary'}
        summary = r['run'].get('summary') or {}
        recs.append(strip({'src': 'karma_store_scan', 'mint': r['mint'], 't': t, 'scan_refreshed_later': bool(refreshed),
                           'headline': {k: v for k, v in summary.items() if k != 'readout'}, 'scan': cs,
                           'sightings': [{'wallet': s['wallet'], 'rank': s['rank'], 'pct': s['pct'], 'roles': s['roles'],
                                          'detail': {k: v for k, v in (s['detail'] or {}).items() if k != 'grade'}}
                                         for s in r['sightings']]}))
        sealed.append({'src': 'karma_store_scan', 'mint': r['mint'], 't': t, 'verdict': r['run'].get('verdict'),
                       'readout': summary.get('readout'), 'trade': trade.get(r['mint'])})

    for r in nd(f'{dex}/dexter-karma-scans.ndjson'):
        t = ts(r['scanned_at'])
        recs.append(strip({**r, 'src': 'dexter_scan', 't': t}))
        sealed.append({'src': 'dexter_scan', 'mint': r['mint'], 't': t, 'verdict': r['karma_scan'].get('verdict'),
                       'readout': r['karma_scan'].get('readout'), 'life_later': r.get('karma_life'),
                       'holders_vs_memory': r.get('karma_holders_vs_memory')})
    for r in nd(f'{dex}/dexter-precall-wide-tapes.ndjson'):
        t = ts(r['at'])
        rr = {k: v for k, v in r.items() if k != 'pre'}
        rr['pre'] = [dict(zip(PRE, p)) for p in r['pre']]
        recs.append(strip({**rr, 'src': 'caller_call', 't': t}))
        sealed.append({'src': 'caller_call', 'mint': r['mint'], 't': t, 'caller': r['caller'], 'label': r['label']})
    for f in glob.glob(f'{dex}/dexter-hunter-reads-*.ndjson'):
        for r in nd(f):
            t = ts(r['scanned_at'])
            recs.append(strip({**r, 'src': 'hunter_read', 't': t}))
            sealed.append({'src': 'hunter_read', 'mint': r['mint'], 't': t, 'score': r.get('score'), 'verdict': r.get('verdict')})

    # Sweep files, deduped by name (Dexter keeps copies in two folders; 'more-' files mirror others row for row).
    # Every sweep file in the folders the index points at, not only the files it lists (it indexes a subset of mints).
    dirs = {os.path.dirname(p) for r in nd(f'{dex}/dexter-coin-index.ndjson') for p in r['files']}
    files = {}
    for d in sorted(dirs):
        for p in sorted(glob.glob(f'{d}/*.json')):
            files.setdefault(os.path.basename(p), p)
    for name, p in sorted(files.items()):
        if name.startswith('more-') or not os.path.exists(p):
            continue
        try:
            d = json.load(open(p))
        except (ValueError, OSError):
            continue
        rows = d if isinstance(d, list) else [x for v in d.values() if isinstance(v, list) for x in v]
        file_at = ts(d.get('at') or d.get('generated_at') or d.get('as_of')) if isinstance(d, dict) else None
        for x in rows:
            if not (isinstance(x, dict) and 'mint' in x):
                continue
            t = ts(x.get('read_at') or x.get('at') or x.get('scanned_at') or x.get('t')) or file_at
            if t is None:
                continue
            if name.startswith(BACKTEST):
                sealed.append({'src': 'backtest_row', 'mint': x['mint'], 't': t, 'file': name, **x})
                continue
            later = {k: x[k] for k in x if k in LATER or k in LABELS}
            if later:
                sealed.append({'src': 'sweep_later', 'mint': x['mint'], 't': t, 'file': name, **later})
            recs.append(strip({k: v for k, v in x.items() if k not in LATER} | {'src': 'sweep_read', 'file': name, 't': t}))

    first = {}
    for r in recs:
        first[r['mint']] = min(first.get(r['mint'], 9e12), r['t'])
    half = lambda m: 'dream' if int(first.get(m, 0) // (6 * 3600)) % 2 == 0 else 'wake'
    for h, lab in (('dream', 'dream_labels_SEALED'), ('wake', 'wake_labels')):
        with open(f'{out}/{h}_records.ndjson', 'w') as f:
            for r in sorted((r for r in recs if half(r['mint']) == h), key=lambda r: r['t']):
                f.write(json.dumps(r) + '\n')
        with open(f'{out}/{lab}.ndjson', 'w') as f:
            for r in sealed:
                if r['mint'] in first and half(r['mint']) == h:
                    f.write(json.dumps(r) + '\n')
        n = sum(1 for m in first if half(m) == h)
        print(f'{h}: {n} coins')


if __name__ == '__main__':
    main(*sys.argv[1:5])
