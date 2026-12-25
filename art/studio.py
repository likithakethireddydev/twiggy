"""Retouching: makes photographs from many sources look like one shoot. Colour, light, table and plate change; the food doesn't."""
import cv2, numpy as np, onnxruntime as ort, torch, torch.nn as nn
W, H = 1600, 1200
class Up(nn.Module):  # Real-ESRGAN's compact network (BSD-3-Clause)
    def __init__(s):
        super().__init__(); L = [nn.Conv2d(3,64,3,1,1), nn.PReLU(64)]
        for _ in range(32): L += [nn.Conv2d(64,64,3,1,1), nn.PReLU(64)]
        s.body = nn.ModuleList(L+[nn.Conv2d(64,48,3,1,1)]); s.up = nn.PixelShuffle(4)
    def forward(s, x):
        y = x
        for l in s.body: y = l(y)
        return s.up(y)+nn.functional.interpolate(x, scale_factor=4, mode='nearest')
_up = _cut = None
def init(models):
    global _up, _cut
    _up = Up().eval(); _up.load_state_dict(torch.load(f'{models}/realesr-general-x4v3.pth', weights_only=True, map_location='cpu')['params']); _cut = ort.InferenceSession(f'{models}/isnet-general-use.onnx')
def enlarge(im, w):
    """Upscales a small photo to width w, keeping a third of the plain resize so it doesn't look painted."""
    if im.shape[1] >= w*.92: return im
    plain = cv2.resize(im, (w, round(im.shape[0]*w/im.shape[1])), interpolation=cv2.INTER_CUBIC)
    if im.shape[1] > 900: return plain
    with torch.no_grad(): y = _up(torch.from_numpy(im[:,:,::-1].copy()).permute(2,0,1)[None].float()/255)[0].clamp(0,1).permute(1,2,0).numpy()[:,:,::-1]*255
    return cv2.addWeighted(cv2.resize(y.astype(np.uint8), plain.shape[1::-1], interpolation=cv2.INTER_AREA), .68, plain, .32, 0)
def matte(im):
    h, w = im.shape[:2]; x = cv2.resize(im[:,:,::-1].astype(np.float32)/255, (1024,1024))-.5
    m = _cut.run(None, {_cut.get_inputs()[0].name: x.transpose(2,0,1)[None]})[0].squeeze(); m = (m-m.min())/(np.ptp(m)+1e-6)
    return cv2.GaussianBlur(cv2.resize(m, (w,h)), (0,0), 1.4)
def table(seed=7):
    """The shared table: near-black brown stone, lit warmly from the upper left."""
    r = np.random.default_rng(seed); t = np.zeros((H,W), np.float32)
    for k, a in ((6,.5),(16,.3),(48,.16),(160,.1),(600,.07)): t += a*cv2.resize(r.standard_normal((round(k*.75), k)).astype(np.float32), (W,H), interpolation=cv2.INTER_CUBIC)
    y, x = np.mgrid[0:H,0:W].astype(np.float32); light = np.exp(-(((x/W-.36)/.55)**2+((y/H-.34)/.6)**2))
    v = (15+40*light)*(1+.16*t); return np.dstack([v*.62, v*.78, v]).clip(0,255)
def grade(im, m=None, mid=.47, colour=1, top=1, white=14, **_):
    """One white balance, exposure and contrast for the dish itself."""
    lab = cv2.cvtColor(im.astype(np.float32)/255, cv2.COLOR_BGR2LAB); w = np.ones(im.shape[:2], np.float32) if m is None else m+1e-3
    L = lab[:,:,0]; lo, med, hi = (np.interp(q, np.cumsum(np.histogram(L, 100, (0,100), weights=w)[0])/w.sum(), np.arange(100)) for q in (.02,.5,.98))
    n = ((L-lo)/max(20, hi-lo)).clip(0,1.05); g = np.clip(np.log(mid)/np.log(max(.08, min(.92, (med-lo)/max(20, hi-lo)))), .5, 1.5); n = n**g
    L = 4+82*top*(n+.10*np.sin(2*np.pi*(n-.5))*.5) # a gentle S-curve that stops short of white
    plates = np.clip((L-55)/30, 0, 1)*np.clip(1-np.hypot(lab[:,:,1], lab[:,:,2])/22, 0, 1) # plates and cloth, not food
    L -= plates*white; c = colour*1.10-.2*np.clip(np.hypot(lab[:,:,1], lab[:,:,2])/90, 0, 1)
    lab = np.dstack([L, lab[:,:,1]*c+1.5+plates*1.5, lab[:,:,2]*c+4+plates*5]); return (cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_LAB2BGR)*255).clip(0,255)
def light(im):
    h, w = im.shape[:2]; y, x = np.mgrid[0:h,0:w].astype(np.float32); k = np.exp(-(((x/w-.42)/.62)**2+((y/h-.42)/.62)**2)); return im*(.5+.62*k)[:,:,None]*np.array([.95,.985,1.03], np.float32)
def fill(im, ar=W/H, cx=.5, cy=.5):
    h, w = im.shape[:2]
    if w/h > ar: n = round(h*ar); x = round((w-n)*cx); return im[:, x:x+n]
    n = round(w/ar); y = round((h-n)*cy); return im[y:y+n]
def plate(im, **o):
    im = cv2.resize(enlarge(fill(im, cx=o.get('cx',.5), cy=o.get('cy',.5)), W), (W,H), interpolation=cv2.INTER_AREA); m = np.ones((H,W), np.float32) if o.get('keep') else matte(im); g = grade(im, m, **o)
    grey = g.mean(2, keepdims=True); back = (g*.45+grey*.55)*np.array([.50,.66,.84])*.42+table()*.45
    k = np.clip((m-.15)/.7, 0, 1)[:,:,None]; return light(g*k+back*(1-k))
def shadow(base, m, dx, dy, s, a): M = np.float32([[1,0,dx],[0,1,dy]]); return base*(1-a*cv2.GaussianBlur(cv2.warpAffine(m, M, (W,H)), (0,0), s))[:,:,None]
def cut(im, size=.8, **o):
    im = enlarge(im, 1400); m = matte(im); c = max(cv2.findContours((m > .5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
    m = np.maximum(m, cv2.GaussianBlur(cv2.erode(cv2.drawContours(np.zeros_like(m), [c], -1, 1, -1), np.ones((5,5))), (0,0), 1)) # no holes
    ys, xs = np.where(m > .5); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    g = grade(im, m, **o); k = min(W*size/(x1-x0), H*size/(y1-y0)); M = np.float32([[k,0,W/2-k*(x0+x1)/2],[0,k,H*(.51+o.get('dy',0))-k*(y0+y1)/2]])
    g, m = (cv2.warpAffine(v.astype(np.float32), M, (W,H), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC) for v in (g, m)); m = np.clip((m-.35)/.5, 0, 1)
    b = shadow(shadow(table()*1.15, m, 46, 58, 42, .8), m, 8, 14, 10, .7); return light(g*m[:,:,None]+b*(1-m[:,:,None]))
def bowl(im, oval, **o):
    h, w = im.shape[:2]; cx, cy, rx = oval[0]*w, oval[1]*h, oval[2]*w; ry = rx*432/520
    f = im[max(0,int(cy-ry)):int(cy+ry), max(0,int(cx-rx)):int(cx+rx)]; RX, RY = 520, 432; f = cv2.resize(enlarge(f, 2*RX), (2*RX, 2*RY), interpolation=cv2.INTER_AREA)
    food = np.zeros((H,W,3), np.float32); X, Y = W//2, H//2-6; food[Y-RY:Y+RY, X-RX:X+RX] = grade(f, None, **o)
    y, x = np.mgrid[0:H,0:W].astype(np.float32); e = lambda ax, ay, dy=0: np.sqrt(((x-X)/ax)**2+((y-Y-dy)/ay)**2); step = lambda d, r: np.clip((1-d)*r+.5, 0, 1)
    ang = np.arctan2((y-Y)/RY, (x-X)/RX); key = .5+.5*np.cos(ang+2.45); noise = cv2.GaussianBlur(np.random.default_rng(3).standard_normal((H,W)).astype(np.float32), (0,0), 1.1)
    out = step(e(RX+92, RY+78), 600); body = step(e(RX+84, RY+74, 26), 600)
    b = shadow(shadow(table()*1.15, np.maximum(out, body), 52, 64, 46, .85), np.maximum(out, body), 10, 18, 12, .7)
    clay = np.array([33,40,50], np.float32); b = b*(1-body[:,:,None])+(clay*.42)*(1+.05*noise[:,:,None])*body[:,:,None]
    d = e(RX, RY); t = np.clip((d-1)/.17, 0, 1) # across the rim, inside to outside
    rim = (.62+1.05*key*np.maximum(0, np.sin(np.pi*np.clip(t*1.05,0,1)))**.8+2.6*np.exp(-((t-.55)/.10)**2)*np.clip(key-.62,0,1)**1.5)*(1+.035*noise)
    b = b*(1-out[:,:,None])+(clay*rim[:,:,None])*out[:,:,None]
    edge = 1+.012*np.sin(ang*9)+.009*np.sin(ang*17+1); inn = step(d/edge, 260); lip = np.clip((1-d)/.16, 0, 1)**.7 # food sits lower than the rim, so its edge falls into shade
    s = (.30+.70*lip)*(1-.22*np.clip(1-lip,0,1)*key); return light((food*s[:,:,None])*inn[:,:,None]+b*(1-inn[:,:,None]))
LOOK = dict(plate=plate, cut=cut, bowl=bowl)
def make(im, look='plate', box=None, **o):
    if box: h, w = im.shape[:2]; im = im[int(box[1]*h):int(box[3]*h), int(box[0]*w):int(box[2]*w)]
    r = LOOK[look](im, **o); r = r+np.random.default_rng(1).standard_normal((H,W,1)).astype(np.float32)*1.6; return r.clip(0,255).astype(np.uint8)
