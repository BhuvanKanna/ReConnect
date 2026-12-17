# Compare pose models on the same person crops against COCO's hand-labelled joints.
import json, math, sys, numpy as np, cv2, time
import mediapipe as mp
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
from rtmlib import RTMPose

S = json.load(open("set.json"))
MP2COCO = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
ANG = {"L elbow": (5, 7, 9), "R elbow": (6, 8, 10), "L shoulder": (11, 5, 7), "R shoulder": (12, 6, 8), "L knee": (11, 13, 15), "R knee": (12, 14, 16), "L hip": (5, 11, 13), "R hip": (6, 12, 14)}
MODELS = {
  "rtmpose-m": ("https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-body7_pt-body7_420e-256x192-e48f03d0_20230504.zip", (192, 256)),
  "rtmpose-l": ("https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-l_simcc-body7_pt-body7_420e-256x192-4dba18fc_20230504.zip", (192, 256)),
}

def crop(img, bb, pad=0.25):
    x, y, w, h = bb; cx, cy = x + w / 2, y + h / 2; s = max(w, h) * (1 + pad)
    x0, y0 = int(max(0, cx - s / 2)), int(max(0, cy - s / 2)); x1, y1 = int(min(img.shape[1], cx + s / 2)), int(min(img.shape[0], cy + s / 2))
    return img[y0:y1, x0:x1].copy(), x0, y0

def angle(p, a, b, c):
    v1, v2 = p[a] - p[b], p[c] - p[b]
    n = np.linalg.norm(v1) * np.linalg.norm(v2)
    return None if n == 0 else math.degrees(math.acos(np.clip(np.dot(v1, v2) / n, -1, 1)))

def score(name, predict):
    errs, pck, angs, miss, t = [], [], {k: [] for k in ANG}, 0, 0
    for s in S:
        img = cv2.imread("img/" + s["file"]); c, x0, y0 = crop(img, s["bbox"])
        t0 = time.time(); pred = predict(c); t += time.time() - t0
        gt = np.array(s["kp"], float).reshape(17, 3); scale = math.sqrt(s["bbox"][2] * s["bbox"][3])
        if pred is None: miss += 1; continue
        pred = pred + np.array([x0, y0])
        for k in range(17):
            if gt[k, 2] == 2:
                e = np.linalg.norm(pred[k] - gt[k, :2]) / scale; errs.append(e); pck.append(e < 0.1)
        for n, (a, b, cc) in ANG.items():
            if gt[a, 2] == 2 and gt[b, 2] == 2 and gt[cc, 2] == 2:
                ga, pa = angle(gt[:, :2], a, b, cc), angle(pred, a, b, cc)
                if ga is not None and pa is not None: angs[n].append(abs(ga - pa))
    allang = [x for v in angs.values() for x in v]
    print(f"{name:12s} found {len(S)-miss}/{len(S)} | joint error {100*np.mean(errs):.1f}% of body size (median {100*np.median(errs):.1f}%) | within 10%: {100*np.mean(pck):.1f}% | joint-angle error mean {np.mean(allang):.1f} deg, median {np.median(allang):.1f} deg | {1000*t/len(S):.0f} ms/img")
    print("             angle error by joint: " + ", ".join(f"{k} {np.mean(v):.1f}" for k, v in angs.items() if v))

# MediaPipe heavy (same model file as the site); no person found counts as a miss.
opts = vision.PoseLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path=sys.argv[1]), running_mode=vision.RunningMode.IMAGE, num_poses=1)
lmk = vision.PoseLandmarker.create_from_options(opts)
def mp_pred(c):
    r = lmk.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(c, cv2.COLOR_BGR2RGB)))
    if not r.pose_landmarks: return None
    L = r.pose_landmarks[0]; h, w = c.shape[:2]
    return np.array([[L[i].x * w, L[i].y * h] for i in MP2COCO])
score("mediapipe-heavy", mp_pred)

for name, (url, size) in MODELS.items():
    m = RTMPose(onnx_model=url, model_input_size=size, backend="onnxruntime", device="cpu")
    def rp(c, m=m):
        k, sc = m(c, bboxes=[[0, 0, c.shape[1], c.shape[0]]])
        return np.array(k[0])
    score(name, rp)
