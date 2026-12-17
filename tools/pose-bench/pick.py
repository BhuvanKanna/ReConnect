import json, random, os, urllib.request
d = json.load(open("annotations/person_keypoints_val2017.json"))
imgs = {i["id"]: i for i in d["images"]}
by = {}
for a in d["annotations"]:
    if a["iscrowd"]: continue
    by.setdefault(a["image_id"], []).append(a)
cands = []
for iid, anns in by.items():
    big = [a for a in anns if a["num_keypoints"] >= 8 and a["area"] > 0.12 * imgs[iid]["width"] * imgs[iid]["height"]]
    others = [a for a in anns if a not in big and a["area"] > 0.03 * imgs[iid]["width"] * imgs[iid]["height"]]
    if len(big) == 1 and not others: cands.append((iid, big[0]))
random.seed(7); random.shuffle(cands); cands = cands[:160]
os.makedirs("img", exist_ok=True); out = []
for iid, a in cands:
    fn = imgs[iid]["file_name"]
    if not os.path.exists("img/" + fn): urllib.request.urlretrieve("http://images.cocodataset.org/val2017/" + fn, "img/" + fn)
    out.append({"file": fn, "bbox": a["bbox"], "kp": a["keypoints"], "nk": a["num_keypoints"]})
json.dump(out, open("set.json", "w")); print(len(out), "people;", sum(1 for o in out if o["nk"] < 14), "partly out of view")
