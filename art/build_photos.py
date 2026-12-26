"""Turns the source photographs into the site's food photography, and writes the registry the site reads.
   python art/build_photos.py SRC_DIR MODEL_DIR WEB_DIR [slug ...]
SRC_DIR holds clones of the repositories in REPOS; only those the chosen dishes use are needed. Photos marked commons: are in art/commons. MODEL_DIR holds three files:
   github.com/isl-org/MiDaS          model-f6b98070.onnx       (MIT)           depth from a single photo
   github.com/danielgatis/rembg      isnet-general-use.onnx    (Apache-2.0)    cuts a dish out of its background
   github.com/xinntao/Real-ESRGAN    realesr-general-x4v3.pth  (BSD-3-Clause)  enlarges small photos
"""
import hashlib, json, os, re, subprocess, sys, urllib.parse
import cv2, numpy as np, onnxruntime as ort
SRC, MODELS, WEB = sys.argv[1:4]; ONLY = sys.argv[4:]
HERE = os.path.dirname(os.path.abspath(__file__))
REPOS = {'dinewise': ('dinewise', 'web/public/menu/{}.webp', 'rizwan-dev/dinewise'), 'vj': ('VJ-s-Indian-restaurant', 'public/images/{}.jpg', 'spinorgs/VJ-s-Indian-restaurant'),
         'saffron': ('saffron-and-stone-restaurant', 'src/assets/images/{}.webp', 'CoderWithSharingan/saffron-and-stone-restaurant'),
         'dishcover': ('dishcover', 'images/{}.avif', 'abinashspace/dishcover'), 'replate': ('replate', None, 'nextvibes7-code/replate-3')}
def git(repo, *a, text=False): return subprocess.run(['git', '-C', f'{SRC}/{REPOS[repo][0]}', *a], capture_output=True, text=text, check=True).stdout
BOOK = json.load(open(f'{HERE}/photos.json', encoding='utf8'))
USED = {v['src'][0].split(':')[0] for k, v in BOOK.items() if k[0] != '_' and (not ONLY or k.replace('scene:', '') in ONLY)}
TREE = {k: git(k, 'ls-tree', '-r', '--name-only', 'HEAD', text=True).split('\n') for k in REPOS if k in USED}
vj = {x['file'].rsplit('.', 1)[0]: x for x in json.loads(git('vj', 'show', 'HEAD:src/data/image-sources.json'))} if 'vj' in USED else {}
dish = {}
for line in git('dishcover', 'show', 'HEAD:images/CREDITS.md', text=True).split('\n') if 'dishcover' in USED else []:
    c = [x.strip() for x in line.split(' | ')]
    if len(c) >= 5: dish[c[0].lstrip('| ')] = (re.sub(r'\[(.*?)\].*', r'\1', c[3]), c[2], c[4].split(' ')[0])
rp = json.loads(git('replate', 'show', 'HEAD:' + next(f for f in TREE['replate'] if f.endswith('credits.json')))) if 'replate' in USED else {}

def load(ref):
    repo, name = ref.split(':')
    if repo == 'commons': return cv2.imread(f'{HERE}/commons/{name}.jpg') # a 1280-pixel copy from Wikimedia Commons
    pat = REPOS[repo][1]
    path = pat.format(name) if pat else next(f for f in TREE[repo] if f.endswith(f'/{name}.jpg') or f == f'{name}.jpg')
    data = git(repo, 'show', f'HEAD:{path}')
    if path.endswith('.avif'):
        tmp = '/tmp/_a.avif'; open(tmp, 'wb').write(data); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '/tmp/_a.png'], check=True); return cv2.imread('/tmp/_a.png')
    return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
def credit(slug, entry):
    ref = entry[0]; repo, name = ref.split(':')
    if len(entry) > 1: lic, who, src = entry[1:]
    elif repo == 'vj': x = vj[name]; assert 'AI' not in x['license'], name; lic, who, src = x['license'], x['photographer'], x['source']
    elif repo == 'dishcover': lic, who, src = dish[name]
    else:
        k = next(k for k in rp if k.split('/')[-1] == name); x = rp[k]; lic, who, src = x['license'], x['artist'], 'https://commons.wikimedia.org/wiki/File:' + urllib.parse.quote(x['file'].replace(' ', '_'))
    return {'slug': slug.replace('scene:', ''), 'license': lic, 'by': who, 'source': src, 'from': src if repo == 'commons' else f'https://github.com/{REPOS[repo][2]}'}

sys.path.insert(0, HERE); import studio; studio.init(MODELS)
book = BOOK; os.makedirs(f'{WEB}/public/photos', exist_ok=True)
webp = lambda p, im, q=82: cv2.imwrite(p, im, [cv2.IMWRITE_WEBP_QUALITY, q])
fit = lambda im, w: im if im.shape[1] <= w else cv2.resize(im, (w, round(im.shape[0]*w/im.shape[1])), interpolation=cv2.INTER_AREA)
NOTE = {'plate': 'Background darkened and colour graded', 'cut': 'Placed on a dark table and colour graded', 'bowl': 'Re-plated in a dark bowl and colour graded', 'scene': 'Colour graded'}
def tall(im, look):
    """A 4:5 version for upright panels. Bowls and cut-outs keep the whole dish, with more table above and below."""
    if look not in ('bowl', 'cut'): return cv2.resize(im[:, 320:1280], (1000, 1250), interpolation=cv2.INTER_AREA)
    im = cv2.resize(im, (1250, 938), interpolation=cv2.INTER_AREA)[:, 125:1125].astype(np.float32); y = np.arange(1250)
    t = cv2.resize(studio.light(studio.table()*1.15), (1000, 1250), interpolation=cv2.INTER_AREA); f = np.zeros_like(t); f[156:1094] = im; k = np.clip(np.minimum(y-156, 1093-y)/90, 0, 1)[:, None, None]
    return (f*k+t*(1-k)).clip(0, 255).astype(np.uint8)
reg = json.load(open(f'{WEB}/lib/food-registry.json', encoding='utf8')) if ONLY else {'dishes': {}, 'scenes': {}, 'text': {}}
for key, v in book.items():
    if key[0] == '_': continue
    v = dict(v); src = v.pop('src'); scene = key.startswith('scene:'); slug = key.replace('scene:', '')
    if ONLY and slug not in ONLY: continue
    im = load(src[0]); c = credit(key, src)
    wide = im.shape[1] >= 900 and v.get('look') == 'plate'
    if scene: im = fit(studio.enlarge(im, 1600), 1920); sizes = {'l': im, 's': fit(im, 800)}; q = {'l': 80, 's': 76}
    else: im = studio.make(im, **v); sizes = {'l': im, 'm': fit(im, 960), 's': fit(im, 480), 'p': tall(im, v.get('look'))}; q = {'l': 82, 'm': 80, 's': 78, 'p': 80}
    for n, x in sizes.items(): webp(f'{WEB}/public/photos/{slug}-{n}.webp', x, q[n])
    look = 'scene' if scene else v.get('look', 'plate')
    reg['scenes' if scene else 'dishes'][slug] = {'v': hashlib.sha256(open(f'{WEB}/public/photos/{slug}-l.webp', 'rb').read()).hexdigest()[:8], 'kind': 'photograph', **({'wide': True} if wide else {}), 'edit': NOTE[look], 'license': c['license'], 'by': c['by'], 'source': c['source'], 'from': c['from']}
reg['text'] = book['_text']; json.dump(reg, open(f'{WEB}/lib/food-registry.json', 'w', encoding='utf8', newline='\n'), indent=1, ensure_ascii=False)

HERO = {'hyderabadi-chicken-biryani': True, 'masala-dosa': True, 'paneer-butter-masala': True, 'rogan-josh': True, 'pav-bhaji': False, 'gulab-jamun': False}
depth = ort.InferenceSession(f'{MODELS}/model-f6b98070.onnx') if not ONLY or set(HERO) & set(ONLY) else None; cut = studio._cut
for slug, clean in HERO.items():
    if ONLY and slug not in ONLY: continue
    im = fit(studio.enlarge(load(book[slug]['src'][0]), 1400), 1400); h, w = im.shape[:2]; rgb = im[:, :, ::-1].astype(np.float32)/255
    x = (cv2.resize(rgb, (384, 384), interpolation=cv2.INTER_CUBIC)-[.485,.456,.406])/[.229,.224,.225]
    d = depth.run(None, {depth.get_inputs()[0].name: x.transpose(2,0,1)[None].astype(np.float32)})[0].squeeze(); d = (d-d.min())/(d.max()-d.min())
    d = cv2.GaussianBlur(cv2.resize(d, (512, round(512*h/w)), interpolation=cv2.INTER_CUBIC), (0,0), 2.5)
    y = cv2.resize(rgb, (1024, 1024))-.5
    m = cut.run(None, {cut.get_inputs()[0].name: y.transpose(2,0,1)[None].astype(np.float32)})[0].squeeze(); m = np.clip((m-m.min())/(m.max()-m.min()), 0, 1); m = cv2.resize(m, (512, d.shape[0]), interpolation=cv2.INTER_AREA)
    if clean: m = cv2.GaussianBlur(m, (0,0), 1.2); d = d*.5 + cv2.GaussianBlur(m, (0,0), 5)*.5
    else: m[:] = 1
    webp(f'{WEB}/public/hero/{slug}.webp', im, 84)
    cv2.imwrite(f'{WEB}/public/hero/{slug}-map.png', np.dstack([np.zeros_like(d), np.clip(m,0,1)*255, np.clip(d,0,1)*255]).astype(np.uint8)) # R = depth, G = cut-out mask
print(len(reg['dishes']), 'dishes', len(reg['scenes']), 'scenes')
