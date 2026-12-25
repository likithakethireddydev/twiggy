"""Turns the source photographs into web images, hero layers and a credits file.
   python -I art/build_photos.py SRC_DIR MODEL_DIR WEB_DIR
SRC_DIR holds clones of the repositories in REPOS. MODEL_DIR holds two ONNX files:
   github.com/isl-org/MiDaS     model-f6b98070.onnx     (MIT)         depth from a single photo
   github.com/danielgatis/rembg isnet-general-use.onnx  (Apache-2.0)  cut the dish out of its background
"""
import json, os, re, subprocess, sys, urllib.parse
import cv2, numpy as np, onnxruntime as ort
SRC, MODELS, WEB = sys.argv[1:4]
HERE = os.path.dirname(os.path.abspath(__file__))
REPOS = {'dinewise': ('dinewise', 'web/public/menu/{}.webp', 'rizwan-dev/dinewise'), 'vj': ('VJ-s-Indian-restaurant', 'public/images/{}.jpg', 'spinorgs/VJ-s-Indian-restaurant'),
         'saffron': ('saffron-and-stone-restaurant', 'src/assets/images/{}.webp', 'CoderWithSharingan/saffron-and-stone-restaurant'),
         'dishcover': ('dishcover', 'images/{}.avif', 'abinashspace/dishcover'), 'replate': ('replate', None, 'nextvibes7-code/replate-3')}
def git(repo, *a, text=False): return subprocess.run(['git', '-C', f'{SRC}/{REPOS[repo][0]}', *a], capture_output=True, text=text, check=True).stdout
TREE = {k: git(k, 'ls-tree', '-r', '--name-only', 'HEAD', text=True).split('\n') for k in REPOS}
vj = {x['file'].rsplit('.', 1)[0]: x for x in json.loads(git('vj', 'show', 'HEAD:src/data/image-sources.json'))}
dish = {}
for line in git('dishcover', 'show', 'HEAD:images/CREDITS.md', text=True).split('\n'):
    c = [x.strip() for x in line.split(' | ')]
    if len(c) >= 5: dish[c[0].lstrip('| ')] = (re.sub(r'\[(.*?)\].*', r'\1', c[3]), c[2], c[4].split(' ')[0])
rp = json.loads(git('replate', 'show', 'HEAD:' + next(f for f in TREE['replate'] if f.endswith('credits.json'))))

def load(ref):
    repo, name = ref.split(':'); pat = REPOS[repo][1]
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
    return {'slug': slug.replace('scene:', ''), 'license': lic, 'by': who, 'source': src, 'from': f'https://github.com/{REPOS[repo][2]}'}
webp = lambda p, im, q=80: cv2.imwrite(p, im, [cv2.IMWRITE_WEBP_QUALITY, q])
def fit(im, w): h0, w0 = im.shape[:2]; return im if w0 <= w else cv2.resize(im, (w, round(h0*w/w0)), interpolation=cv2.INTER_AREA)
def crop(im, ar, cy=.5):
    h, w = im.shape[:2]
    if w/h > ar: nw = round(h*ar); x = (w-nw)//2; return im[:, x:x+nw]
    nh = round(w/ar); y = round((h-nh)*cy); return im[y:y+nh]

manifest = {k: v for k, v in json.load(open(f'{HERE}/photos.json')).items() if k[0] != '_'}
credits = []
for slug, entry in manifest.items():
    im = load(entry[0]); credits.append(credit(slug, entry))
    if slug.startswith('scene:'): webp(f'{WEB}/public/scenes/{slug[6:]}.webp', fit(im, 1600), 80)
    else:
        if slug == 'fish-fry': im = im[int(im.shape[0]*.42):]  # the top half is out of focus
        im = crop(im, 4/3); webp(f'{WEB}/public/food/{slug}.webp', fit(im, 1100)); webp(f'{WEB}/public/food/{slug}-sm.webp', fit(im, 440), 76)
json.dump(credits, open(f'{WEB}/lib/photo-credits.json', 'w'), indent=1, ensure_ascii=False)

# True where the cut-out is clean. It then lifts the dish forward and lets the scene light it separately from its background.
HERO = {'hyderabadi-chicken-biryani': True, 'masala-dosa': True, 'paneer-tikka-salad': True, 'rogan-josh': True, 'pav-bhaji': False, 'gulab-jamun': False}
depth = ort.InferenceSession(f'{MODELS}/model-f6b98070.onnx'); cut = ort.InferenceSession(f'{MODELS}/isnet-general-use.onnx')
for slug, clean in HERO.items():
    im = fit(load(manifest[slug][0]), 1400); h, w = im.shape[:2]; rgb = im[:, :, ::-1].astype(np.float32)/255
    x = (cv2.resize(rgb, (384, 384), interpolation=cv2.INTER_CUBIC)-[.485,.456,.406])/[.229,.224,.225]
    d = depth.run(None, {depth.get_inputs()[0].name: x.transpose(2,0,1)[None].astype(np.float32)})[0].squeeze(); d = (d-d.min())/(d.max()-d.min())
    d = cv2.GaussianBlur(cv2.resize(d, (512, round(512*h/w)), interpolation=cv2.INTER_CUBIC), (0,0), 2.5)
    y = cv2.resize(rgb, (1024, 1024))-.5
    m = cut.run(None, {cut.get_inputs()[0].name: y.transpose(2,0,1)[None].astype(np.float32)})[0].squeeze(); m = np.clip((m-m.min())/(m.max()-m.min()), 0, 1); m = cv2.resize(m, (512, d.shape[0]), interpolation=cv2.INTER_AREA)
    if clean: m = cv2.GaussianBlur(m, (0,0), 1.2); d = d*.5 + cv2.GaussianBlur(m, (0,0), 5)*.5
    else: m[:] = 1
    webp(f'{WEB}/public/hero/{slug}.webp', im, 84)
    cv2.imwrite(f'{WEB}/public/hero/{slug}-map.png', np.dstack([np.zeros_like(d), np.clip(m,0,1)*255, np.clip(d,0,1)*255]).astype(np.uint8)) # R = depth, G = cut-out mask
print(len(credits), 'photos')
