"""Turn chosen BMTC GTFS routes into Uniflow route files.

usage: extract.py <bmtc.zip> <demo-route.json> <out-dir> SHORT:DIRECTION [...]
Each file holds the route's stops in travel order (English and Kannada names, coordinates, aliases),
the real adult fare for every boarding/drop pair, and the shared landmarks and off-route places.
"""
import collections
import csv
import difflib
import io
import json
import math
import re
import sys
import zipfile

sys.stdout.reconfigure(encoding="utf-8")
zpath, demo_path, out_dir, *wanted = sys.argv[1:]
z = zipfile.ZipFile(zpath)
demo = json.load(open(demo_path, encoding="utf-8"))
choices = dict(w.split(":") for w in wanted)  # short name -> direction_id

def rows(name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))

def metres(a, b):
    lat1, lng1, lat2, lng2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))

routes = {r["route_id"]: r for r in rows("routes.txt") if r["route_short_name"] in choices}
trips = {t["trip_id"]: t for t in rows("trips.txt") if t["route_id"] in routes and t["direction_id"] == choices[routes[t["route_id"]]["route_short_name"]]}
# One short name can carry a stray duplicate route (V-500D has a 1-trip "Ordinary" twin): keep the busiest.
busiest = {}
trip_count = collections.Counter(t["route_id"] for t in trips.values())
for rid, r in routes.items():
    best = busiest.get(r["route_short_name"])
    if best is None or trip_count[rid] > trip_count[best]:
        busiest[r["route_short_name"]] = rid
routes = {rid: routes[rid] for rid in busiest.values()}
seqs = collections.defaultdict(list)
for st in rows("stop_times.txt"):
    if st["trip_id"] in trips:
        seqs[st["trip_id"]].append((int(st["stop_sequence"]), st["stop_id"]))
stops = {s["stop_id"]: s for s in rows("stops.txt")}
kn = {t["record_id"]: t["translation"] for t in rows("translations.txt") if t["table_name"] == "stops" and t["field_name"] == "stop_name" and t["language"] == "kn"}
prices = {f["fare_id"]: float(f["price"]) for f in rows("fare_attributes.txt")}
fares = collections.defaultdict(dict)
for fr in rows("fare_rules.txt"):
    if fr["route_id"] in routes:
        fares[fr["route_id"]][(fr["origin_id"], fr["destination_id"])] = prices.get(fr["fare_id"])

SUFFIXES = (" hospital", " metro station", " railway station", " bus stand", " bus station", " hosur road", " main gate", " parking lot", " junction", " cross", " bus terminal")
CATEGORIES = {"hospital": ("hospital",), "college": ("college",), "temple": ("devasthana", "temple", "mandir"), "station": ("metro station", "railway station"), "mall": (" mall",)}

NOT_A_PLACE = {"orr"}  # "(ORR)" marks the Outer Ring Road, which runs past many stops
SPOKEN_SHORT = {"electronic city": ["e city", "ecity"]}  # what Bengaluru calls it out loud
# Names passengers use for a stop that the GTFS name does not contain.
SPOKEN_NAMES = {"pesce college": ["pes university", "pes college", "pes"]}

def alike(old, new):
    """Do two places share a name, judged on their spoken names rather than distance alone?"""
    return max(difflib.SequenceMatcher(None, a.replace(" ", ""), b.replace(" ", "")).ratio() for a in old for b in new)

def clean(text):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", text.lower().replace("e-city", "e city"))).strip()

def aliases_for(name):
    out = []
    inside = re.findall(r"\(([^)]*)\)", name)
    bare = re.sub(r"\([^)]*\)", " ", name)
    for part in [bare, *[p for group in inside for p in group.split("/")]]:
        a = clean(part)
        if not a or a in NOT_A_PLACE:
            continue
        out.append(a)
        if a.startswith("bengaluru "):
            out.append(a[len("bengaluru "):])
        for suffix in SUFFIXES:
            if a.endswith(suffix) and len(a) - len(suffix) >= 4:
                out.append(a[: -len(suffix)])
    out += [extra for a in out for extra in SPOKEN_NAMES.get(a, [])]
    return list(dict.fromkeys(out))

def slug(text, taken):
    base = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")[:40] or "stop"
    s, n = base, 2
    while s in taken:
        s, n = f"{base}_{n}", n + 1
    taken.add(s)
    return s

def short_end(name):
    return re.sub(r"\([^)]*\)", "", name).replace("Kempegowda Bus Station", "Majestic").strip()

index = []
for rid, r in routes.items():
    pats = collections.Counter(tuple(s for _, s in sorted(seqs[tid])) for tid, t in trips.items() if t["route_id"] == rid)
    pattern = pats.most_common(1)[0][0]
    # Two neighbouring stops with one name ("Corporation", "Corporation") read as one stop to a passenger.
    kept = [sid for i, sid in enumerate(pattern) if i == 0 or stops[sid]["stop_name"] != stops[pattern[i - 1]]["stop_name"]]
    taken = set()
    out_stops = []
    for sid in kept:
        s = stops[sid]
        name = re.sub(r"\s*\(\s*", " (", s["stop_name"].strip())  # "Station(Majestic/KBS)" -> "Station (Majestic/KBS)"
        entry = {"id": slug(short_end(name), taken), "gtfs": sid, "lat": round(float(s["stop_lat"]), 5), "lng": round(float(s["stop_lon"]), 5),
                 "name": {"en": name, **({"kn": kn[sid]} if sid in kn else {})}, "aliases": aliases_for(name)}
        low = name.lower()
        for cat, words in CATEGORIES.items():
            if any(w in low for w in words):
                entry["category"] = cat
                break
        out_stops.append(entry)

    # Hand-made demo stops: their spoken names move to the real stop beside them, or they become landmarks.
    landmarks = [dict(m) for m in demo["landmarks"]]
    for old in demo["stops"]:
        point = (old["lat"], old["lng"])
        near = min(out_stops, key=lambda s: metres(point, (s["lat"], s["lng"])))
        if metres(point, (near["lat"], near["lng"])) <= 600 and alike(old["aliases"], near["aliases"]) >= 0.75:
            near["aliases"] = list(dict.fromkeys(near["aliases"] + old["aliases"]))
        else:
            landmarks.append({"id": old["id"], "name": old["name"]["en"], "category": old.get("category", "place"), "lat": old["lat"], "lng": old["lng"], "aliases": old["aliases"]})

    # An alias several stops share goes only to the stop whose own name it is; otherwise it is dropped.
    owners = collections.defaultdict(list)
    for s in out_stops:
        for a in s["aliases"]:
            owners[a].append(s)
    for a, ss in owners.items():
        if len(ss) > 1:
            exact = [s for s in ss if clean(re.sub(r"\([^)]*\)", " ", s["name"]["en"])) == a]
            for s in ss:
                if s not in exact[:1]:
                    s["aliases"].remove(a)

    # The area on the bus's destination board ("Electronic City" in "Electronic City Wipro Main Gate") means the
    # last stop, even when an earlier stop ("PESCE College Electronic City") shares the area's name.
    end = out_stops[-1]
    words = clean(re.sub(r"\([^)]*\)", " ", end["name"]["en"])).split()
    for n in range(len(words) - 1, 1, -1):
        area = " ".join(words[:n])
        shared = any(re.search(rf"\b{area}\b", clean(s["name"]["en"])) for s in out_stops[:-1])
        if shared and not any(area in s["aliases"] for s in out_stops[:-1]):
            end["aliases"] = list(dict.fromkeys(end["aliases"] + [area] + SPOKEN_SHORT.get(area, [])))
            # An earlier stop named "<place> <area>" is also called by the place alone: "PESCE College".
            for s in out_stops[:-1]:
                own = clean(re.sub(r"\([^)]*\)", " ", s["name"]["en"]))
                if own.endswith(" " + area) and len(own) - len(area) > 5:
                    s["aliases"] = list(dict.fromkeys(s["aliases"] + [own[: -len(area) - 1]]))
            break

    # A place that a stop already names (old "Bommanahalli" beside "Bommanahalli Hosur Road") would only tie with it.
    names_a_stop = lambda place: max(alike(place["aliases"], s["aliases"]) for s in out_stops) >= 0.9
    landmarks = [m for m in landmarks if not names_a_stop(m)]
    # A neighbourhood the route passes through (HSR on 500-D, BTM on KBS-3E) is served via its nearest stop;
    # one further away is somewhere this bus does not go.
    off_route = []
    for p in demo["offRoute"]:
        gap = min(metres((p["lat"], p["lng"]), (s["lat"], s["lng"])) for s in out_stops)
        if names_a_stop(p):
            continue
        if gap <= 1500:
            landmarks.append({"id": "area_" + re.sub(r"[^a-z0-9]+", "_", p["name"].lower()), "name": p["name"], "category": "area", "lat": p["lat"], "lng": p["lng"], "aliases": p["aliases"]})
        else:
            off_route.append(p)

    table = [[None] * len(kept) for _ in kept]
    for i, a in enumerate(kept):
        for j in range(i + 1, len(kept)):
            table[i][j] = fares[rid].get((a, kept[j]))
    covered = sum(1 for i in range(len(kept)) for j in range(i + 1, len(kept)) if table[i][j] is not None)

    vajra = "vajra" in r["route_desc"].lower()
    first, last = out_stops[0], out_stops[-1]
    ends = f"{short_end(first['name']['en'])} - {short_end(last['name']['en'])}"
    route = {
        "note": "Stops, Kannada names and adult fares from the community BMTC GTFS feed (github.com/Vonter/bmtc-gtfs, sourced from the Namma BMTC app, ODbL 1.0). Unofficial: BMTC data may be inaccurate. Concession rates and pass prices are illustrative.",
        "license": "ODbL-1.0",
        "route": {"id": r["route_short_name"], "gtfs": rid, "kind": "Vajra (AC)" if vajra else "Ordinary", "name": {"en": ends}},
        "passes": demo["passes"],
        "fare": {"womenFree": None if vajra else "Shakti", "table": table, "minimum": min(p for p in prices.values() if p), "multiplier": demo["fare"]["multiplier"]},
        "stops": out_stops,
        # A landmark sitting on a stop duplicates it; an area ("Whitefield") is kept even when a stop sits at its centre.
        "landmarks": [m for m in landmarks if m["category"] == "area" or min(metres((m["lat"], m["lng"]), (s["lat"], s["lng"])) for s in out_stops) > 120],
        "offRoute": off_route,
    }
    file = f"{re.sub(r'[^a-z0-9]+', '-', r['route_short_name'].lower())}.json"
    with open(f"{out_dir}/{file}", "w", encoding="utf-8") as f:
        json.dump(route, f, ensure_ascii=False, separators=(",", ":"))
    index.append({"id": r["route_short_name"], "file": file, "name": ends, "kind": route["route"]["kind"], "stops": len(out_stops)})
    print(f"{r['route_short_name']:8} {route['route']['kind']:11} {ends:45} stops {len(out_stops):3} fares {covered}/{len(kept) * (len(kept) - 1) // 2} landmarks {len(route['landmarks'])}")
    for s in out_stops:
        print(f"    {s['id'][:28]:28} {s['name']['en'][:34]:34} {s.get('category', ''):8} aliases: {', '.join(s['aliases'])[:70]}")

order = {name: i for i, name in enumerate(choices)}
index.sort(key=lambda e: order[e["id"]])
with open(f"{out_dir}/index.json", "w", encoding="utf-8") as f:
    json.dump(index, f, ensure_ascii=False, indent=1)
