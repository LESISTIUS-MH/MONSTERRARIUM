"""Cut a small runnable circuit out of the Janelia male fly brain wiring.
python build.py [minsyn]      reads raw\\*.feather in batches (table is sorted strongest first), writes circuit.npz and circuit.json"""
import sys, re, json, collections, pathlib
import numpy as np, pyarrow as pa, pyarrow.ipc as ipc
from scipy import sparse as sp
B = pathlib.Path(__file__).parent; R = B / "raw"; MIN = int(sys.argv[1]) if len(sys.argv) > 1 else 5; KEEP = 420
A = ipc.open_file(pa.memory_map(str(R / "body-annotations-male-cns-v1.0-minconf-0.5.feather"))).read_all().select(["bodyId", "type", "superclass", "somaSide", "rootSide", "status"]).to_pydict()
ok = [i for i in range(len(A["bodyId"])) if A["status"][i] == "Traced" and (A["type"][i] or "").endswith("LNv") or A["status"][i] == "Traced" and A["superclass"][i] not in ("ol_intrinsic", "ol_sensory", "vnc_sensory", "vnc_motor", None)]
body = np.array([A["bodyId"][i] for i in ok]); o = np.argsort(body); body = body[o]; ok = [ok[i] for i in o]; N = len(ok)
typ = [A["type"][i] or "?" for i in ok]; sup = [A["superclass"][i] for i in ok]; side = [(A["somaSide"][i] or A["rootSide"][i] or "?")[0].upper() for i in ok]
# transmitters
nt = {}
f = ipc.open_file(pa.memory_map(str(R / "body-neurotransmitters-male-cns-v1.0.feather")))
for k in range(f.num_record_batches):
    b = f.get_batch(k); ids = b.column(b.schema.get_field_index("body")).to_numpy(); p = np.minimum(np.searchsorted(body, ids), N - 1); hit = np.where(body[p] == ids)[0]
    if len(hit):
        t = b.take(pa.array(hit)); c = t.column(t.schema.get_field_index("consensus_nt")).to_pylist(); q = t.column(t.schema.get_field_index("celltype_predicted_nt")).to_pylist(); r = t.column(t.schema.get_field_index("predicted_nt")).to_pylist()
        for h, x, y, z in zip(p[hit], c, q, r): nt[int(h)] = next((v for v in (x, y, z) if v and v != "unclear"), "unclear")
# connections, only among kept cells
P, Q, W = [], [], []; last = 0; fh = open(R / "connectome-weights-male-cns-v1.0-minconf-0.5-traced-only.feather", "rb"); fh.read(8); s = ipc.open_stream(pa.PythonFile(fh)); full = False
try:
    while True:
        b = s.read_next_batch(); a, c, w = (b.column(i).to_numpy() for i in range(3)); last = int(w[-1]); i = np.minimum(np.searchsorted(body, a), N - 1); j = np.minimum(np.searchsorted(body, c), N - 1); m = (body[i] == a) & (body[j] == c) & (w >= MIN) & (i != j)
        P.append(i[m].astype("i4")); Q.append(j[m].astype("i4")); W.append(w[m].astype("i4"))
        if last < MIN: full = True; break
except (OSError, StopIteration, pa.ArrowInvalid) as e: print("table ends early at weight", last)
P, Q, W = map(np.concatenate, (P, Q, W)); print("cells", N, "connections", len(W), "down to", max(MIN, last), "complete" if full else "PARTIAL")
sg = np.array([{"acetylcholine": 1, "gaba": -1, "glutamate": -1}.get(nt.get(i, ""), 0) for i in range(N)], "f4")
tot = np.bincount(Q, W, N) + 1e-9; F = sp.csr_matrix((W / tot[Q], (Q, P)), (N, N), dtype="f4"); T = F.T.tocsr()      # F[post, pre] = share of the input
IN = dict(loom="LC4|LPLC2", target="LC10a", food="ORN_DM1|ORN_VA2", moist="HRN_VP5", sweet="LB3[cd]", water="LB3[ab]", bitter="LB1[a-e]", lb2="LB2[a-d]", lb4="LB4[ab]", pharynx="PhG.*", touch="BM_Vt_PoOc|BM_Hau|JO-FV",
    hunger="NPFL1-I", thirst="ISN", court="pC1_.*", light="l-LNv", clock="s-LNv|DN1.*|LNd_.*|5thsLNv_LNd6", sleepdrive="ER5")
OUT = dict(jump="DNp01", escape="DNp02|DNp04|DNp11|DNp06|DNp103", walk="DNp09|DNg97|DNge053|DNg100|DNg55|DNge050", steer="DNa02|DNa01|DNa03|DNb01|DNb02|DNa04", back="MDN", stop="DNg75|AN19A018|DNg60", feed="MN9|GNG588", pump="MN11D|MN11V|MN12D", groom="DNg62|DNge078", sleep="FB6A_.*|FB6C_.*|FB6E|FB6I|FB7A|ExR1|ExR2")
MID = "GNG588|GNG232|GNG215|GNG175|GNG229|GNG132|GNG108|GNG197|GNG042|ANXXX462a|GNG230|GNG087|DNg67|GNG120|GNG060|DNge080|DNge173|DNge174|PRW003|PRW068|AOTU019|AOTU025|AOTU008|AOTU015|AOTU012|DNp10|DNp29|IPC|BiT|DM1_lPN|VA2_adPN|LHAD1.*_none|DM1_lPN|VA2_adPN|DM4_adPN|DM2_lPN|DA2_lPN|VM7[dv]_adPN|VP5\\+.*|VP1[dl].*PN|VP4.*PN|VP3\\+.*PN|ER5|ExR1|ExR2|s-LNv|DN1pA|DN1pB"
sel = lambda p: np.array([i for i in range(N) if re.fullmatch(p, typ[i])], int)
gi = {k: sel(v) for k, v in IN.items()}; go = {k: sel(v) for k, v in OUT.items()}
def reach(M, ids, n=4):
    x = np.zeros(N, "f4"); x[ids] = 1; best = np.zeros(N, "f4")
    for _ in range(n): x = M @ x; x[ids] = 0; best = np.maximum(best, x); x = np.where(x > x.max() * 1e-4, x, 0)
    return best / (best.max() + 1e-12)
if __name__ == "__main__":
    fr = {k: reach(F, v, 4) for k, v in gi.items()}; bk = {k: reach(T, v, 3) for k, v in go.items()}
    PAIRS = [("loom", "jump"), ("loom", "escape"), ("loom", "steer"), ("target", "steer"), ("target", "walk"), ("food", "steer"), ("food", "walk"), ("moist", "steer"), ("moist", "walk"), ("sweet", "feed"), ("sweet", "pump"), ("water", "feed"), ("water", "pump"), ("lb2", "feed"), ("lb4", "feed"), ("bitter", "feed"), ("pharynx", "pump"), ("pharynx", "feed"),
        ("thirst", "feed"), ("thirst", "pump"), ("thirst", "walk"), ("hunger", "feed"), ("hunger", "steer"), ("touch", "groom"), ("touch", "back"), ("touch", "escape"), ("court", "steer"), ("court", "walk"), ("light", "sleep"), ("clock", "sleep"), ("sleepdrive", "sleep"), ("light", "walk"), ("sweet", "stop"), ("loom", "back"), ("loom", "stop"), ("sweet", "walk")]
    core = set(np.concatenate(list(gi.values()) + list(go.values()) + [sel(MID)]).tolist())
    print("odour relay", {t: int((np.array([typ[i] for i in sel(MID)]) == t).sum()) for t in ("DM1_lPN", "VA2_adPN", "VP5+Z_adPN", "ER5")}); score = np.zeros(N)
    for a, b in PAIRS: v = np.sqrt(fr[a] * bk[b]); score = np.maximum(score, v / (np.sort(v)[-60] + 1e-9))
    rest = [i for i in np.argsort(-score) if i not in core and score[i] > 0][:KEEP]; keep = np.array(sorted(core | set(rest))); mp = -np.ones(N, int); mp[keep] = range(len(keep))
    m = (mp[P] >= 0) & (mp[Q] >= 0); p, q, w = mp[P[m]], mp[Q[m]], W[m]; cov = np.bincount(q, w, len(keep)) / tot[keep]
    np.savez_compressed(B / "circuit.npz", pre=p, post=q, w=w, tot=tot[keep], body=body[keep])
    json.dump(dict(type=[typ[i] for i in keep], side=[side[i] for i in keep], sup=[sup[i] for i in keep], nt=[nt.get(int(i), "unclear") for i in keep], groups={k: mp[v].tolist() for k, v in {**gi, **go}.items()}, minsyn=max(MIN, last)), open(B / "circuit.json", "w"))
    print("circuit", len(keep), "cells", len(w), "connections", int(w.sum()), "synapses; input covered median", round(float(np.median(cov)), 2)); print({k: len(v) for k, v in {**gi, **go}.items()}); print(collections.Counter(nt.get(int(i), "none") for i in keep))
    # who do the taste groups talk to? (tells sugar, water and bitter apart)
    named = {"GNG588": "Fdg", "GNG232": "G2N-1", "GNG215": "Zorro", "GNG175": "Usnea", "GNG229": "Phantom", "GNG132": "Rattle", "GNG108": "Roundup", "GNG197": "FMIn", "GNG042": "Quasimodo", "ANXXX462a": "Clavicle", "GNG230": "Fuchs", "GNG087": "Scapula", "DNg67": "Fudog", "MN9": "MN9", "ISN": "ISN"}
    ids = {k: sel(k) for k in named}
    for t in sorted({typ[i] for i in range(N) if re.fullmatch("LB\\d.*|PhG.*|claw_tpGRN|dorsal_tpGRN", typ[i])}):
        x = np.zeros(N, "f4"); g = sel(re.escape(t)); x[g] = 1; y = F @ x; z = F @ np.where(y > .01, y * sg, 0); print(t, len(g), {named[k]: round(float(y[v].mean()), 3) for k, v in ids.items() if y[v].mean() > .004}, "2-step MN9", round(float(z[ids["MN9"]].mean()), 4), "Fdg", round(float(z[ids["GNG588"]].mean()), 4))
    for a, b in (("loom", "jump"), ("loom", "escape"), ("target", "steer"), ("food", "steer"), ("sweet", "feed"), ("light", "sleep")):   # left/right check
        for S in "LR":
            x = np.zeros(N, "f4"); x[[i for i in gi[a] if side[i] == S]] = 1; y = x.copy(); r = {}
            for h in range(3): y = F @ (y * (sg if h or a not in () else 1)); r[h + 1] = {typ[i] + side[i]: round(float(y[i]), 4) for i in go[b] if abs(y[i]) > 1e-4}
            print(a, S, b, {h: dict(list(v.items())[:12]) for h, v in r.items()})
    # browser file: one shared matrix, sorted by receiving cell
    import base64; C = json.load(open(B / "circuit.json")); o = np.lexsort((p, q)); share = (w / tot[keep][q])[o]; n = len(keep); b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    S = {"acetylcholine": 1, "gaba": -1, "glutamate": -1}; row = np.searchsorted(q[o], np.arange(n + 1)).astype("u4"); names = sorted(set(C["type"]))
    d = dict(n=n, m=len(o), row=b64(row), pre=b64(p[o].astype("u2")), syn=b64(np.minimum(w[o], 65535).astype("u2")), tot=b64(tot[keep].astype("f4")), sign=b64(np.array([S.get(x, 0) for x in C["nt"]], "i1")), side="".join(C["side"]), names=names, type=b64(np.array([names.index(x) for x in C["type"]], "u2")), groups=C["groups"], minsyn=C["minsyn"])
    (B / "flybrain_data.js").write_text("(typeof window==='undefined'?globalThis:window).FLYWIRING=" + json.dumps(d, separators=(",", ":")) + ";"); print("flybrain_data.js KB", (B / "flybrain_data.js").stat().st_size >> 10)
