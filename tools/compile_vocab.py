#!/usr/bin/env python3
"""Compile tools/source/pNN.txt (one entry per line) into data/vocabulary.json + data/vocabulary.js.

Line format:  Italian|grammar|Persian|Italian example (target in *stars*)|Persian example
Grammar codes: nm:pl | nm:sg,pl | nf:... (pl suffix !f => plural takes feminine article),
               a4[:base] | a2 | ai | a:msg,fsg,mpl,fpl | v:ARE|ERE|IRE[=infinitive]
               adv prep conj pron intj det loc phr
A line '#LEZIONE n' starts lesson n.
"""
import json, re, glob, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'source')
VOWELS = 'aeiouàèéìòùh'
PROPER = {'Eurispes', 'UE', 'Unione Europea'}
IRREG_PL = {'carico': ('carichi', 'cariche')}

def lo_needed(w):
    w = w.lower()
    return bool(re.match(r'^(z|gn|ps|pn|x|y|s[^aeiou\W])', w)) or w.startswith('sc')

def art_sg(gender, w):
    w0 = w.lower()
    if gender == 'm':
        if w0[0] in 'aeiouàèéìòù': return "l'"
        if lo_needed(w0): return 'lo'
        return 'il'
    if w0[0] in 'aeiouàèéìòù': return "l'"
    return 'la'

def art_pl(gender, w):
    w0 = w.lower()
    if gender == 'f': return 'le'
    if w0[0] in 'aeiouàèéìòù' or lo_needed(w0): return 'gli'
    return 'i'

def join(a, w): return a + w if a.endswith("'") else a + ' ' + w

LEAD = re.compile(r"^(il|lo|la|le|gli|i|l'|un)\s*", re.I)
def strip_lead(s):
    s2 = s.strip()
    m = re.match(r"^(il |lo |la |le |gli |i |l')", s2, re.I)
    return s2[m.end():] if m else s2

def noun(hw, spec):
    gender = 'm' if spec.startswith('nm') else 'f'
    rest = spec.split(':', 1)[1] if ':' in spec else '='
    pl_flip = False
    if rest.endswith('!f'): pl_flip = True; rest = rest[:-2]
    low = lambda x: x if (not x or x[0].isupper() and (x.isupper() or ' ' in x or x in PROPER)) else x[0].lower() + x[1:]
    sg_only = False; pl_only = False
    if rest == '-':
        sg = strip_lead(hw).strip(); pl = None
    elif rest.startswith('@'):
        sg = None; pl = rest[1:].strip(); pl_only = True
    elif ',' in rest:
        sg, pl = [x.strip() for x in rest.split(',', 1)]
        if pl == '-': pl = None
    else:
        sg = strip_lead(hw).strip()
        pl = sg if rest == '=' else rest.strip()
    sg = None if sg is None else (sg if sg in PROPER or sg.isupper() else sg[0].lower() + sg[1:])
    pl = None if pl is None else (pl if pl.isupper() else pl[0].lower() + pl[1:])
    asg = art_sg(gender, sg) if sg else None
    apl = None
    if pl:
        apl = 'le' if pl_flip else art_pl(gender, pl)
    res = {'kind': 'noun', 'gender': gender, 'singular': sg, 'plural': pl,
           'articleSingular': asg, 'articlePlural': apl,
           'fullSingular': join(asg, sg) if sg else None, 'fullPlural': join(apl, pl) if pl else None,
           'pluralNote': 'plurale femminile irregolare (le)' if pl_flip else ('solo plurale (plural only)' if pl_only else ('senza plurale (no plural)' if pl is None else ''))}
    return res

def adj_forms_4(base):
    b = base
    if b in IRREG_PL:
        return [b, b[:-1] + 'a', IRREG_PL[b][0], IRREG_PL[b][1]]
    if b.endswith('io') and len(b) > 2:
        stem = b[:-2]
        if b.endswith('cio') or b.endswith('scio'):
            return [b, stem + 'ia', stem + 'i', stem + 'e']
        return [b, stem + 'ia', stem + 'i', stem + 'ie']
    if b.endswith('eo'):
        return [b, b[:-1] + 'a', b[:-2] + 'ei', b[:-1] + 'e']
    if b.endswith('co'):
        if b.endswith('ico'):
            return [b, b[:-1] + 'a', b[:-1][:-1] + 'ci', b[:-2] + 'che']
        return [b, b[:-1] + 'a', b[:-1] + 'hi', b[:-1] + 'he']
    if b.endswith('go'):
        return [b, b[:-1] + 'a', b[:-1] + 'hi', b[:-1] + 'he']
    if b.endswith('o'):
        return [b, b[:-1] + 'a', b[:-1] + 'i', b[:-1] + 'e']
    raise ValueError('bad a4 base ' + base)

def adjective(hw, spec):
    code, _, arg = spec.partition(':')
    tokens = hw.replace('/a', '').split()
    if code == 'a':
        forms = [x.strip() for x in arg.split(',')]
        prefix = suffix = ''
        sets = [('Masculine singular', forms[0]), ('Feminine singular', forms[1]),
                ('Masculine plural', forms[2]), ('Feminine plural', forms[3])]
        if forms[0] == forms[1]:
            sets = [('Singular (m/f)', forms[0]), ('Masculine plural', forms[2]), ('Feminine plural', forms[3])]
        return {'kind': 'adjective', 'pattern': 'ista', 'forms': [{'label': l, 'form': f} for l, f in sets]}
    if code == 'ai':
        w = strip_lead(tokens[0]).lower()
        return {'kind': 'adjective', 'pattern': 'invariable', 'forms': [{'label': 'Invariable', 'form': w}]}
    # a2 / a4
    base = arg.strip().lower() if arg else None
    if base:
        idx = 0
        for i, t in enumerate(tokens):
            tl = t.lower()
            if tl == base or tl.rstrip('aeio') == base.rstrip('aeio'):
                idx = i; break
        prefix = ' '.join(tokens[:idx]); suffix = ' '.join(tokens[idx + 1:])
        b = base
    else:
        prefix = ''; suffix = ' '.join(tokens[1:]); b = tokens[0].lower()
    def wrap(f):
        return ' '.join(x for x in [prefix.lower() if prefix else '', f, suffix] if x)
    if code == 'a2':
        if b.endswith('e'):
            sing, pl = b, b[:-1] + 'i'
        else:
            raise ValueError('a2 must end in -e: ' + hw)
        forms = [('Singular (m/f)', wrap(sing)), ('Plural (m/f)', wrap(pl))]
        return {'kind': 'adjective', 'pattern': 'two-form', 'forms': [{'label': l, 'form': f} for l, f in forms]}
    # a4
    if b.endswith('a') and not base:
        b = b[:-1] + 'o'
    ms, fs, mp, fp = adj_forms_4(b)
    forms = [('Masculine singular', wrap(ms)), ('Feminine singular', wrap(fs)),
             ('Masculine plural', wrap(mp)), ('Feminine plural', wrap(fp))]
    return {'kind': 'adjective', 'pattern': 'four-form', 'forms': [{'label': l, 'form': f} for l, f in forms]}

POS = {
    'nm': ('Nome', 'Noun'), 'nf': ('Nome', 'Noun'),
    'a': ('Aggettivo', 'Adjective'), 'a2': ('Aggettivo', 'Adjective'), 'a4': ('Aggettivo', 'Adjective'), 'ai': ('Aggettivo', 'Adjective'),
    'v': ('Verbo', 'Verb'), 'adv': ('Avverbio', 'Adverb'), 'prep': ('Preposizione', 'Preposition'),
    'conj': ('Congiunzione', 'Conjunction'), 'pron': ('Pronome', 'Pronoun'), 'intj': ('Interiezione', 'Interjection'),
    'det': ('Determinante', 'Determiner'), 'loc': ('Locuzione', 'Phrase / idiom'), 'phr': ('Espressione', 'Expression'),
}

def verb(hw, spec):
    code, _, arg = spec.partition(':')
    group, _, inf = arg.partition('=')
    first = hw.replace('/a', '').split()[0].lower().replace('’', "'")
    infinitive = inf or hw
    refl = ''
    check = (inf or first)
    if re.search(r'(rsi)$', check): refl = 'riflessivo / pronominale (reflexive / pronominal)'
    elif re.search(r'(rsene|rci)$', check): refl = 'pronominale (pronominal)'
    return {'kind': 'verb', 'infinitive': infinitive, 'group': '-' + group,
            'reflexive': refl}

def tts_text(hw):
    t = hw.replace('/a', '').replace('...', ', ').replace('’', "'")
    return t.strip()

def build():
    lessons = []; cur = None
    files = sorted(glob.glob(os.path.join(SRC, 'p*.txt')))
    errors = []
    for fn in files:
        for ln, line in enumerate(open(fn, encoding='utf8'), 1):
            line = line.rstrip('\n')
            if not line.strip(): continue
            m = re.match(r'#LEZIONE\s+(\d+)', line)
            if m:
                cur = {'number': int(m.group(1)), 'words': []}; lessons.append(cur); continue
            parts = line.split('|')
            if len(parts) != 5:
                errors.append(f'{os.path.basename(fn)}:{ln} fields={len(parts)}'); continue
            hw, spec, fa, exi, exf = [p.strip() for p in parts]
            code = spec.split(':')[0].split('=')[0]
            try:
                if code in ('nm', 'nf'):
                    g = noun(hw, spec)
                elif code in ('a', 'a2', 'a4', 'ai'):
                    g = adjective(hw, spec)
                elif code == 'v':
                    g = verb(hw, spec)
                else:
                    g = {'kind': code}
            except Exception as e:
                errors.append(f'{os.path.basename(fn)}:{ln} {hw}: {e}'); continue
            if exi.count('*') < 2: errors.append(f'{os.path.basename(fn)}:{ln} {hw}: example has no *target*')
            if not fa or not exf: errors.append(f'{os.path.basename(fn)}:{ln} {hw}: missing Persian')
            posKey = code
            it_pos, en_pos = POS[posKey]
            n = len(cur['words']) + 1
            w = {'id': f"L{cur['number']:02d}-{n:03d}", 'n': n, 'it': hw, 'fa': fa,
                 'pos': it_pos, 'posEn': en_pos, 'tts': tts_text(hw), 'grammar': g,
                 'example': {'it': exi, 'fa': exf, 'tts': re.sub(r'\*', '', exi).replace('’', "'")}}
            cur['words'].append(w)
    for L in lessons:
        L['id'] = f"L{L['number']:02d}"; L['title'] = f"Lezione {L['number']}"
        L['count'] = len(L['words'])
    return lessons, errors

if __name__ == '__main__':
    lessons, errors = build()
    if errors:
        print('\n'.join(errors)); sys.exit(1)
    total = sum(L['count'] for L in lessons)
    db = {'meta': {'title': 'Italian Vocabulary Master - A2', 'source': 'Nuovo Espresso 2 - Glossario (a cura di Mahshid Jaberi)',
                   'version': 1, 'totalWords': total, 'totalLessons': len(lessons)}, 'lessons': lessons}
    out = os.path.join(ROOT, 'data')
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'vocabulary.json'), 'w', encoding='utf8') as f:
        json.dump(db, f, ensure_ascii=False, indent=1)
    with open(os.path.join(out, 'vocabulary.js'), 'w', encoding='utf8') as f:
        f.write('/* Generated from vocabulary.json by tools/compile_vocab.py - do not edit by hand */\nwindow.VOCABULARY = ')
        json.dump(db, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print('OK', total, 'words,', len(lessons), 'lessons:', [L['count'] for L in lessons])
