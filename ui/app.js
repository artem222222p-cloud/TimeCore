"use strict";
const $ = (q) => document.querySelector(q),
  esc = (s) =>
    String(s ?? "").replace(
      /[<>"'&]/g,
      (c) =>
        ({
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
          "&": "&amp;",
        })[c],
    );
const icon = (n) =>
  `<i class="i" style="--icon:url(icons/${n}.svg)" aria-hidden="true"></i>`;
const btn = (a, t, c = "btn", tip = "") =>
  `<button class="${c}" data-action="${esc(a)}" ${tip ? 'title="' + esc(tip) + '" aria-label="' + esc(tip) + '"' : ""}>${t}</button>`;
const day = (d = new Date()) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const iso = (d) =>
  [
    d.getFullYear(),
    ("0" + (d.getMonth() + 1)).slice(-2),
    ("0" + d.getDate()).slice(-2),
  ].join("-");
const fmt = (d, opts = { day: "numeric", month: "long", year: "numeric" }) => {
  const key = JSON.stringify(opts);
  if (!datesFmt.has(key))
    datesFmt.set(key, new Intl.DateTimeFormat("ru", opts));
  return datesFmt.get(key).format(d).replace(/ г\.$/, "");
};
const at = (t) => new Date(t * 1000),
  clock = (t) => timeFmt.format(at(t));
const duration = (t, big = false) => {
  t = Math.round(t);
  const h = Math.floor(t / 3600),
    m = Math.floor(t / 60) % 60,
    s = t % 60;
  let val = h ? h + " ч " + m + " мин" : m ? m + " мин" : s + " с";
  return big ? val.replace(/[а-я]+/g, "<span>$&</span>") : val;
};
const datesFmt = new Map(),
  timeFmt = new Intl.DateTimeFormat("ru", {
    hour: "2-digit",
    minute: "2-digit",
  });
const pages = [
  ["Обзор", "layout-grid"],
  ["Приложения", "app-window"],
  ["Хронология", "clock-3"],
  ["Календарь", "calendar-days"],
  ["Сайты", "globe"],
  ["Итоги года", "trophy"],
  ["Компьютер", "monitor"],
  ["Настройки", "settings"],
];
const presets = ["Сегодня", "Вчера", "Неделя", "Месяц", "Год", "Всё время"];
const cats = [
  "Браузеры",
  "Игры",
  "Общение",
  "Работа",
  "Медиа",
  "Учёба",
  "Другое",
];
const aliases = {
  chrome: "Google Chrome",
  msedge: "Microsoft Edge",
  firefox: "Firefox",
  discord: "Discord",
  steam: "Steam",
  code: "Visual Studio Code",
  cs2: "Counter-Strike 2",
  spotify: "Spotify",
  explorer: "Проводник",
  timecore: "Time Core",
  telegram: "Telegram",
  brave: "Brave",
  winword: "Word",
  powerpnt: "PowerPoint",
};
function color(i) {
  const shift = { blue: 1, mint: 2, rose: 4 }[cfg.accent];
  if (i === shift)
    return document.body.classList.contains("autoLight")
      ? "#8265e8"
      : "#ac9aff";
  return [
    "var(--accent)",
    "#71bcf6",
    "#69d6bc",
    "#f2bd76",
    "#eb91b2",
    "#8a99ff",
    "#969aaa",
  ][i];
}
const label = (n) =>
  Object.hasOwn(aliases, n.toLowerCase()) ? aliases[n.toLowerCase()] : n;
function cat(n) {
  const id = cfg["cat:" + n];
  if (id !== undefined && cats[id]) return +id;
  const m = match(n);
  return m < 0 ? 6 : m;
}
function match(n) {
  return [
    /chrome|brave|firefox|opera|msedge|browser/i,
    /steam|cs2|valorant|minecraft|dota|fortnite|roblox|game/i,
    /discord|telegram|whatsapp|zoom|teams/i,
    /^code$|winword|excel|powerpnt|photoshop|figma|notion|devenv/i,
    /spotify|vlc|music|player|obs64/i,
    /anki|duolingo/i,
  ].findIndex((x) => x.test(n));
}
const logo = `<svg width="32" height="32" viewBox="0 0 32 32" fill="none"><path d="M27 10A12 12 0 1 0 27 22" stroke="currentColor" stroke-width="5.6" stroke-linecap="round"/><path d="M22 11L16 16L24 16" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
let order = "time",
  site = "",
  page = 0,
  period = 0,
  start = day(),
  end = add(start, 1),
  prev = add(start, -1),
  data = { rows: [], icons: {} },
  cfg = {},
  rows = [],
  focus = [],
  last = [],
  detail = "",
  mode = "focus",
  year = day().getFullYear(),
  query = "",
  filter = -1,
  limit = 100,
  revision = 0;
const bridge = window.chrome?.webview,
  send = (cmd, value = "") => bridge?.postMessage({ cmd, value });
function dates() {
  const t = day(),
    y = t.getFullYear(),
    m = t.getMonth();
  if (period < 6) {
    start = [
      t,
      add(t, -1),
      add(t, -6),
      new Date(y, m, 1),
      new Date(y, 0, 1),
      new Date(1970, 0, 1),
    ][period];
    end = period === 1 ? t : add(t, 1);
  }
  prev =
    period === 5 ? start : add(start, -Math.round((end - start) / 86400000));
}
function load(animate = true) {
  if (!animate && document.body.hasAttribute("aria-busy")) return;
  dates();
  let a = page === 0 ? prev : start,
    b = end;
  if (page === 3 || page === 5) {
    a = new Date(year, 0, 1);
    b = new Date(year + 1, 0, 1);
  }
  if (page === 7) a = end;
  if (animate) document.body.setAttribute("aria-busy", "true");
  send("read", { page, a: a / 1000, b: b / 1000, id: ++revision, animate });
}
function receive(d) {
  if (d.message) {
    document.body.removeAttribute("aria-busy");
    toast(d.message);
    if (d.reload) load(false);
    return;
  }
  if (d.id && d.id !== revision) return;
  document.body.removeAttribute("aria-busy");
  data = d;
  cfg = d.cfg || {};
  document.body.dataset.theme = cfg.theme || "dark";
  const light =
    cfg.theme === "light" ||
    (cfg.theme === "system" &&
      matchMedia("(prefers-color-scheme:light)").matches);
  document.body.classList.toggle("autoLight", light);
  document.body.style.setProperty(
    "--accent",
    (light
      ? { blue: "#2469b5", mint: "#097c6c", rose: "#b53772" }
      : { blue: "#84c1ff", mint: "#71dbbf", rose: "#ef9dbe" })[cfg.accent] ||
      "",
  );
  document.body.classList.toggle("still", cfg.motion === "0");
  render(d.animate !== false);
}
bridge?.addEventListener("message", (e) => receive(e.data));
function clip(src, a, b) {
  return src
    .filter((r) => r.b > a && r.a < b)
    .map((r) => ({
      ...r,
      a: Math.max(a, r.a),
      b: Math.min(b, r.b),
      s: Math.min(b, r.b) - Math.max(a, r.a),
    }));
}
const sum = (r) => r.reduce((n, x) => n + x.s, 0);
function group(r, key = (x) => x.n) {
  const m = new Map();
  for (let x of r) {
    let k = key(x);
    m.set(k, (m.get(k) || 0) + x.s);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
}
function render(animate = true) {
  let all = data.rows.map(([k, n, a, b]) => ({ k, n, a: +a, b: +b, s: b - a }));
  rows =
    page === 3 || page === 5
      ? clip(
          all,
          +new Date(year, 0, 1) / 1000,
          +new Date(year + 1, 0, 1) / 1000,
        )
      : clip(all, start / 1000, end / 1000);
  focus = rows.filter((x) => x.k === "focus");
  last = clip(
    all.filter((x) => x.k === "focus"),
    prev / 1000,
    start / 1000,
  );
  const nav = (i) =>
    btn(
      "page:" + i,
      icon(pages[i][1]) + "<span>" + pages[i][0] + "</span>",
      "nav " + (page === i ? "on" : ""),
      pages[i][0],
    );
  const paused = cfg.paused === "1";
  $("aside").innerHTML =
    `<div class="brand">${logo}<span>Time Core</span></div><div class="group">Статистика</div>${[0, 1, 2, 3, 4].map(nav).join("")}<div class="sep"></div><div class="group">Отчёты</div>${nav(5) + nav(6)}<div class="grow"></div>${btn("feedback", icon("message-circle") + "<span>Обратная связь</span>", "nav feedback", "Обратная связь")}${nav(7)}<div class="status"><i class="light" style="${data.faulted ? "background:#e57980" : paused ? "background:#efba78" : ""}"></i><span>${data.faulted ? "Ошибка" : paused ? "На паузе" : "Идёт учёт"}</span><div class="grow"></div>${btn("toggle:paused", icon(paused ? "play" : "pause"), "", paused ? "Продолжить учёт" : "Приостановить учёт")}</div>`;
  for (const el of document.querySelectorAll("aside .nav"))
    if (el.classList.contains("on")) el.setAttribute("aria-current", "page");
  const annual = [3, 5].includes(page);
  let range =
    period === 5
      ? "С начала наблюдений"
      : iso(add(start, 1)) === iso(end)
        ? fmt(start, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : fmt(start) + " — " + fmt(add(end, -1));
  $("header").innerHTML =
    `<div><h1>${detail ? esc(label(detail)) : pages[page][0]}</h1><div class="sub">${page === 7 ? "Параметры Time Core" : annual ? "Январь — декабрь" : range[0].toUpperCase() + range.slice(1)}</div></div>` +
    (page === 7
      ? ""
      : annual
        ? `<div class="flex">${btn("year:-1", icon("chevron-left"), "btn", "Прошлый год")}${year}${btn("year:1", icon("chevron-right"), "btn", "Следующий год")}</div>`
        : `<div class="flex"><div class="segment">${presets
            .slice(0, 5)
            .map((s, i) => btn("period:" + i, s, i === period ? "on" : ""))
            .join(
              "",
            )}</div>${btn("date", icon("calendar-days") + (period === 6 ? "Период" : period === 5 ? "Всё время" : "Даты") + icon("chevron-down"), "btn " + (period > 4 ? "on" : ""))}</div>`);
  const area = $("section");
  if (animate) {
    area.classList.remove("enter");
    void area.offsetWidth;
    area.classList.add("enter");
    $("main").scrollTop = 0;
  }
  area.innerHTML = detail
    ? details()
    : [overview, apps, timeline, calendar, sites, recap, pc, settings][page]();
  for (const el of area.querySelectorAll(".switch")) {
    el.setAttribute("role", "switch");
    el.setAttribute("aria-checked", String(el.classList.contains("checked")));
  }
  if (data.faulted)
    area.insertAdjacentHTML(
      "afterbegin",
      '<div class="card">Запись остановлена из-за ошибки. Проверь место на диске и перезапусти приложение.</div>',
    );
  else if (
    page === 0 &&
    !data.first &&
    !focus.length &&
    !paused &&
    period === 0
  )
    area.insertAdjacentHTML(
      "afterbegin",
      '<div class="card between"><p>Статистика появится через несколько секунд. При закрытии окна Time Core остаётся в трее.</p>' +
        btn("page:7", "Настроить", "text") +
        "</div>",
    );
}
function buckets(list) {
  const days = Math.round((end - start) / 86400000),
    hourly = days === 1;
  let bins = [],
    a =
      period === 5 && list.length
        ? day(at(list[0].a))
        : period === 5
          ? day()
          : start;
  while (a < end && bins.length < 10000) {
    let b = hourly
      ? new Date(+a + 3600000)
      : days <= 31
        ? add(a, 1)
        : days <= 370
          ? new Date(a.getFullYear(), a.getMonth() + 1, 1)
          : new Date(a.getFullYear() + 1, 0, 1);
    bins.push({
      a: a / 1000,
      b: Math.min(+end, +b) / 1000,
      t: hourly
        ? ("0" + a.getHours()).slice(-2)
        : days <= 31
          ? a.getDate()
          : days <= 370
            ? fmt(a, { month: "short" }).slice(0, 3)
            : a.getFullYear(),
      s: 0,
      apps: new Set(),
      c: cats.map(() => 0),
    });
    a = b;
  }
  let j = 0;
  for (let r of list) {
    while (j < bins.length && bins[j].b <= r.a) j++;
    for (let i = j; i < bins.length && bins[i].a < r.b; i++) {
      const bin = bins[i],
        s = Math.max(0, Math.min(bin.b, r.b) - Math.max(bin.a, r.a));
      bin.apps.add(r.n);
      bin.s += s;
      bin.c[cat(r.n)] += s;
    }
  }
  return bins;
}
function spark(values, c) {
  if (!values.some(Boolean)) return "";
  let max = Math.max(...values),
    points = values.map((v, i) => [
      (i * 100) / (values.length - 1 || 1),
      38 - (34 * v) / max,
    ]);
  let path = "M" + points[0];
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1],
      [u, v] = points[i],
      mid = (x + u) / 2;
    path += " C" + mid + "," + y + " " + mid + "," + v + " " + u + "," + v;
  }
  return `<svg class="spark" preserveAspectRatio="none" viewBox="0 0 100 44"><defs><linearGradient id="g${c}" x2="0" y2="1"><stop stop-color="${color(c)}" stop-opacity=".24"/><stop offset="1" stop-color="${color(c)}" stop-opacity="0"/></linearGradient></defs><path d="${path} L100,44H0Z" fill="url(#g${c})"/><path d="${path}" fill="none" stroke="${color(c)}" stroke-width="1.7" vector-effect="non-scaling-stroke"/></svg>`;
}
function metric(i, name, value, sub = "", graph = "") {
  return `<div class="card metric"><div class="flex">${icon(i)}${name}</div><div class="value ${String(value).replace(/<[^>]+>/g, "").length > 11 ? "long" : ""}">${value}</div><small>${sub}</small>${graph}</div>`;
}
function card(title, content, action = "", cl = "") {
  return `<div class="card ${cl}"><div class="title"><h2>${title}</h2>${action}</div>${content}</div>`;
}
function chart(bins) {
  let max = Math.max(1, ...bins.map((b) => b.s)),
    hourly = end - start <= 90000000;
  let top = hourly ? 3600 : max <= 3600 ? 3600 : Math.ceil(max / 14400) * 14400;
  const y = (v) => (v === 0 ? "0" : v < 3600 ? v / 60 + " м" : v / 3600 + " ч");
  const step = Math.ceil(bins.length / 12);
  return (
    '<div class="chart">' +
    [0, 1, 2, 3, 4]
      .map(
        (n) =>
          `<div class="line" style="top:${n * 45}px"><span>${y((top * (4 - n)) / 4)}</span></div>`,
      )
      .join("") +
    '<div class="bars">' +
    bins
      .map((b, i) => {
        let tip =
          (hourly
            ? clock(b.a) + " – " + clock(b.b)
            : fmt(at(b.a)) + " – " + fmt(at(b.b - 1))) +
          " · " +
          duration(b.s);
        return `<div class="bar" role="button" tabindex="0" aria-label="${tip}" data-action="bin:${b.a}:${b.b}" data-tip="${tip}">${b.c
          .map((v, j) =>
            v
              ? `<i style="background:${color(j)};height:${(v / top) * 100}%" data-tip="${tip}&#10;${cats[j]} · ${duration(v)}"></i>`
              : "",
          )
          .reverse()
          .join("")}${i % step ? "" : "<small>" + b.t + "</small>"}</div>`;
      })
      .join("") +
    "</div></div>"
  );
}
function donut() {
  let total = sum(focus),
    offset = 0,
    items = group(focus, (r) => cat(r.n)),
    circles = "",
    legend = "";
  for (let [i, s] of items) {
    const pct = (s / total) * 100;
    circles += `<circle cx="60" cy="60" r="52" pathLength="100" stroke="${color(i)}" stroke-dasharray="${Math.max(0.05, pct - (items.length > 1 ? 0.75 : 0))} 100" stroke-dashoffset="-${offset}" data-action="cat:${i}" data-tip="${cats[i]} · ${duration(s)}"/>`;
    offset += pct;
    legend += `<div data-action="cat:${i}" role="button" tabindex="0" data-tip="${duration(s)}"><i class="dot" style="background:${color(i)}"></i>${cats[i]}<div class="grow"></div>${Math.round(pct) || "&lt;1"}%</div>`;
  }
  return card(
    "Категории",
    `<div class="cats"><div class="ring"><svg viewBox="0 0 120 120" stroke-width="12" fill="none"><circle cx="60" cy="60" r="52" stroke="var(--line)"/>${circles}</svg><div class="center"><strong>${items.length}</strong><small>${plural(items.length, ["категория", "категории", "категорий"])}</small></div></div><div class="legend">${legend || "<p>Пока нет данных</p>"}</div></div>`,
    btn("page:1", icon("arrow-up-right"), "text", "Изменить категории"),
  );
}
const empty = (s) => '<div class="empty">' + s + "</div>";
function appIcon(n) {
  const src = data.icons?.[n];
  return src && /^data:image\/(png|svg\+xml);base64,[a-zA-Z0-9+/=]+$/.test(src)
    ? `<img alt="" src="${src}">`
    : `<span class="badge" style="color:${color(cat(n))}">${esc(n[0]?.toUpperCase())}</span>`;
}
function table(list, top = false) {
  let groups = group(list),
    total = sum(list),
    max = groups[0]?.[1] || 1;
  if (!top)
    groups = groups.filter(
      ([n]) =>
        (label(n) + " " + n).toLowerCase().includes(query.toLowerCase()) &&
        (filter === -1 || cat(n) === filter),
    );
  if (!top && order === "name")
    groups.sort(([a], [b]) => label(a).localeCompare(label(b), "ru"));
  if (!groups.length)
    return empty(
      query || filter !== -1
        ? "Совпадений нет"
        : "За этот период данных пока нет",
    );
  return (
    '<div class="row head"><span>Приложение</span><span>Категория</span><span>Время</span><span>Доля</span><span></span></div>' +
    groups
      .slice(0, top ? 5 : limit)
      .map(([n, s]) => {
        let i = cat(n);
        return btn(
          "app:" + n,
          `<div class="cell">${appIcon(n)}<span class="clip">${esc(label(n))}</span></div><div class="flex small"><i class="dot" style="background:${color(i)}"></i>${cats[i]}</div><div class="flex"><span class="time">${duration(s)}</span><div class="track"><i style="width:${(100 * s) / max}%;background:${color(i)}"></i></div></div><span class="small">${((100 * s) / total).toFixed(1).replace(".", ",")}%</span>${icon("chevron-right")}`,
          "row",
        );
      })
      .join("") +
    (!top && groups.length > limit ? btn("more", "Показать ещё") : "")
  );
}
function overview() {
  const idle = rows.filter((x) => x.k === "idle"),
    total = sum(focus),
    old = sum(last),
    bins = buckets(focus);
  let diff = old ? Math.round((total / old - 1) * 100) : 0;
  let delta = old
    ? `<span class="delta" style="color:var(--change)">${diff >= 0 ? "↗ +" : "↘ "}${diff}%</span>${period === 0 ? "ко вчерашнему дню" : "к прошлому периоду"}`
    : "В активных окнах";
  const counts = bins.map((b) => b.apps.size);
  return (
    '<div class="stats">' +
    metric(
      "clock-3",
      "Активное время",
      duration(total, true),
      delta,
      spark(
        bins.map((b) => b.s),
        0,
      ),
    ) +
    metric(
      "app-window",
      "Приложения",
      group(focus).length,
      focus.length + " " + plural(focus.length, ["сеанс", "сеанса", "сеансов"]),
      spark(counts, 1),
    ) +
    metric(
      "moon",
      "Без действий",
      duration(sum(idle), true),
      cfg.idle === "0"
        ? "Учёт отключён"
        : "Порог · " + (cfg.idle || 5) + " мин",
      spark(
        buckets(idle).map((b) => b.s),
        2,
      ),
    ) +
    '</div><div class="split">' +
    card(
      "Активность",
      chart(bins),
      "<small>" +
        (end - start <= 90000000
          ? "По часам"
          : end - start <= 31 * 86400000
            ? "По дням"
            : end - start > 370 * 86400000
              ? "По годам"
              : "По месяцам") +
        "</small>",
    ) +
    donut() +
    "</div>" +
    card(
      "Топ приложений",
      table(focus, true),
      btn("page:1", "Все приложения " + icon("chevron-right"), "text"),
      "table",
    )
  );
}
function plural(n, a) {
  return a[
    n % 10 === 1 && n % 100 !== 11
      ? 0
      : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
        ? 1
        : 2
  ];
}
function sessionRows(list, which = "focus") {
  if (!list.length) return empty("Сеансов за этот период пока нет");
  const recent = list.slice(-limit).reverse();
  return (
    recent
      .map(
        (x) =>
          `<div class="entry"><div class="cell">${x.k === "idle" ? icon("moon") : appIcon(x.n)}<span class="clip">${x.k === "idle" ? "Без действий" : esc(x.k === "site" ? x.n : label(x.n))}</span></div><div class="flex"><small>${fmt(at(x.a), { day: "numeric", month: "short" })} · ${clock(x.a)} — ${clock(x.b)}${iso(at(x.a)) !== iso(at(x.b)) ? " (" + fmt(at(x.b), { day: "numeric", month: "short" }) + ")" : ""}</small><span class="time">${duration(x.s)}</span></div></div>`,
      )
      .join("") +
    (list.length > limit
      ? btn("more", "Показать ещё " + Math.min(100, list.length - limit))
      : "")
  );
}
const opt = (values, selected) =>
  values
    .map(
      (v, i) =>
        `<option value="${i}" ${String(i) === String(selected) ? "selected" : ""}>${esc(v)}</option>`,
    )
    .join("");
const filtered = () => rows.filter((x) => x.k === mode);
function apps() {
  return (
    `<div class="between wrap"><div class="segment">${btn("mode:focus", "Активные", mode === "focus" ? "on" : "") + btn("mode:bg", "В фоне", mode === "bg" ? "on" : "")}</div><div class="flex"><input type="search" id="query" placeholder="Поиск приложения" aria-label="Поиск приложения" value="${esc(query)}"><select id="category" aria-label="Категория"><option value="-1">Все категории</option>${opt(cats, filter)}</select><select id="sort" aria-label="Сортировка"><option value="time">По времени</option><option value="name" ${order === "name" ? "selected" : ""}>По имени</option></select></div></div>` +
    (mode === "bg"
      ? `<p>Программы с открытым окном вне фокуса. Их интервалы могут совпадать. ${cfg.background !== "1" ? btn("toggle:background", "Включить учёт", "text") : ""}</p>`
      : "") +
    `<div class="card table" id="apps">${table(filtered())}</div>`
  );
}
function details() {
  const spans = filtered().filter((x) => x.n === detail),
    total = sum(spans),
    longest = spans.reduce((m, x) => Math.max(m, x.s), 0);
  const launches = rows.filter(
    (x) => x.k === "launch" && x.n === detail,
  ).length;
  const hours = Array(24).fill(0);
  for (let x of spans) {
    let t = x.a;
    while (t < x.b) {
      let d = at(t),
        u = Math.min(x.b, t + 3600 - d.getMinutes() * 60 - d.getSeconds());
      hours[d.getHours()] += u - t;
      t = u;
    }
  }
  const peak = hours.indexOf(Math.max(...hours));
  const names = excluded();
  return (
    `<div class="between wrap">${btn("back", icon("arrow-left") + "Назад")}<div class="flex"><small>Категория</small><select id="changeCat">${opt(cats, cat(detail))}</select>${btn("exclude", names.includes(detail) ? "Учитывать снова" : "Исключить")}</div></div><div class="stats">${metric("clock-3", mode === "bg" ? "В фоне" : "Активное время", duration(total, true), spans.length + " " + plural(spans.length, ["сеанс", "сеанса", "сеансов"])) + metric("timer", "В среднем", duration(total / (spans.length || 1), true), "За один сеанс") + metric("trophy", "Рекорд сеанса", duration(longest, true), launches + " " + plural(launches, ["запуск", "запуска", "запусков"]) + " процесса")}</div>` +
    (spans.length
      ? card(
          "Когда используется",
          `<div class="grid">${[
            ["Впервые за период", spans[0].a],
            ["Последний раз", spans.at(-1).b],
            ["Самый активный час", null],
          ]
            .map(
              ([s, t]) =>
                `<div><small>${s}</small><h3>${t ? fmt(at(t)) + " · " + clock(t) : peak + ":00 – " + (peak + 1) + ":00"}</h3></div>`,
            )
            .join("")}</div>`,
        )
      : "") +
    (spans.length
      ? card(
          "Распределение времени",
          chart(buckets(spans)),
          "<small>За выбранный период</small>",
        )
      : "") +
    card(
      "История сеансов",
      sessionRows(spans),
      btn("period:5", "За всё время", "text"),
    )
  );
}
function splitDays(list) {
  let m = new Map();
  for (let x of list) {
    let a = x.a;
    while (a < x.b) {
      const d = day(at(a)),
        key = iso(d),
        b = Math.min(x.b, +add(d, 1) / 1000);
      if (!m.has(key)) m.set(key, []);
      m.get(key).push({ ...x, a, b, s: b - a });
      a = b;
    }
  }
  return m;
}
function lineOfDay(key, items) {
  let d = new Date(key + "T00:00:00"),
    a = +d / 1000,
    l = (add(d, 1) - d) / 1000;
  return `<div class="daily"><div class="between">${btn("day:" + key, fmt(d), "text")}<small>${duration(sum(items.filter((x) => x.k === "focus")))}</small></div><div class="strip">${items.map((x) => `<i style="left:${((x.a - a) / l) * 100}%;width:${(x.s / l) * 100}%;background:${x.k === "idle" ? "#606172" : color(cat(x.n))}" data-tip="${esc(x.k === "idle" ? "Без действий" : label(x.n))} · ${clock(x.a)} – ${clock(x.b)}"></i>`).join("")}</div><div class="between ticks">${[0, 6, 12, 18, 24].map((h) => "<small>" + ("0" + h).slice(-2) + ":00</small>").join("")}</div></div>`;
}
function timeline() {
  const list = rows.filter((x) => ["focus", "idle"].includes(x.k)),
    days = [...splitDays(list)].reverse();
  return (
    card(
      "Распорядок дня",
      days.length
        ? days
            .slice(0, limit / 5)
            .map(([k, r]) => lineOfDay(k, r))
            .join("") + (days.length > limit / 5 ? btn("more", "Ещё дни") : "")
        : empty("В этот период записей нет"),
      "<small>Серый · без действий</small>",
    ) + card("Последние сеансы", sessionRows(list))
  );
}
function calendar() {
  let days = splitDays(focus),
    first = new Date(year, 0, 1),
    offset = (first.getDay() + 6) % 7,
    html = "";
  for (let i = 0; i < offset; i++) html += "<i></i>";
  for (let d = first; d.getFullYear() === year; d = add(d, 1)) {
    const s = sum(days.get(iso(d)) || []),
      mix = s ? Math.min(100, 20 + (80 * s) / 36000) : 0;
    html += `<button ${d > day() ? "disabled" : ""} data-action="day:${iso(d)}" class="square" aria-label="${fmt(d)}" style="--pct:${mix}%" data-tip="${fmt(d)} · ${duration(s)}"></button>`;
  }
  const best = [...days]
    .map(([k, v]) => [k, sum(v)])
    .sort((a, b) => b[1] - a[1]);
  return (
    card(
      "Активность за год",
      `<div class="months">${Array.from({ length: 12 }, (_, i) => "<small>" + fmt(new Date(year, i, 1), { month: "short" }) + "</small>").join("")}</div><div class="heat">${html}</div><p>Чем насыщеннее цвет, тем больше времени за ПК. Выбери день, чтобы открыть подробности.</p>`,
      "<small>" +
        days.size +
        " " +
        plural(days.size, ["день", "дня", "дней"]) +
        " с данными</small>",
    ) +
    card(
      "Самые активные дни",
      best
        .slice(0, 10)
        .map(
          ([k, t]) =>
            `<div class="entry">${btn("day:" + k, fmt(new Date(k + "T00:00:00")), "text")}${duration(t)}</div>`,
        )
        .join("") || empty("История появится после первых сеансов"),
    )
  );
}
function sites() {
  const list = rows.filter((x) => x.k === "site"),
    groups = group(list);
  const connection = (title, ok) =>
    `<span class="flex"><i class="dot" style="background:${ok ? "var(--change)" : "var(--dim)"}"></i>${title} · ${ok ? "на связи" : "нет связи"}</span>`;
  if (site) {
    const visits = list.filter((x) => x.n === site);
    return (
      "<div>" +
      btn("site:", icon("arrow-left") + "Все сайты") +
      "</div>" +
      card(
        esc(site),
        sessionRows(visits),
        "<small>" + duration(sum(visits)) + "</small>",
      )
    );
  }
  return (
    card(
      "Учёт сайтов",
      `<p>Для Chrome и Edge. Учитывается домен активной вкладки, без пути и поискового запроса. Инкогнито пропускается. Время уже входит в статистику браузера.</p><div class="flex connections">${connection("Chrome", data.chrome)}${connection("Edge", data.msedge)}${btn("refresh", "Обновить", "text")}</div><details ${!groups.length ? "open" : ""}><summary>Как подключить расширение</summary><ol><li>Включи учёт сайтов здесь.</li><li>Открой <code>chrome://extensions</code> или <code>edge://extensions</code>. Включи режим разработчика.</li><li>Нажми «Загрузить распакованное расширение» и выбери папку <code>ext</code> установленного Time Core.</li><li>Перейди на обычный сайт, подожди несколько секунд и вернись сюда.</li></ol><div class="flex">${btn("copyPath", "Скопировать путь")}${btn("folder", "Показать папку ext")}</div></details>`,
      toggle("sites"),
    ) +
    card(
      "По доменам",
      groups
        .slice(0, limit)
        .map(
          ([n, s]) =>
            `<div class="entry"><button class="cell text" data-action="site:${esc(n)}">${icon("globe")}<span class="clip">${esc(n)}</span></button><div class="flex" style="width:40%"><div class="track"><i style="width:${(100 * s) / groups[0][1]}%;background:var(--accent)"></i></div><span class="time">${duration(s)}</span></div></div>`,
        )
        .join("") || empty("За выбранный период сайтов нет"),
      "<small>" + duration(sum(list)) + "</small>",
    ) +
    (groups.length > limit ? btn("more", "Ещё домены") : "") +
    setting(
      "Удалить историю сайтов",
      "Удаляет домены за всё время. На статистику приложений не влияет.",
      btn("eraseSites", "Удалить…"),
    )
  );
}
function recap() {
  const daily = [...splitDays(focus)]
    .map(([k, v]) => [k, sum(v)])
    .sort((a, b) => b[1] - a[1]);
  const apps = group(focus),
    longest = focus.reduce((a, b) => (a.s > b.s ? a : b), { s: 0 });
  const milestones = [
    ["Первый день", daily.length, 1, "дн."],
    ["Неделя в истории", daily.length, 7, "дн."],
    ["Сотня часов", sum(focus) / 3600, 100, "ч"],
    ["Тысяча часов", sum(focus) / 3600, 1000, "ч"],
    ["Целая коллекция", apps.length, 30, "прил."],
    ["В игре", sum(focus.filter((x) => cat(x.n) === 1)) / 3600, 100, "ч"],
  ];
  return (
    `<div class="card annual"><div><p>Твой ${year} год</p><div class="value">${duration(sum(focus), true)}</div><p>${daily.length} ${plural(daily.length, ["активный день", "активных дня", "активных дней"])} · ${apps.length} ${plural(apps.length, ["приложение", "приложения", "приложений"])}</p></div>${logo}</div>` +
    '<div class="stats">' +
    metric(
      "flame",
      "Рекорд дня",
      duration(daily[0]?.[1] || 0, true),
      daily.length ? fmt(new Date(daily[0][0] + "T00:00:00")) : "Нет данных",
    ) +
    metric(
      "trophy",
      "Приложение года",
      duration(apps[0]?.[1] || 0, true),
      apps.length ? esc(label(apps[0][0])) : "Нет данных",
    ) +
    metric(
      "timer",
      "Самый долгий сеанс",
      duration(longest.s, true),
      longest.n ? esc(label(longest.n)) : "Нет данных",
    ) +
    "</div>" +
    card(
      "Достижения за год",
      '<div class="grid">' +
        milestones
          .map(
            ([t, v, m, u]) =>
              `<div class="award ${v >= m ? "won" : ""}">${icon("trophy")}<h3>${t}</h3><div class="track"><i style="width:${Math.min(100, (v / m) * 100)}%;background:var(--accent)"></i></div><small>${Math.floor(v)} / ${m} ${u}</small></div>`,
          )
          .join("") +
        "</div>",
    )
  );
}
function pc() {
  const online = rows.filter((x) => x.k === "pc"),
    lock = rows.filter((x) => x.k === "lock"),
    boots = rows.filter((x) => x.k === "boot");
  const days = [...splitDays(focus)].reverse();
  function mean(last) {
    if (!days.length) return "—";
    const n = Math.round(
      days.reduce((n, [k, r]) => {
        const t = at(last ? r.at(-1).b - 1 : r[0].a);
        return n + t.getHours() * 60 + t.getMinutes();
      }, 0) / days.length,
    );
    return (
      ("0" + Math.floor(n / 60)).slice(-2) + ":" + ("0" + (n % 60)).slice(-2)
    );
  }
  return (
    '<div class="stats">' +
    metric("power", "Загрузки Windows", boots.length, "Замеченные трекером") +
    metric(
      "monitor",
      "Время работы ПК",
      duration(sum(online), true),
      "При включённом учёте",
    ) +
    metric("moon", "Заблокирован", duration(sum(lock), true), "Без учёта сна") +
    "</div>" +
    card(
      "Первый и последний сеанс",
      days
        .slice(0, limit)
        .map(
          ([k, r]) =>
            `<div class="entry">${btn("day:" + k, fmt(new Date(k + "T00:00:00")), "text")}<span>${clock(r[0].a)} – ${clock(r.at(-1).b)}</span><span class="time">${duration(sum(r))}</span></div>`,
        )
        .join("") || empty("Пока нет данных"),
      "<small>В среднем " + mean(false) + " – " + mean(true) + "</small>",
    ) +
    (days.length > limit ? btn("more", "Ещё дни") : "") +
    resources()
  );
}
const toggle = (key) =>
  btn(
    "toggle:" + key,
    `<span></span>`,
    "switch " +
      (cfg[key] === "1" || (key === "motion" && cfg[key] !== "0")
        ? "checked"
        : ""),
    {
      startup: "Запуск вместе с Windows",
      sites: "Учёт сайтов",
      background: "Учёт фоновых окон",
      motion: "Анимации",
      widget: "Виджет",
      paused: "Пауза",
    }[key],
  );
const setting = (t, s, control) =>
  `<div class="setting"><div><h3>${t}</h3><p>${s}</p></div>${control}</div>`;
const menu = (key, values, def) =>
  `<select aria-label="${key}" data-key="${key}">${Object.entries(values)
    .map(
      ([k, t]) =>
        `<option ${(cfg[key] || def) === k ? "selected" : ""} value="${k}">${t}</option>`,
    )
    .join("")}</select>`;
function excluded() {
  return (cfg.exclude || "").split(",").filter(Boolean);
}
function resources() {
  return card(
    "Ресурсы Time Core",
    `<div class="grid"><div><small>ОЗУ сейчас</small><h3>${data.ram || 0} МБ</h3></div><div><small>Последний замер в трее</small><h3>${data.backgroundRam ? data.backgroundRam + " МБ" : "Ещё не измерено"}</h3></div><div><small>История на диске</small><h3>${((data.dbSize || 0) / 1048576).toFixed(2)} МБ</h3></div></div><p class="note">Сумма рабочих наборов программы, моста расширения и WebView2 может повторно учитывать общие страницы памяти. Для фонового замера закрой окно на 10 секунд и открой снова через трей.</p>`,
    btn("refresh", "Обновить", "text"),
  );
}
function contact() {
  return `<div class="contact"><div class="flex contactHead">${icon("send")}<span>Telegram</span>${btn("contact", "@Normals_people " + icon("arrow-up-right"), "text")} </div>
 <a href="https://t.me/Normals_people" data-action="contact" class="address">https://t.me/Normals_people</a>
 <div class="flex wrap">${btn("idea", icon("lightbulb") + "Предложить идею", "btn primary")}${btn("bug", icon("bug") + "Сообщить об ошибке")}</div>
 <p>Откроется чат в Telegram. Проверь текст перед отправкой. Статистика и файлы не прикрепляются.</p></div>`;
}
function settings() {
  return (
    card(
      "Основное",
      setting(
        "Автозапуск",
        "При входе в Windows запускать в трее.",
        toggle("startup"),
      ) +
        setting(
          "Виджет",
          "Время за сегодня поверх других окон.",
          toggle("widget"),
        ) +
        setting(
          "Пауза при бездействии",
          "Если нет ввода с мыши или клавиатуры. При просмотре видео можно отключить.",
          menu(
            "idle",
            {
              0: "Никогда",
              1: "1 минута",
              2: "2 минуты",
              5: "5 минут",
              10: "10 минут",
              15: "15 минут",
              30: "30 минут",
              60: "1 час",
            },
            "5",
          ),
        ) +
        setting(
          "Фоновые окна",
          "Учитывать открытые окна отдельно от активных.",
          toggle("background"),
        ) +
        setting(
          "Исключения",
          "Имена программ без .exe, через запятую. История сохранится.",
          btn("edit", "Изменить · " + excluded().length),
        ),
    ) +
    card(
      "Оформление",
      setting(
        "Тема",
        "Цвет фона и панелей",
        menu(
          "theme",
          {
            dark: "Графит",
            light: "Светлая",
            night: "Полночь",
            system: "Как в Windows",
          },
          "dark",
        ),
      ) +
        setting(
          "Акцент",
          "Кнопки и диаграммы",
          menu(
            "accent",
            {
              violet: "Лаванда",
              blue: "Голубой",
              mint: "Мята",
              rose: "Розовый",
            },
            "violet",
          ),
        ) +
        setting(
          "Плавные переходы",
          "Учитывается настройка анимации Windows.",
          toggle("motion"),
        ),
    ) +
    card(
      "Данные",
      setting(
        "История за всё время",
        "CSV открывается в Excel. Копия базы включает настройки и историю.",
        btn("export", icon("download") + "Экспорт CSV"),
      ) +
        setting(
          "Резервная копия",
          "Хранится на этом компьютере в выбранной папке.",
          '<div class="flex">' +
            btn("backup", "Создать") +
            btn("restore", "Восстановить") +
            "</div>",
        ) +
        '<p class="note">История хранится локально в <code>%LocalAppData%\\TimeCore\\Data</code>. Закрытие окна оставляет учёт в трее. Для полного выхода нажми правой кнопкой на значок Time Core → «Выйти».</p>',
    ) +
    resources() +
    card(
      "Справка",
      setting(
        "Time Core 1.0",
        "Управление с клавиатуры и правила подсчёта.",
        btn("shortcut", "Как пользоваться"),
      ),
    )
  );
}
let toastTimer;
function toast(s) {
  const el = $("#toast");
  el.textContent = s;
  el.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.display = "none"), 3200);
}
function change(key, value) {
  send("set", { key, value: String(value) });
}
function info(title, content) {
  const d = $("dialog");
  d.innerHTML =
    '<div class="title"><h2 class="clip">' +
    title +
    "</h2>" +
    btn("dismiss", icon("x"), "btn", "Закрыть") +
    "</div>" +
    content;
  d.showModal();
}
function binDialog(a, b) {
  const hourly = b - a <= 3600;
  const name = hourly
    ? clock(a) + " – " + clock(b)
    : fmt(at(a)) +
      (iso(at(a)) !== iso(at(b - 1)) ? " — " + fmt(at(b - 1)) : "");
  const part = clip(
      detail ? filtered().filter((x) => x.n === detail) : focus,
      a,
      b,
    ),
    idle = detail
      ? []
      : clip(
          rows.filter((x) => x.k === "idle"),
          a,
          b,
        );
  let html =
    '<div class="entry"><small>' +
    (mode === "bg" ? "В фоне" : "Активное время") +
    "</small><strong>" +
    duration(sum(part)) +
    "</strong></div>";
  if (idle.length)
    html +=
      '<div class="entry"><small>Без действий</small><strong>' +
      duration(sum(idle)) +
      "</strong></div>";
  html += group(part)
    .map(
      ([n, s]) =>
        `<div class="entry"><div class="cell">${appIcon(n)}<span class="clip">${esc(label(n))}</span></div><span>${duration(s)}</span></div>`,
    )
    .join("");
  info(name, html);
}
function openHelp() {
  info(
    "Как пользоваться",
    `<p>Щёлкни по столбцу, чтобы узнать время по приложениям. Нажми категорию для фильтра. Выбери приложение, чтобы исправить категорию или исключить его.</p><p class="note">Сеанс — непрерывный интервал в активном окне. Запуск — новый процесс с окном, замеченный трекером. Эти числа могут отличаться.</p><p class="note">Неделя охватывает последние семь дней. Месяц и год начинаются с первого числа. В меню «Даты» доступны один день, период и вся история.</p><div class="entry">Разделы по порядку<code>Alt + 1…8</code></div><div class="entry">Назад из приложения<code>Esc</code></div><div class="entry">Поиск в списке<code>Ctrl + F</code></div>`,
  );
}
function modal(title, content) {
  const d = $("dialog");
  d.innerHTML = `<form><div class="title"><h2>${title}</h2>${btn("dismiss", icon("x"), "btn", "Закрыть")}</div>${content}<div class="between">${btn("dismiss", "Отмена")}<button class="btn primary" type="submit">Применить</button></div></form>`;
  d.showModal();
}
function dateDialog() {
  const a = iso(period === 5 ? day() : start),
    b = iso(add(end, -1)),
    now = iso(day());
  modal(
    "Выбрать период",
    `<div class="flex dates"><label>С<input id="start" type="date" min="1970-01-01" max="${now}" required value="${a}"></label><label>По<input id="end" type="date" min="1970-01-01" max="${now}" required value="${b}"></label></div><div class="flex options">${btn("same", "Один день") + btn("month", "Прошлый месяц") + btn("period:5", "Всё время")}</div>`,
  );
  $("#start").onchange = () => {
    if ($("#start").value > $("#end").value || a === b)
      $("#end").value = $("#start").value;
  };
  $("form").onsubmit = (e) => {
    e.preventDefault();
    if ($("#end").value < $("#start").value) {
      $("#end").focus();
      $("#end").setCustomValidity("Укажи дату не раньше начала периода");
      $("#end").reportValidity();
      return;
    }
    start = new Date($("#start").value + "T00:00:00");
    end = add(new Date($("#end").value + "T00:00:00"), 1);
    period = 6;
    $("dialog").close();
    load();
  };
  $("#end").oninput = () => $("#end").setCustomValidity("");
}
function go(p, category = -1) {
  detail = "";
  site = "";
  mode = "focus";
  query = "";
  filter = category;
  limit = 100;
  page = p;
  load();
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  e.preventDefault();
  const [cmd, ...args] = button.dataset.action.split(":"),
    v = args.join(":");
  $("#tip").style.display = "none";
  switch (cmd) {
    case "page":
      go(+v);
      break;
    case "cat":
      go(1, +v);
      break;
    case "bin":
      binDialog(+args[0], +args[1]);
      break;
    case "site":
      site = v;
      limit = 100;
      render();
      break;
    case "shortcut":
      openHelp();
      break;
    case "period":
      $("dialog").close();
      period = +v;
      limit = 100;
      load();
      break;
    case "year":
      year = Math.min(day().getFullYear(), Math.max(1970, year + Number(v)));
      load();
      break;
    case "day":
      period = 6;
      start = new Date(v + "T00:00:00");
      end = add(start, 1);
      go(0);
      break;
    case "mode":
      mode = v;
      render();
      break;
    case "app":
      detail = v;
      limit = 100;
      render();
      break;
    case "back":
      detail = "";
      render();
      break;
    case "more":
      limit += 100;
      render(false);
      break;
    case "date":
      dateDialog();
      break;
    case "dismiss":
      $("dialog").close();
      break;
    case "same":
      $("#end").value = $("#start").value;
      $("#end").setCustomValidity("");
      break;
    case "month": {
      let now = day();
      $("#start").value = iso(
        new Date(now.getFullYear(), now.getMonth() - 1, 1),
      );
      $("#end").value = iso(new Date(now.getFullYear(), now.getMonth(), 0));
      $("#end").setCustomValidity("");
      break;
    }
    case "refresh":
      load(false);
      break;
    case "toggle":
      change(
        v,
        v === "motion" ? (cfg.motion === "0" ? 1 : 0) : cfg[v] === "1" ? 0 : 1,
      );
      break;
    case "exclude": {
      let a = excluded();
      change(
        "exclude",
        (a.includes(detail)
          ? a.filter((x) => x !== detail)
          : a.concat(detail)
        ).join(","),
      );
      break;
    }
    case "edit":
      modal(
        "Исключения",
        `<p>Через запятую, например chrome, discord. Новые сеансы этих приложений не записываются.</p><input class="full" id="skip" maxlength="4000" value="${esc(excluded().join(", "))}">`,
      );
      $("form").onsubmit = (e) => {
        e.preventDefault();
        const names = $("#skip")
          .value.split(",")
          .map((s) =>
            s
              .trim()
              .toLowerCase()
              .replace(/\.exe$/, ""),
          )
          .filter(Boolean);
        change("exclude", [...new Set(names)].join(","));
        $("dialog").close();
      };
      break;
    case "feedback":
      info("Обратная связь", contact());
      break;
    case "idea":
    case "bug":
    case "contact":
    case "eraseSites":
    case "copyPath":
    case "folder":
    case "backup":
    case "restore":
    case "export":
      send(cmd);
      break;
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "query") {
    query = e.target.value;
    limit = 100;
    $("#apps").innerHTML = table(filtered());
  }
});
document.addEventListener("change", (e) => {
  let t = e.target;
  if (t.id === "sort") {
    order = t.value;
    $("#apps").innerHTML = table(filtered());
  }
  if (t.id === "category") {
    filter = +t.value;
    $("#apps").innerHTML = table(filtered());
  }
  if (t.id === "changeCat") change("cat:" + detail, t.value);
  if (t.dataset.key) change(t.dataset.key, t.value);
});
document.addEventListener("pointermove", (e) => {
  const tip = $("#tip"),
    el = e.target.closest("[data-tip]");
  if (!el) {
    tip.style.display = "none";
    return;
  }
  tip.textContent = el.dataset.tip;
  tip.style.display = "block";
  tip.style.left =
    Math.min(e.clientX + 13, innerWidth - tip.offsetWidth - 16) + "px";
  tip.style.top = Math.max(10, e.clientY - tip.offsetHeight - 12) + "px";
});
$("main").onscroll = () => ($("#tip").style.display = "none");
document.addEventListener("keydown", (e) => {
  if ($("dialog").open) return;
  if (e.key === "Escape" && (detail || site)) {
    detail = "";
    site = "";
    render();
  }
  if (e.target.matches("input,select,textarea")) return;
  if (["Enter", " "].includes(e.key) && e.target.matches("[role=button]")) {
    e.preventDefault();
    e.target.click();
  }
  if (e.key === "?") openHelp();
  if (e.altKey && e.key >= "1" && e.key <= "8") {
    e.preventDefault();
    go(Number(e.key) - 1);
  }
  if (e.altKey && e.key === "ArrowLeft" && (detail || site)) {
    e.preventDefault();
    detail = "";
    site = "";
    render();
  }
  if (e.ctrlKey && e.code === "KeyF" && page === 1 && !detail) {
    e.preventDefault();
    $("#query").focus();
  }
});
setInterval(() => {
  if (
    document.hasFocus() &&
    !document.hidden &&
    !$("dialog").open &&
    !document.activeElement.matches("select,input") &&
    [0, 1, 2, 4, 6].includes(page) &&
    period !== 1 &&
    end - start <= 32 * 86400000
  )
    load(false);
}, 15000);
load();

matchMedia("(prefers-color-scheme:light)").addEventListener("change", () => {
  if (cfg.theme === "system") receive({ ...data, animate: false });
});

let lastActive = Date.now();
window.addEventListener("blur", () => (lastActive = Date.now()));
window.addEventListener("focus", () => {
  if (
    Date.now() - lastActive > 3000 &&
    !$("dialog").open &&
    !document.activeElement.matches("select,input")
  )
    load(false);
});
