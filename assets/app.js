/* VGS — one shared shell and five page renderers. No build step. */
const VGS = (() => {
  const cache = new Map();

  async function json(path) {
    if (cache.has(path)) return cache.get(path);
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error(`${path} — HTTP ${response.status}`);
    const data = await response.json();
    cache.set(path, data);
    return data;
  }

  async function jsonOptional(path, fallback) {
    try {
      return await json(path);
    } catch (error) {
      return fallback;
    }
  }

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character])
    );

  const teamLookup = (teams) => new Map((teams || []).map((team) => [team.key, team]));
  const teamOf = (lookup, key) => {
    let found = null;
    if (lookup instanceof Map) found = lookup.get(key);
    else if (Array.isArray(lookup)) found = lookup.find((team) => team.key === key);
    return found || { key, name: key || "Unknown team", short: "—", color: "#7a8698", division: "" };
  };

  const dateFmt = (iso) => {
    if (!iso) return "";
    const date = new Date(`${iso}T12:00:00Z`);
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  const NAV = [
    ["index.html", "Home", "home"],
    ["grid.html", "The Grid", "grid"],
    ["calendar.html", "Calendar", "calendar"],
    ["standings.html", "Standings", "standings"],
    ["join.html", "Join VGS", "join"],
  ];

  function shell(league, active) {
    const links = NAV.map(
      ([href, label, key]) =>
        `<a href="${href}" class="${key === active ? "on" : ""}"${key === active ? ' aria-current="page"' : ""}>${label}</a>`
    ).join("");

    const header = `<header class="site-head">
      <div class="head-inner">
        <a class="brand" href="index.html" aria-label="VGS — Vortex Global Series home">
          <img class="brand-mark" src="assets/logo.png" alt="VGS" width="512" height="512">
          <span class="brand-name"><b>VGS</b><span>Vortex Global Series</span></span>
        </a>
        <nav class="main-nav" aria-label="Main navigation">${links}</nav>
        <a class="btn btn-primary btn-sm head-cta" href="join.html">Apply</a>
      </div>
    </header>`;

    const footer = `<footer class="site-foot">
      <div class="foot-inner">
        <div class="foot-brand-block">
          <div class="foot-brand">
            <img src="assets/logo.png" alt="" width="512" height="512">
            <div><b>VGS</b><span>Vortex Global Series</span></div>
          </div>
          <p class="foot-note">A Roblox racing league running Formula 1 and Formula 2 on Sundays, with GT3 in the Endurance Division on Saturdays. Built from the league's own Discord data.</p>
        </div>
        <div class="foot-col">
          <h4>Explore</h4>
          <a href="grid.html">The grid</a>
          <a href="calendar.html">Calendar</a>
          <a href="standings.html">Standings</a>
          <a href="join.html">Join VGS</a>
        </div>
        <div class="foot-col">
          <h4>Community</h4>
          <a href="${esc(league.discord)}" target="_blank" rel="noopener">Discord server</a>
          <a href="${esc(league.applyUrl)}" target="_blank" rel="noopener">Team applications</a>
          <a href="${esc(league.rulesUrl)}" target="_blank" rel="noopener">Rules &amp; regulations</a>
          <a href="${esc(league.enduranceDiscord)}" target="_blank" rel="noopener">Endurance Division</a>
        </div>
      </div>
      <div class="foot-bottom">
        <span>VGS · ${esc(league.season)} · ${esc(league.division)} · ${esc(league.updated)}</span>
        <span>Unofficial fan league. Not affiliated with Formula 1 or its teams.</span>
      </div>
    </footer>`;

    document.body.insertAdjacentHTML("afterbegin", header);
    document.body.insertAdjacentHTML("beforeend", footer);
  }

  function pageHero(eyebrow, title, lead, meta = []) {
    return `<section class="page-hero">
      <div class="shell">
        <p class="eyebrow"><i></i>${esc(eyebrow)}</p>
        <h1>${title}</h1>
        <p class="lead">${lead}</p>
        ${
          meta.length
            ? `<div class="page-meta">${meta.map((item) => `<span>${esc(item)}</span>`).join("")}</div>`
            : ""
        }
      </div>
    </section>`;
  }

  function fail(error) {
    const host = document.getElementById("app");
    if (!host) return;
    host.innerHTML = `<div class="shell"><div class="err"><b>The paddock did not load.</b><br>${esc(
      error.message
    )}<br><span class="small">Serve the folder over HTTP (<code>python -m http.server</code>) — <code>fetch</code> cannot read the JSON files from <code>file://</code>.</span></div></div>`;
    console.error(error);
  }

  /* Session times in the data are UTC; show them on the visitor's own clock. */
  const timeZone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch (error) {
      return "UTC";
    }
  })();

  const WEEKDAYS = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };

  const parseClock = (value) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return { hour, minute };
  };

  // A UTC "HH:MM" on the next occurrence of `day`, displayed in `zone`.
  const rangeIn = (zone, start, end, day = null) => {
    const from = parseClock(start);
    const to = parseClock(end);
    if (!zone || !from || !to) return null;
    try {
      const now = new Date();
      const weekday = WEEKDAYS[String(day || "").toLowerCase()];
      const offset = weekday === undefined ? 0 : (weekday - now.getUTCDay() + 7) % 7;
      const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset);
      const startAt = new Date(midnight + (from.hour * 60 + from.minute) * 60000);
      let endAt = new Date(midnight + (to.hour * 60 + to.minute) * 60000);
      if (endAt <= startAt) endAt = new Date(endAt.getTime() + 86400000);
      const clock = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: zone,
      });
      const localDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: zone }).format(startAt);
      const zonePart = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "short" })
        .formatToParts(startAt)
        .find((part) => part.type === "timeZoneName");
      return {
        start: clock.format(startAt),
        end: clock.format(endAt),
        day: localDay,
        shortDay: localDay.slice(0, 3),
        zone: zonePart ? zonePart.value : zone,
        utc: `${start}–${end} UTC`,
      };
    } catch (error) {
      return null;
    }
  };

  const localRange = (start, end, day = null) => rangeIn(timeZone, start, end, day);

  return { json, jsonOptional, esc, teamLookup, teamOf, dateFmt, shell, pageHero, fail, timeZone, rangeIn, localRange };
})();

window.VGS = VGS;

/* ------------------------------------------------------------------ helpers */
function seatCount(roster) {
  const staff = ["ceo", "director", "boss", "principal", "engineer"];
  const staffSeats = staff.reduce((count, key) => count + Math.min(1, (roster[key] || []).length), 0);
  return staffSeats + Math.min(2, (roster.drivers || []).length) + Math.min(2, (roster.reserves || []).length);
}

function flagImg(code, label = "", extra = "") {
  if (!code) return "";
  return `<img class="flag-img${extra ? ` ${extra}` : ""}" src="assets/flags/${VGS.esc(code)}.png" alt="${VGS.esc(label)}" width="20" height="15" loading="lazy">`;
}

function avatarFor(avatars, person) {
  const known = avatars && avatars.people && avatars.people[person.id];
  if (known && known.avatar) return known;
  // No Roblox headshot yet: fall back to the picture the member uses on Discord.
  if (person.avatar) return { avatar: person.avatar };
  return null;
}

function personPill(person, avatars) {
  const known = avatarFor(avatars, person);
  const number = person.number ? `<span class="num">#${VGS.esc(person.number)}</span>` : "";
  const flag = flagImg(person.flagCode, person.name);
  const face = known
    ? `<img class="avatar-img" src="${VGS.esc(known.avatar)}" alt="" width="26" height="26" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="avatar-fallback" aria-hidden="true">${VGS.esc((person.name || "?").trim().charAt(0))}</span>`;
  const name = known && known.userId
    ? `<a class="pill-name" href="https://www.roblox.com/users/${VGS.esc(known.userId)}/profile" target="_blank" rel="noopener" title="${VGS.esc(known.username)} on Roblox">${VGS.esc(person.name)}</a>`
    : `<b>${VGS.esc(person.name)}</b>`;
  return `<div class="driver-pill">${face}${name}${number}${flag}</div>`;
}

function divisionChip(division) {
  return `<span class="chip ${division === "F1" ? "f1" : "f2"}">${VGS.esc(division)}</span>`;
}

function teamDot(team) {
  return `<i class="team-dot" style="--team:${VGS.esc(team.color)}"></i>`;
}

function formatCard(series) {
  const local = VGS.localRange(series.start, series.end, series.day);
  const time = local
    ? `${VGS.esc(local.start)}–${VGS.esc(local.end)} <span>${VGS.esc(local.zone)}</span>`
    : `${VGS.esc(series.start)}–${VGS.esc(series.end)} <span>UTC</span>`;
  const day = local
    ? local.day === series.day
      ? local.day
      : `${series.day} UTC · ${local.day} local`
    : series.day;
  return `<article class="format-card">
    <div class="format-top">
      <h3>${VGS.esc(series.name)}</h3>
      <span class="chip">${VGS.esc(series.division)}</span>
    </div>
    <p class="time"${local ? ` title="${VGS.esc(local.utc)}"` : ""}>${time}</p>
    <p class="day">${VGS.esc(day)} · ${VGS.esc(series.note)}</p>
    <p class="hosts">Hosted by <b>${series.hosts.map(VGS.esc).join(" & ")}</b></p>
  </article>`;
}

function raceCard(round, teams) {
  const team = VGS.teamOf(teams, round.winningTeam);
  return `<a class="race-card calendar-card" href="calendar.html">
    <div class="poster">
      <span class="poster-label">Round ${String(round.round).padStart(2, "0")} · ${VGS.esc(round.status)}</span>
      <img src="${VGS.esc(round.poster)}" alt="${VGS.esc(round.name)} race poster" loading="lazy">
      <div class="poster-title">
        ${flagImg(round.flagCode, round.country, "flag-lg")}
        <h3>${VGS.esc(round.name)}</h3>
        <span>${VGS.esc(round.circuit)}</span>
      </div>
    </div>
    <div class="race-body">
      <div class="race-meta"><span>${VGS.esc(round.displayDate)}</span><span>${VGS.esc(round.laps)} laps</span></div>
      <div class="race-winner">Winner <b>${VGS.esc(round.winner)}</b> · ${VGS.esc(team.name)}</div>
    </div>
  </a>`;
}

function nextRoundCard(league) {
  return `<a class="race-card next" href="${VGS.esc(league.calendarUrl)}" target="_blank" rel="noopener">
    <div>
      <div class="next-round">R03</div>
      <h3>Next round<br>to be announced</h3>
      <p>The calendar is on a season break. The next round, its date and its host will be posted in Discord first.</p>
    </div>
    <div class="next-foot"><span>Follow the schedule</span><b>Discord →</b></div>
  </a>`;
}

function driverRows(drivers, teams, limit) {
  return drivers.slice(0, limit).map((driver) => {
    const team = VGS.teamOf(teams, driver.team);
    return `<div class="stand-row">
      <span class="pos">${driver.pos}</span>
      <div class="who">
        <b>${flagImg(driver.flagCode, driver.name)} ${VGS.esc(driver.name)}</b>
        <span>${teamDot(team)}${VGS.esc(team.name)}</span>
      </div>
      <span class="pts">${driver.points}</span>
    </div>`;
  }).join("");
}

function constructorRows(constructors, teams, limit) {
  return constructors.slice(0, limit).map((row) => {
    const team = VGS.teamOf(teams, row.team);
    return `<div class="stand-row">
      <span class="pos">${row.pos}</span>
      <div class="who"><b>${teamDot(team)}${VGS.esc(team.name)}</b><span>Constructor</span></div>
      <span class="pts">${row.points}</span>
    </div>`;
  }).join("");
}

/* ------------------------------------------------------------------ home */
async function renderHome(league) {
  const [teamsData, lineups, calendar, standings, news] = await Promise.all([
    VGS.json("data/teams.json"),
    VGS.json("data/lineups.json"),
    VGS.json("data/calendar.json"),
    VGS.json("data/standings.json"),
    VGS.json("data/news.json"),
  ]);
  const teams = teamsData.teams;
  const f1Teams = teams.filter((team) => team.division === "F1");
  const f2Teams = teams.filter((team) => team.division === "F2");
  const gt3 = league.series.find((series) => series.key === "gt3");
  const gt3Local = gt3 ? VGS.localRange(gt3.start, gt3.end, gt3.day) : null;
  const f1Drivers = f1Teams.reduce((count, team) => count + (lineups.teams[team.key]?.drivers?.length || 0), 0);
  const f2Drivers = f2Teams.reduce((count, team) => count + (lineups.teams[team.key]?.drivers?.length || 0), 0);
  const top = standings.drivers[0];
  const completed = calendar.rounds.filter((round) => round.status === "completed");
  const items = news.items.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

  document.getElementById("app").innerHTML = `
    <section class="hero">
      <div class="hero-inner">
        <div>
          <p class="eyebrow"><i></i>${VGS.esc(league.season)} <span class="muted">· ${VGS.esc(league.division)}</span></p>
          <h1 class="display"><span>Vortex</span><span class="outline">Global</span><span class="red">Series</span></h1>
          <p class="lead"><strong>F1 and F2. One paddock.</strong> A Roblox racing league where the teams are real, the seats are written down and every round is published. Sundays belong to the formula cars; Saturdays belong to GT3 — league days in UTC.</p>
          <div class="actions">
            <a class="btn btn-primary" href="join.html">Join the grid <span class="arrow">→</span></a>
            <a class="btn btn-ghost" href="grid.html">Explore the teams</a>
          </div>
          <div class="hero-tags"><span>F1</span><span>F2</span><span>Roblox</span><span>Season 4</span><span>800 Robux</span></div>
        </div>
        <div class="hero-art">
          <div class="logo-plate">
            <img src="assets/logo.png" alt="VGS — Vortex Global Series logo" width="512" height="512">
            <div class="season-badge"><b>Season 4</b><span>Formula Division</span></div>
          </div>
        </div>
      </div>
      <div class="hero-stats">
        <div class="hero-stat"><b>${league.members}</b><span>members</span></div>
        <div class="hero-stat"><b>${teams.length}</b><span>teams on the grid</span></div>
        <div class="hero-stat"><b>${league.roundsCompleted}</b><span>rounds completed</span></div>
        <div class="hero-stat"><b>800</b><span>Robux prize pool</span></div>
      </div>
    </section>

    <div class="ticker"><div class="ticker-inner">
      <span class="live">Season break</span><span class="sep">/</span>
      <span>Round 3 · TBA</span><span class="sep">/</span>
      <span>F1 &amp; F2 · Sundays UTC</span><span class="sep">/</span>
      <span>GT3 · Saturdays UTC</span><span class="sep">/</span>
      <span>${top ? `Championship leader · ${VGS.esc(top.name)}` : "Season 4"}</span>
    </div></div>

    <div class="shell">
      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">At a glance</p>
            <h2>Two formulas. One paddock.</h2>
          </div>
          <p>Eleven teams in F1, eleven in F2, and a GT3 grid in the Endurance Division. Every team has its own colours, its own staff and its own seat map.</p>
        </div>
        <div class="division-grid">
          <a class="division-card" href="grid.html#F1" style="--team:#e10600">
            <span class="arrow">↗</span>
            <div class="big-code">F1</div>
            <h3>Formula 1</h3>
            <p class="div-sub">The headline series. Qualifying, grid formation and the race — every Sunday.</p>
            <div class="div-stats">
              <div><b>${f1Teams.length}</b><span>teams</span></div>
              <div><b>${f1Drivers}</b><span>drivers signed</span></div>
              <div><b>${top ? top.points : "—"}</b><span>series leader</span></div>
            </div>
          </a>
          <a class="division-card" href="grid.html#F2" style="--team:#4f8cff">
            <span class="arrow">↗</span>
            <div class="big-code">F2</div>
            <h3>Formula 2</h3>
            <p class="div-sub">The second half of the Sunday double-header. Seats are open across the grid.</p>
            <div class="div-stats">
              <div><b>${f2Teams.length}</b><span>teams</span></div>
              <div><b>${f2Drivers}</b><span>drivers signed</span></div>
              <div><b>Open</b><span>seats</span></div>
            </div>
          </a>
          <a class="division-card" href="${VGS.esc(league.enduranceDiscord)}" target="_blank" rel="noopener" style="--team:#3ddc97">
            <span class="arrow">↗</span>
            <div class="big-code">GT3</div>
            <h3>Endurance Division</h3>
            <p class="div-sub">The endurance series, run in its own server with the same racing standard.</p>
            <div class="div-stats">
              <div><b>${gt3Local ? VGS.esc(gt3Local.shortDay) : "Sat"}</b><span>${gt3Local ? "local race day" : "race day"}</span></div>
              <div><b>${gt3Local ? VGS.esc(gt3Local.start) : "12:30"}</b><span>${gt3Local ? VGS.esc(gt3Local.zone) : "UTC"} start</span></div>
              <div><b>Endurance</b><span>division</span></div>
            </div>
          </a>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">Championship</p>
            <h2>The fight at the front.</h2>
          </div>
          <a class="link-arrow" href="standings.html">Full standings →</a>
        </div>
        <div class="two-col">
          <div class="panel">
            <div class="panel-head"><h3>Drivers' championship</h3><span>After Round 2</span></div>
            ${driverRows(standings.drivers, teams, 5)}
            <div class="panel-foot"><span>${top ? `Leader: ${VGS.esc(top.name)}` : ""}</span><a href="standings.html">See all →</a></div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>Constructors' championship</h3><span>After Round 2</span></div>
            ${constructorRows(standings.constructors, teams, 5)}
            <div class="panel-foot"><span>Top five teams</span><a href="standings.html">See all →</a></div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">The calendar</p>
            <h2>Two rounds down.</h2>
          </div>
          <a class="link-arrow" href="calendar.html">Full calendar →</a>
        </div>
        <div class="race-grid">
          ${completed.map((round) => raceCard(round, teams)).join("")}
          ${nextRoundCard(league)}
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">From the paddock</p>
            <h2>Latest news.</h2>
          </div>
          <a class="link-arrow" href="${VGS.esc(league.discord)}" target="_blank" rel="noopener">Discord announcements →</a>
        </div>
        <div class="news-grid">
          ${items.map((item) => `<a class="news-card" href="${VGS.esc(item.link)}" target="_blank" rel="noopener">
            <span class="tag">${VGS.esc(item.tag)}</span>
            <h3>${VGS.esc(item.title)}</h3>
            <p>${VGS.esc(item.body)}</p>
            <time datetime="${VGS.esc(item.date)}">${VGS.dateFmt(item.date)}</time>
          </a>`).join("")}
        </div>
      </section>

      <section class="join-banner">
        <div>
          <p class="eyebrow"><i></i>Applications open</p>
          <h2>Your seat is waiting.</h2>
          <p>Applications run through Discord. Pick a series, tell the stewards who you are, and the grid does the rest.</p>
        </div>
        <div class="actions">
          <a class="btn btn-light" href="join.html">How to apply</a>
          <a class="btn btn-ghost" href="${VGS.esc(league.discord)}" target="_blank" rel="noopener" style="border-color:rgba(255,255,255,.4)">Join the Discord</a>
        </div>
      </section>
    </div>`;
}

/* ------------------------------------------------------------------ grid */
async function renderGrid() {
  const [teamsData, lineups, avatars] = await Promise.all([
    VGS.json("data/teams.json"),
    VGS.json("data/lineups.json"),
    VGS.jsonOptional("data/avatars.json", { people: {} }),
  ]);
  const teams = teamsData.teams;
  const f1Drivers = teams.filter((team) => team.division === "F1")
    .reduce((count, team) => count + (lineups.teams[team.key]?.drivers?.length || 0), 0);
  const f2Drivers = teams.filter((team) => team.division === "F2")
    .reduce((count, team) => count + (lineups.teams[team.key]?.drivers?.length || 0), 0);

  const card = (team) => {
    const roster = lineups.teams[team.key] || {};
    const drivers = roster.drivers || [];
    const reserves = roster.reserves || [];
    const filled = seatCount(roster);
    const driverCells = drivers.map((person) => personPill(person, avatars));
    for (let index = driverCells.length; index < 2; index += 1) {
      driverCells.push(`<div class="open-seat">Open race seat — apply</div>`);
    }
    const reserveCells = reserves.map((person) => personPill(person, avatars));
    if (!reserveCells.length) reserveCells.push(`<div class="open-seat">No reserve signed</div>`);

    const staffSlots = [
      ["CEO", roster.ceo],
      ["Director", roster.director],
      ["Team boss", roster.boss],
      ["Team principal", roster.principal],
      ["Engineer", roster.engineer],
    ];
    const seen = new Set();
    const staff = staffSlots.flatMap(([label, people]) =>
      (people || [])
        .filter((person) => {
          const key = `${label}:${person.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((person) => `<span class="staff-chip"><b>${label}</b>${VGS.esc(person.name)}</span>`)
    );

    return `<article class="team-card" data-division="${team.division}" style="--team:${VGS.esc(team.color)}">
      <div class="team-card-head">
        <span class="team-code">${VGS.esc(team.short)}</span>
        ${divisionChip(team.division)}
      </div>
      <h2>${VGS.esc(team.name)}</h2>
      <div class="team-sub">${VGS.esc(team.division === "F1" ? "Formula 1 team" : "Formula 2 team")} · ${filled}/9 seats filled</div>
      <div class="seat-meter"><i style="width:${Math.round((filled / 9) * 100)}%"></i></div>
      <div class="seat-caption"><span>${filled === 9 ? "Full house" : `${9 - filled} open`}</span><span>Season 4</span></div>
      <div class="roster-grid">
        <div class="roster-block"><h4>Race drivers${drivers.length > 2 ? ` <span>${drivers.length} signed</span>` : ""}</h4><div class="driver-list">${driverCells.join("")}</div></div>
        <div class="roster-block"><h4>Reserves${reserves.length > 2 ? ` <span>${reserves.length} signed</span>` : ""}</h4><div class="driver-list">${reserveCells.join("")}</div></div>
      </div>
      <div class="staff-row">${staff.length ? staff.join("") : `<span class="open-seat">No staff signed</span>`}</div>
      <a class="team-cta" href="join.html">Apply for this team →</a>
    </article>`;
  };

  document.getElementById("app").innerHTML = `
    ${VGS.pageHero(
      "The grid",
      "Every team.<br>Every seat.",
      "All 22 teams of the Formula Division, with the people who currently hold each role in Discord. A seat fills only when someone carries both the team role and the seat role.",
      [`${teams.length} teams`, `${f1Drivers + f2Drivers} drivers signed`, "Season 4"]
    )}
    <div class="shell">
      <div class="toolbar">
        <div class="filters" role="group" aria-label="Filter teams by division">
          <button type="button" data-filter="all" class="on">All teams</button>
          <button type="button" data-filter="F1">Formula 1</button>
          <button type="button" data-filter="F2">Formula 2</button>
        </div>
        <span class="grid-count" id="gridCount"><b>${teams.length}</b> teams · <b>${f1Drivers}</b> F1 drivers · <b>${f2Drivers}</b> F2 drivers</span>
      </div>
      <div class="teams-grid" id="teamsGrid">${teams.map(card).join("")}</div>
    </div>`;

  const cards = [...document.querySelectorAll(".team-card")];
  const count = document.getElementById("gridCount");
  const buttons = [...document.querySelectorAll("[data-filter]")];
  const applyFilter = (division) => {
    const visible = division === "all" ? cards.length : cards.filter((card) => card.dataset.division === division).length;
    cards.forEach((card) => {
      card.hidden = division !== "all" && card.dataset.division !== division;
    });
    buttons.forEach((button) => {
      const on = button.dataset.filter === division;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", String(on));
    });
    count.innerHTML = `<b>${visible}</b> teams · <b>${f1Drivers}</b> F1 drivers · <b>${f2Drivers}</b> F2 drivers`;
    history.replaceState(null, "", division === "all" ? location.pathname : `#${division}`);
  };
  buttons.forEach((button) => button.addEventListener("click", () => applyFilter(button.dataset.filter)));
  const hash = location.hash.replace("#", "").toUpperCase();
  applyFilter(hash === "F1" || hash === "F2" ? hash : "all");
}

/* ------------------------------------------------------------------ calendar */
async function renderCalendar(league) {
  const [calendar, teamsData] = await Promise.all([
    VGS.json("data/calendar.json"),
    VGS.json("data/teams.json"),
  ]);
  const teams = teamsData.teams;
  const completed = calendar.rounds.filter((round) => round.status === "completed");
  const upcoming = calendar.rounds.filter((round) => round.status === "upcoming");
  const zone = VGS.timeZone;
  const onUtc = !zone || zone === "UTC";
  const zoneNote = onUtc
    ? "All times are UTC."
    : `Times and days are shown in your local time zone (${VGS.esc(zone)}).`;

  document.getElementById("app").innerHTML = `
    ${VGS.pageHero(
      "Calendar",
      "The season,<br>round by round.",
      "Season 4 of the Formula Division. Every race weekend, the laps and the winner — with the next rounds posted in Discord as soon as the league confirms them.",
      [`${completed.length} rounds completed`, calendar.status, onUtc ? "All times UTC" : `Local time · ${zone}`]
    )}
    <div class="shell">
      <div class="status-banner">
        <div>
          <span class="status-label">${VGS.esc(calendar.status)}</span>
          <p>${VGS.esc(calendar.note)}</p>
        </div>
        <a class="btn btn-ghost btn-sm" href="${VGS.esc(league.calendarUrl)}" target="_blank" rel="noopener">Open schedule channel</a>
      </div>

      <div class="race-grid">
        ${completed.map((round) => raceCard(round, teams)).join("")}
        ${upcoming.map((round) => raceCard(round, teams)).join("")}
        ${nextRoundCard(league)}
      </div>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">Race weekends</p>
            <h2>When the lights go out.</h2>
          </div>
          <p>${zoneNote} The league posts the exact session times and the server code in Discord before each round.</p>
        </div>
        <div class="format-grid">${league.series.map(formatCard).join("")}</div>
        <p class="note">F1 and F2 race in the Formula Division server. GT3 races in the Endurance Division server. Qualifying and the race are run back-to-back; drivers are asked to be in the server ten minutes early.</p>
      </section>

      <section class="join-banner">
        <div>
          <p class="eyebrow"><i></i>Next round</p>
          <h2>Round 3 is coming.</h2>
          <p>Dates, hosts and the race poster land in the schedule channel first. Join the server so you do not miss the call.</p>
        </div>
        <div class="actions">
          <a class="btn btn-light" href="${VGS.esc(league.discord)}" target="_blank" rel="noopener">Join the Discord</a>
          <a class="btn btn-ghost" href="join.html" style="border-color:rgba(255,255,255,.4)">Apply to race</a>
        </div>
      </section>
    </div>`;
}

/* ------------------------------------------------------------------ standings */
async function renderStandings(league) {
  const [standings, teamsData, results] = await Promise.all([
    VGS.json("data/standings.json"),
    VGS.json("data/teams.json"),
    VGS.json("data/results.json"),
  ]);
  const teams = teamsData.teams;
  const round = results.rounds[0];
  const resultRows = round
    ? round.rows.map((row) => {
        const team = VGS.teamOf(teams, row.team);
        return `<div class="result-row">
          <span class="rpos">${row.pos || row.status}</span>
          <div><b>${VGS.esc(row.driver)}</b><div class="rteam">${VGS.esc(team.name)}</div></div>
          ${row.status ? `<span class="rstatus">${VGS.esc(row.status)}</span>` : `<span class="rteam">P${row.pos}</span>`}
        </div>`;
      }).join("")
    : `<p class="empty">No result has been published yet.</p>`;

  document.getElementById("app").innerHTML = `
    ${VGS.pageHero(
      "Standings",
      "Season 4<br>standings.",
      "The official Formula 1 championship table after Round 2 in Canada. Points are the league's own; the table is transcribed from the stewards' post.",
      [`After Round 2 · Canada`, "Official", "Season 4"]
    )}
    <div class="shell">
      <div class="standings-layout">
        <div class="panel driver-table">
          <div class="panel-head"><h3>Drivers' championship</h3><span>${standings.drivers.length} drivers</span></div>
          ${standings.drivers.map((driver) => {
            const team = VGS.teamOf(teams, driver.team);
            return `<div class="stand-row">
              <span class="pos">${driver.pos}</span>
              <span class="num">#${VGS.esc(driver.number)}</span>
              <div class="who"><b>${flagImg(driver.flagCode, driver.name)} ${VGS.esc(driver.name)}</b><span>${teamDot(team)}${VGS.esc(team.name)}</span></div>
              <span class="pts">${driver.points}</span>
            </div>`;
          }).join("")}
          <div class="panel-foot"><span>Leader: ${VGS.esc(standings.drivers[0]?.name || "—")}</span><a href="${VGS.esc(league.standingsUrl)}" target="_blank" rel="noopener">Official post →</a></div>
        </div>

        <div class="panel team-table">
          <div class="panel-head"><h3>Constructors' championship</h3><span>${standings.constructors.length} teams</span></div>
          ${standings.constructors.map((row) => {
            const team = VGS.teamOf(teams, row.team);
            return `<div class="stand-row">
              <span class="pos">${row.pos}</span>
              <div class="team-name-cell">${teamDot(team)}<b>${VGS.esc(team.name)}</b></div>
              <span class="pts">${row.points}</span>
            </div>`;
          }).join("")}
          <div class="panel-foot"><span>Top team: ${VGS.esc(VGS.teamOf(teams, standings.constructors[0]?.team).name)}</span><a href="${VGS.esc(league.standingsUrl)}" target="_blank" rel="noopener">Official post →</a></div>
        </div>
      </div>

      <div class="panel result-panel">
        <div class="panel-head"><h3>Round 1 · ${VGS.esc(round?.name || "Austria")}</h3><span>${round ? `Fastest lap ${VGS.esc(round.fastestLap)} · Pole ${VGS.esc(round.pole)}` : ""}</span></div>
        <div class="result-list">${resultRows}</div>
      </div>

      <div class="data-note"><b>About this table.</b> ${VGS.esc(standings.note)}</div>

      <section class="join-banner">
        <div>
          <p class="eyebrow"><i></i>Season 4</p>
          <h2>Chase the title.</h2>
          <p>A seat is the first point. Apply in the Team Applications forum and the stewards take it from there.</p>
        </div>
        <div class="actions">
          <a class="btn btn-light" href="join.html">How to apply</a>
          <a class="btn btn-ghost" href="${VGS.esc(league.resultsUrl)}" target="_blank" rel="noopener" style="border-color:rgba(255,255,255,.4)">Race results</a>
        </div>
      </section>
    </div>`;
}

/* ------------------------------------------------------------------ join */
async function renderJoin(league) {
  const [teamsData, lineups] = await Promise.all([
    VGS.json("data/teams.json"),
    VGS.json("data/lineups.json"),
  ]);
  const teams = teamsData.teams;
  const openSeats = teams.reduce((count, team) => {
    const roster = lineups.teams[team.key] || {};
    return count + Math.max(0, 9 - seatCount(roster));
  }, 0);

  const seatTypes = [
    ["Race driver", "Two main seats per team. F1 and F2 both race on the same weekend."],
    ["Reserve driver", "The seat that steps in when a main driver cannot make the grid."],
    ["Team principal", "Run the team, manage the lineup and speak for it on race day."],
    ["Team CEO", "Own the team's direction and the people around it."],
    ["Race engineer", "Strategy, setup and the pit wall — the voice in the driver's ear."],
    ["Team boss", "The top seat in the team, above the day-to-day racing staff."],
  ];

  const localRaceTime = (key) => {
    const series = league.series.find((item) => item.key === key);
    const local = series ? VGS.localRange(series.start, series.end, series.day) : null;
    return local ? `${local.start} ${local.zone} on ${local.day}s` : null;
  };
  const f1Time = localRaceTime("f1");
  const f2Time = localRaceTime("f2");
  const gt3Time = localRaceTime("gt3");

  const faq = [
    ["Do I need a team to apply?", "No. Free agents are welcome. Open a post in the Team Applications forum, say you are a free agent, and the staff will match you with a team that has a seat."],
    ["Which game does VGS use?", `F1 and F2 run on ${league.game.name}. GT3 runs on ${league.gt3Game.name} in the Endurance Division server.`],
    ["When are the races?", f1Time && f2Time && gt3Time
      ? `F1 starts at ${f1Time} and F2 at ${f2Time}. GT3 runs at ${gt3Time} in the Endurance Division. The exact session times are posted before every round.`
      : "F1 starts at 10:25 UTC on Sundays and F2 at 12:30 UTC. GT3 runs on Saturdays at 12:30 UTC in the Endurance Division. The exact session times are posted before every round."],
    ["Can I join mid-season?", "Applications stay open. Whether a seat is free depends on the current grid — the Team Applications forum is the place to ask."],
  ];

  document.getElementById("app").innerHTML = `
    ${VGS.pageHero(
      "Join VGS",
      "Your seat<br>is waiting.",
      "VGS is a Roblox racing league with real teams, real seats and a full race weekend. Applications run through the Team Applications forum on Discord — here is exactly what to bring.",
      [`${openSeats} open seats`, "F1 · F2 · GT3", "800 Robux prize pool"]
    )}
    <div class="shell">
      <div class="join-top">
        <div>
          <div class="steps">
            <div class="step"><div class="step-num">1</div><div><h3>Open the Team Applications forum</h3><p>Join the VGS Discord and go to the Team Applications channel. Every application is a new post there, so nothing gets lost in chat.</p></div></div>
            <div class="step"><div class="step-num">2</div><div><h3>Tell us who you are</h3><p>Your Roblox name, the series you want (F1 or F2), and whether you already have a team or are a free agent. Add the seat you are after — driver, reserve, principal, engineer or staff.</p></div></div>
            <div class="step"><div class="step-num">3</div><div><h3>Wait for a steward</h3><p>A steward answers as soon as one is around. If a team has a seat, they will confirm it and put the roles on your name. No application, no seat.</p></div></div>
          </div>
        </div>
        <aside class="apply-card" aria-label="How to apply">
          <div class="apply-head">
            <img src="assets/logo.png" alt="" width="512" height="512">
            <div><b>VGS · Team Applications</b><span>Formula Division · Season 4</span></div>
          </div>
          <dl>
            <div class="apply-field"><dt>Roblox name</dt><dd>The name you race under, exactly as it appears in game.</dd></div>
            <div class="apply-field"><dt>Series</dt><dd>F1 or F2. GT3 applications go to the Endurance Division server.</dd></div>
            <div class="apply-field"><dt>Team</dt><dd>Your current team, or write free agent.</dd></div>
            <div class="apply-field"><dt>Seat</dt><dd>Main driver, reserve, principal, CEO, engineer or boss.</dd></div>
          </dl>
          <div class="actions">
            <a class="btn btn-primary" href="${VGS.esc(league.applyUrl)}" target="_blank" rel="noopener">Open applications</a>
            <a class="btn btn-ghost" href="${VGS.esc(league.discord)}" target="_blank" rel="noopener">Discord</a>
          </div>
        </aside>
      </div>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">The weekend</p>
            <h2>Pick your series.</h2>
          </div>
          <p>Two formula series in one server, plus GT3 in the Endurance Division. Every series has its own race day and its own hosts.</p>
        </div>
        <div class="format-grid">${league.series.map(formatCard).join("")}</div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">Where you fit</p>
            <h2>Six ways into a team.</h2>
          </div>
          <p>A team is more than two drivers. The seat map on the grid page shows exactly what is filled and what is still open.</p>
        </div>
        <div class="seat-types">
          ${seatTypes.map(([title, body]) => `<article class="seat-type"><h3>${title}</h3><p>${body}</p></article>`).join("")}
        </div>
        <p class="note">Not sure which seat suits you? Ask in the Team Applications forum — the staff will point you at the teams that still need your role.</p>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">The people</p>
            <h2>Who runs the paddock.</h2>
          </div>
          <p>The chain of command, from the founder to the officials. For penalty appeals, open a ticket in the stewards channel.</p>
        </div>
        <div class="chain-grid">
          ${league.chain.map((person) => `<article class="chain-card"><b>${VGS.esc(person.name)}</b><span>${VGS.esc(person.role)}${person.detail ? ` · ${VGS.esc(person.detail)}` : ""}</span></article>`).join("")}
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">The reward</p>
            <h2>Racing for something.</h2>
          </div>
        </div>
        <div class="prize-card">
          <div>
            <div class="prize-big"><span>800</span> Robux</div>
            <p>Season 4 prize pool, funded by Sir Falken. Paid across the WDC podium and the constructors' champion.</p>
          </div>
          <div class="prize-split">
            <div><b>350</b><span>WDC P1</span></div>
            <div><b>200</b><span>WDC P2</span></div>
            <div><b>100</b><span>WDC P3</span></div>
            <div><b>150</b><span>WCC P1</span></div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="section-eyebrow">Questions</p>
            <h2>Before you post.</h2>
          </div>
        </div>
        <div class="faq">
          ${faq.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join("")}
        </div>
        <p class="note">The full rulebook lives in <a href="${VGS.esc(league.rulesUrl)}" target="_blank" rel="noopener" style="color:var(--ink)">#rules-and-regulations</a>. Penalty appeals go through the <a href="${VGS.esc(league.stewardsUrl)}" target="_blank" rel="noopener" style="color:var(--ink)">stewards channel</a>.</p>
      </section>

      <section class="join-banner">
        <div>
          <p class="eyebrow"><i></i>Lights out</p>
          <h2>See you on the grid.</h2>
          <p>The forum is open. Bring your Roblox name, pick a series and take the first seat that fits.</p>
        </div>
        <div class="actions">
          <a class="btn btn-light" href="${VGS.esc(league.applyUrl)}" target="_blank" rel="noopener">Apply now</a>
          <a class="btn btn-ghost" href="grid.html" style="border-color:rgba(255,255,255,.4)">See open seats</a>
        </div>
      </section>
    </div>`;
}

/* ------------------------------------------------------------------ boot */
document.addEventListener("DOMContentLoaded", async () => {
  const page = document.body.dataset.page;
  try {
    const league = await VGS.json("data/league.json");
    VGS.shell(league, page);
    if (page === "home") await renderHome(league);
    if (page === "grid") await renderGrid(league);
    if (page === "calendar") await renderCalendar(league);
    if (page === "standings") await renderStandings(league);
    if (page === "join") await renderJoin(league);
  } catch (error) {
    VGS.fail(error);
  }
});
