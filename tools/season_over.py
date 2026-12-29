#!/usr/bin/env python3
"""Is the SHADYNASTY season over? Used by the scheduled workflows to drop to a weekly cadence in the offseason.
Same rule as hq7.js (offseason mode): over when the winners-bracket final (p = 1) has a winner, when the league status is
'complete' or 'pre_draft', or when the league is complete and next season's renewal exists. 'post_season' alone is NOT over.
Sleeper can lag writing w/l onto the bracket, so a missing final result is filled from that week's scored matchup points.
Prints 'true' or 'false'. On any Sleeper error it prints 'false' (keep the normal in-season cadence; never skip by mistake).
Usage: python3 tools/season_over.py [--github-output]   (also writes over=true/false to $GITHUB_OUTPUT)"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from league import resolve, _get, COMMISH

def filled(lg, br):
    br = [dict(m) for m in (br or [])]
    pws = int((lg.get('settings') or {}).get('playoff_week_start') or 15)
    last = int((lg.get('settings') or {}).get('last_scored_leg') or 0)
    res = {}
    for r in sorted({int(m['r']) for m in br}):
        wk, pts = pws + r - 1, None
        if wk <= last:
            pts = {m['roster_id']: float(m.get('points') or 0) for m in (_get('/league/%s/matchups/%d' % (lg['league_id'], wk)) or [])}
        for m in [m for m in br if int(m['r']) == r]:
            for side in ('t1', 't2'):
                f = m.get(side + '_from')
                if m.get(side) is None and f:
                    src = res.get(f.get('w') or f.get('l'))
                    if src and src.get('w') is not None:
                        m[side] = src['w'] if f.get('w') else src.get('l')
            if m.get('w') is None and pts and m.get('t1') is not None and m.get('t2') is not None:
                a, b = pts.get(m['t1']), pts.get(m['t2'])
                if a is not None and b is not None and a != b:
                    m['w'], m['l'] = (m['t1'], m['t2']) if a > b else (m['t2'], m['t1'])
            res[m['m']] = m
    return br

def season_over():
    lid = resolve()
    lg = _get('/league/' + lid)
    st = lg.get('status')
    if st in ('complete', 'pre_draft'):
        return True, 'league status %s' % st
    wb = filled(lg, _get('/league/%s/winners_bracket' % lid))
    fin = next((m for m in wb if m.get('p') == 1), None)
    if fin and fin.get('w'):
        return True, 'championship decided'
    return False, 'status %s, final not decided' % st

if __name__ == '__main__':
    try:
        over, why = season_over()
    except Exception as e:
        over, why = False, 'could not check Sleeper (%s); assuming in season' % e
    print('true' if over else 'false')
    print(why, file=sys.stderr)
    if '--github-output' in sys.argv and os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f:
            f.write('over=%s\n' % ('true' if over else 'false'))
