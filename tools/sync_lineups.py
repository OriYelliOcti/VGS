"""Build data/lineups.json from the VGS Discord roles.

    python tools/sync_lineups.py

The token is read from ../vgs-bot/.env (DISCORD_TOKEN) and never printed.
A seat is filled only when a member carries both the team role and the seat role.
"""

import json
import os
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ENV_FILE = os.path.join(os.path.dirname(ROOT), "vgs-bot", ".env")
TEAMS_FILE = os.path.join(ROOT, "data", "teams.json")
OUT_FILE = os.path.join(ROOT, "data", "lineups.json")
GUILD = "1480043733901770802"
API = "https://discord.com/api/v10"
UA = "VGSBot/1.0"

SLOTS = {
    "ceo": {"label": "Team CEO", "role": "1556165876787712040"},
    "director": {"label": "Team Director", "role": "1552694588400074927"},
    "boss": {"label": "Team Boss", "role": "1544646980607811666"},
    "principal": {"label": "Team Principal", "role": "1480250387234558043"},
    "engineer": {"label": "Race Engineer", "role": "1480250495024234617"},
}
DIVISION_SLOTS = {
    "F1": {
        "drivers": {"label": "F1 Main Driver", "role": "1480194419251609642"},
        "reserves": {"label": "F1 Reserve Driver", "role": "1525791909916704860"},
    },
    "F2": {
        "drivers": {"label": "F2 Main Driver", "role": "1562760140917317742"},
        "reserves": {"label": "F2 Reserve Driver", "role": "1562760284924280872"},
    },
}

FLAG = re.compile(r"[\U0001F1E6-\U0001F1FF]{2}")
NUMBER = re.compile(r"#\s*(\d{1,3})")


def token():
    value = os.environ.get("DISCORD_TOKEN", "").strip()
    if value:
        return value
    try:
        with open(ENV_FILE, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line.startswith("DISCORD_TOKEN=") and not line.startswith("#"):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except FileNotFoundError:
        pass
    raise SystemExit("DISCORD_TOKEN is not set (GitHub Actions secret or vgs-bot/.env)")


def get(path):
    request = urllib.request.Request(
        API + path,
        headers={"Authorization": f"Bot {token()}", "User-Agent": UA},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:300]
        raise SystemExit(f"Discord API {exc.code} for {path}: {detail}") from exc


def person(member):
    user = member.get("user") or {}
    display = (member.get("nick") or user.get("global_name") or user.get("username") or "?").strip()
    parts = [part.strip() for part in display.split("|")]
    name = parts[0] or display
    number = ""
    flag = ""
    for part in parts[1:]:
        match = NUMBER.search(part)
        if match:
            number = match.group(1)
        found = FLAG.search(part)
        if found:
            flag = found.group(0)
    flag_code = "".join(
        chr(ord(character) - 0x1F1E6 + ord("A"))
        for character in flag
        if 0x1F1E6 <= ord(character) <= 0x1F1FF
    ).lower()
    return {
        "id": user.get("id", ""),
        "name": name,
        "display": display,
        "number": number,
        "flag": flag,
        "flagCode": flag_code,
        "avatar": discord_avatar(user),
    }


def discord_avatar(user):
    """Profile picture the member already has on Discord."""
    user_id = user.get("id")
    if not user_id:
        return ""
    digest = user.get("avatar")
    if digest:
        return f"https://cdn.discordapp.com/avatars/{user_id}/{digest}.png?size=64"
    return f"https://cdn.discordapp.com/embed/avatars/{(int(user_id) >> 22) % 6}.png"


def main():
    teams = json.load(open(TEAMS_FILE, encoding="utf-8"))["teams"]
    roles = {role["id"]: role["name"] for role in get(f"/guilds/{GUILD}/roles")}
    members = []
    after = "0"
    while True:
        page = get(f"/guilds/{GUILD}/members?limit=1000&after={after}")
        if not page:
            break
        members.extend(page)
        if len(page) < 1000:
            break
        after = page[-1]["user"]["id"]

    people = [
        member
        for member in members
        if not (member.get("user") or {}).get("bot")
    ]

    out = {"generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "source": "discord-roles", "guildId": GUILD, "teams": {}}

    for team in teams:
        roster = {}
        for key, slot in SLOTS.items():
            roster[key] = [
                person(member)
                for member in people
                if team["roleId"] in member.get("roles", [])
                and slot["role"] in member.get("roles", [])
            ]
        division_slots = DIVISION_SLOTS.get(team["division"], {})
        for key, slot in division_slots.items():
            roster[key] = [
                person(member)
                for member in people
                if team["roleId"] in member.get("roles", [])
                and slot["role"] in member.get("roles", [])
            ]
        out["teams"][team["key"]] = roster
        filled = sum(len(value) for value in roster.values())
        print(f'{team["name"]:<32} {filled:>2} seats')

    unchanged = False
    try:
        with open(OUT_FILE, encoding="utf-8") as fh:
            previous = json.load(fh)
        unchanged = previous.get("teams") == out["teams"]
        if unchanged:
            out["generatedAt"] = previous.get("generatedAt", out["generatedAt"])
    except (OSError, json.JSONDecodeError):
        pass

    with open(OUT_FILE, "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print("roles:", len(roles), "members:", len(people))
    print("roster:", "unchanged" if unchanged else "updated")
    print("wrote", OUT_FILE)


if __name__ == "__main__":
    main()
