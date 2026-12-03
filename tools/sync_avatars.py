"""Resolve Roblox avatars for the VGS grid.

    python tools/sync_avatars.py

Reads data/lineups.json (the Discord seat map) and data/roblox-users.json
(Discord user id -> Roblox username, filled in by hand). For every listed seat it
asks the public Roblox APIs for the user id and the circular headshot, then writes
data/avatars.json. Anyone without a mapping is left out on purpose: the site shows
a team-coloured initial instead of a face, so no broken image ever appears.

No token is involved; both Roblox endpoints are public.
"""

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LINEUPS_FILE = os.path.join(ROOT, "data", "lineups.json")
USERS_FILE = os.path.join(ROOT, "data", "roblox-users.json")
OUT_FILE = os.path.join(ROOT, "data", "avatars.json")

UA = "VGSBot/1.0 (+https://github.com/OriYelliOcti/VGS)"
USERS_API = "https://users.roblox.com/v1/usernames/users"
THUMBS_API = ("https://thumbnails.roblox.com/v1/users/avatar-headshot"
              "?userIds={ids}&size=150x150&format=Png&isCircular=true")


def request(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    message = urllib.request.Request(url, data=data, method="POST" if data else "GET")
    message.add_header("User-Agent", UA)
    if data:
        message.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(message, timeout=30) as response:
        return json.loads(response.read())


def seats(lineups):
    people = {}
    for roster in (lineups.get("teams") or {}).values():
        for slot in roster.values():
            for person in slot or []:
                if person.get("id"):
                    people[person["id"]] = person
    return people


def resolve(usernames):
    if not usernames:
        return {}
    answer = request(USERS_API, {"usernames": list(usernames), "excludeBannedUsers": True})
    found = {}
    for row in answer.get("data", []):
        key = (row.get("requestedUsername") or "").lower()
        if key:
            found[key] = row
    return found


def headshots(user_ids):
    shots = {}
    for attempt in range(3):
        missing = [user_id for user_id in user_ids if user_id not in shots]
        if not missing:
            break
        try:
            answer = request(THUMBS_API.format(ids=",".join(str(user_id) for user_id in missing)))
        except urllib.error.HTTPError as error:
            print("headshot request failed:", error.code)
            break
        for row in answer.get("data", []):
            image = row.get("imageUrl")
            if row.get("state") == "Completed" and image:
                shots[row.get("targetId")] = image
        if any(user_id not in shots for user_id in missing):
            time.sleep(2)
    return shots


def main():
    with open(LINEUPS_FILE, encoding="utf-8") as handle:
        lineups = json.load(handle)
    with open(USERS_FILE, encoding="utf-8") as handle:
        mapping = json.load(handle).get("people") or {}

    people = seats(lineups)
    mapped = {key: value.strip() for key, value in mapping.items()
              if key in people and value and value.strip()}
    unresolved = [people[key]["name"] for key in people if key not in mapped]

    resolved = resolve(sorted({username.lower() for username in mapped.values()}))
    identities = {}
    for discord_id, username in mapped.items():
        row = resolved.get(username.lower())
        if row and row.get("id"):
            identities[discord_id] = {"username": row.get("name") or username,
                                      "userId": row["id"]}
        else:
            unresolved.append(people[discord_id]["name"])

    shots = headshots([identity["userId"] for identity in identities.values()])
    avatars = {}
    for discord_id, identity in identities.items():
        image = shots.get(identity["userId"])
        if not image:
            unresolved.append(identity["username"])
            continue
        avatars[discord_id] = {
            "username": identity["username"],
            "userId": identity["userId"],
            "avatar": image,
        }

    out = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "roblox",
        "people": avatars,
    }
    with open(OUT_FILE, "w", encoding="utf-8") as handle:
        json.dump(out, handle, indent=2, ensure_ascii=False)
        handle.write("\n")

    print("seats:", len(people), "mapped:", len(mapped), "avatars:", len(avatars))
    if unresolved:
        print("no avatar yet:", ", ".join(sorted(set(unresolved))))
    print("wrote", OUT_FILE)


if __name__ == "__main__":
    main()
