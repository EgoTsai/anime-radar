(() => {
  "use strict";

  const DATA = window.ANIME_RADAR_DATA;
  if (!DATA || !Array.isArray(DATA.items)) return;

  const STORAGE_WATCHLIST = "anime_radar_watchlist_v1";
  const STORAGE_LIVE_CACHE = "anime_radar_live_cache_v8";
  const VALID_TABS = new Set(["overview", "onair", "upcoming", "movie", "western", "rankings"]);
  const POSTER_FALLBACK_SVG = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="#1e2230"/><text x="100" y="150" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="14">ANIME RADAR</text></svg>');
  const STORAGE_THEME = "anime_radar_theme";
  const STORAGE_STYLE = "anime_radar_style_v2";
  const DEFAULT_STYLE = "murderdrones";
  const STORAGE_INCLUDE_JP = "anime_radar_include_jp";
  const REGION_LABEL = { tw: "台灣可看", intl: "依地區授權", jp: "日本限定" };

  const STYLE_THEMES = [
    {
      key: "murderdrones",
      name: "JCJenson",
      sub: "殺戮無人機 J & V・預設",
      avatar: "./assets/avatar_md.jpg",
      brandAvatar: "./assets/avatar_md.jpg",
      c1: "#eab308",
      c2: "#e11d48",
      darkBg: "#0c0d11",
      greet: (next, name, airing) =>
        next
          ? `[JCJenson] 掃描完成！距離《${name}》上線剩 ${next.d} 天，${airing} 部熱播中 ◈`
          : `[JCJenson] 目前 ${airing} 部任務熱播中，隨時待命 ◈`,
    },
    {
      key: "frieren",
      name: "芙莉蓮",
      sub: "蒼月草藍・精靈法杖金",
      avatar: "./assets/avatar_frieren.jpg",
      brandAvatar: "./assets/avatar_frieren.jpg",
      c1: "#4a78d6",
      c2: "#c6973f",
      darkBg: "#0f121e",
      greet: (next, name, airing) =>
        next
          ? `再等 ${next.d} 天《${name}》就開播了。對精靈來說只是彈指一瞬呢 ✦`
          : `目前 ${airing} 部每週更新中，慢慢享受追番的旅程吧 ✦`,
    },
    {
      key: "miku",
      name: "初音未來",
      sub: "經典青綠・雙馬尾粉",
      avatar: "./assets/mascot_happy.jpg",
      brandAvatar: "./assets/mascot.jpg",
      c1: "#39c5bb",
      c2: "#e4489a",
      darkBg: "#0c1315",
      greet: (next, name, airing) =>
        next
          ? `${next.d} 天後《${name}》開播！目前 ${airing} 部每週更新中 ♪`
          : `目前 ${airing} 部每週更新中，今天也一起追番吧 ♪`,
    },
    {
      key: "stickman",
      name: "火柴人",
      sub: "手繪筆記本・五色動作風",
      avatar: "./assets/avatar_stickman.svg",
      brandAvatar: "./assets/avatar_stickman.svg",
      c1: "#f97316",
      c2: "#2563eb",
      darkBg: "#131418",
      greet: (next, name, airing) =>
        next
          ? `衝啊！還有 ${next.d} 天《${name}》就開播，${airing} 部每週熱播中 ✎`
          : `動畫開打！目前 ${airing} 部每週熱播中 ✎`,
    },
    {
      key: "minecraft",
      name: "麥塊",
      sub: "草方塊綠・鑽石像素風",
      avatar: "./assets/avatar_minecraft.svg",
      brandAvatar: "./assets/avatar_minecraft.svg",
      c1: "#4ea832",
      c2: "#22d3ee",
      darkBg: "#111513",
      greet: (next, name, airing) =>
        next
          ? `挖到新番礦脈！${next.d} 天後《${name}》開播，${airing} 部更新中 ⛏`
          : `裝備齊全！目前 ${airing} 部每週更新中 ⛏`,
    },
    {
      key: "madoka",
      name: "魔法少女小圓",
      sub: "圓神櫻花粉・靈魂寶石紫",
      avatar: "./assets/avatar_madoka.jpg",
      brandAvatar: "./assets/avatar_madoka.jpg",
      c1: "#ec4899",
      c2: "#7c3aed",
      darkBg: "#120c1a",
      greet: (next, name, airing) =>
        next
          ? `和我一起期待吧！${next.d} 天後《${name}》開播，${airing} 部熱播中 ✧`
          : `願這份追番清單帶來希望！目前 ${airing} 部熱播中 ✧`,
    },
  ];
  const STYLE_MAP = Object.fromEntries(STYLE_THEMES.map((s) => [s.key, s]));
  const LIVE_CACHE_TTL_MS = 30 * 60 * 1000;

  const WEEKDAY_NAMES = ["", "週一", "週二", "週三", "週四", "週五", "週六", "週日"];

  const PLATFORM_MAP = {};
  (DATA.platforms || []).forEach((p) => {
    PLATFORM_MAP[p.key] = p;
  });

  const SOURCE_META = {
    all:   { name: "全網綜合熱度",     short: "綜合",   color: "#39c5bb", desc: "綜合巴哈、B站、PTT、Dcard 與日本趨勢加權排序" },
    baha:  { name: "巴哈姆特動畫瘋",   short: "巴哈",   color: "#0891b2", desc: "以台灣巴哈姆特動畫瘋人氣、彈幕熱度與觀看量為核心" },
    bili:  { name: "Bilibili 嗶哩嗶哩","short": "B站",  color: "#db2777", desc: "以 B 站追番數、討論熱度與熱門二創話題為主" },
    ptt:   { name: "PTT C_Chat",       short: "PTT",    color: "#6366f1", desc: "以批踢踢希洽版即時推爆文、迷因與深度討論為主" },
    dcard: { name: "Dcard 動漫版",     short: "低卡",   color: "#0284c7", desc: "以大學生／年輕族群在 Dcard 動漫與情感版洗版熱度為主" },
    jp:    { name: "日本流行趨勢榜",   short: "日本榜", color: "#059669", desc: "以日本 dアニメ、X 趨勢與 AniList 即時熱度為主" },
  };

  const state = {
    tab: "overview",
    streamFilter: "all", // Global streaming platform filter ("all" | "baha" | "netflix" | "prime" | "max" | "disney" | ...)
    search: "",
    heroIdx: 0,
    heroTimer: null,
    onairStatus: "all",
    onairDay: 0,
    onairSort: "heat",
    upcomingSeason: "all",
    upcomingSort: "date",
    movieStatus: "all",
    movieSort: "tw_first",
    westernFilter: "all",
    westernSort: "yixuan_first",
    rankingSource: "all",
    rankingScope: "all",
    includeJp: (() => { try { return localStorage.getItem(STORAGE_INCLUDE_JP) === "1"; } catch { return false; } })(),
    watchlist: loadWatchlist(),
    items: DATA.items.map((x) => ({
      ...x,
      ranks: { ...x.ranks },
      platforms: Array.isArray(x.platforms) ? x.platforms.map((p) => ({ ...p })) : [],
      catchupPlatforms: Array.isArray(x.catchupPlatforms) ? x.catchupPlatforms.map((p) => ({ ...p })) : [],
    })),
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function loadWatchlist() {
    try {
      const raw = localStorage.getItem(STORAGE_WATCHLIST);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveWatchlist() {
    try {
      localStorage.setItem(STORAGE_WATCHLIST, JSON.stringify([...state.watchlist]));
    } catch {}
    updateWatchlistCount();
  }

  function updateWatchlistCount() {
    $("#watchlistCount").textContent = String(state.watchlist.size);
  }

  // Date & Countdown Helpers
  function getTodayLocal() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function parseIsoDate(iso) {
    if (!iso) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function daysUntil(iso) {
    const target = parseIsoDate(iso);
    if (!target) return null;
    return Math.round((target.getTime() - getTodayLocal().getTime()) / 86400000);
  }

  // Curated (Taiwan streaming) weekday first; derive from AniList airing time only if missing
  function getWeekday(item) {
    if (item.weekday) return item.weekday;
    if (item.nextAiringAt) {
      const d = new Date(item.nextAiringAt * 1000).getDay();
      return d === 0 ? 7 : d;
    }
    return 0;
  }

  function formatCountdownBadge(item) {
    if (item.category === "movie" && item.subStatus === "tw_now") return { text: "台灣熱映中", cls: "is-live" };
    if (item.category === "movie" && item.subStatus === "stream_now") return { text: "串流上線中", cls: "is-live" };
    if (item.category === "movie" && item.subStatus === "tw_soon") {
      const dm = daysUntil(item.releaseDate);
      if (dm !== null && dm <= 0) return { text: "台灣熱映中", cls: "is-live" };
    }

    if (item.category === "onair") {
      if (item.subStatus !== "airing") return { text: "本季完結可補", cls: "is-soon" };
      const nextMs = item.nextAiringAt ? item.nextAiringAt * 1000 : 0;
      // Guard: a stale snapshot timestamp (already passed) must not show “1 小時後”
      if (nextMs > Date.now()) {
        const hrs = Math.max(1, Math.round((nextMs - Date.now()) / 3600000));
        if (hrs < 24) return { text: `${hrs} 小時後更新`, cls: "is-live" };
        return { text: `${Math.round(hrs / 24)} 天後第 ${item.nextEpisode || ""} 話`, cls: "is-live" };
      }
      return { text: `${WEEKDAY_NAMES[getWeekday(item)] || "每週"}更新`, cls: "is-live" };
    }

    const cls = item.category === "movie" ? "is-movie" : "is-soon";
    const d = daysUntil(item.releaseDate);
    if (d === null) return { text: item.releaseLabel || "日期待公布", cls };
    if (d <= 0) {
      if (item.category === "western") return { text: "可觀看", cls: "is-live" };
      if (item.category === "movie") return { text: "日本已上映", cls: "is-movie" };
      return { text: "已開播", cls: "is-live" };
    }
    const ym = item.releaseDate.slice(0, 7).replace("-", "/");
    if (item.dateApprox) return { text: `預計 ${ym}`, cls };
    if (d <= 60) return { text: `${d} 天後`, cls };
    return { text: ym, cls };
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  // Japan-only entries (e.g. Prime Video JP, Japan cinemas) are hidden unless the user opts in
  function platformVisible(p) {
    return state.includeJp || p.region !== "jp";
  }

  function hasPlatform(item, key) {
    if (key === "all") return true;
    return (item.platforms || []).some((p) => p.key === key && platformVisible(p));
  }

  function getStyleMeta(key) {
    return STYLE_MAP[key] || STYLE_MAP[DEFAULT_STYLE];
  }

  function applyTheme(theme, persist) {
    document.documentElement.setAttribute("data-theme", theme);
    const label = $("#themeLabel");
    if (label) label.textContent = theme === "dark" ? "淺色" : "深色";
    const style = getStyleMeta(document.documentElement.getAttribute("data-style") || DEFAULT_STYLE);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? style.darkBg : style.c1);
    if (persist) {
      try { localStorage.setItem(STORAGE_THEME, theme); } catch {}
    }
  }

  function renderStyleGrid() {
    const activeKey = document.documentElement.getAttribute("data-style") || DEFAULT_STYLE;
    const grid = $("#styleGrid");
    if (!grid) return;
    grid.innerHTML = STYLE_THEMES.map((s) => `
      <button type="button" class="style-opt ${s.key === activeKey ? "is-active" : ""}" data-style-pick="${s.key}" style="--opt-c1:${s.c1}" role="menuitemradio" aria-checked="${s.key === activeKey}">
        <img class="style-opt-avatar" src="${s.avatar}" alt="${escapeHtml(s.name)}" />
        <div class="style-opt-meta">
          <div class="style-opt-name">${escapeHtml(s.name)}</div>
          <div class="style-opt-sub">${escapeHtml(s.sub)}</div>
          <div class="style-swatches">
            <span style="background:${s.c1}"></span>
            <span style="background:${s.c2}"></span>
          </div>
        </div>
      </button>
    `).join("");
  }

  function applyStyle(styleKey, persist) {
    const style = getStyleMeta(styleKey);
    document.documentElement.setAttribute("data-style", style.key);
    const lbl = $("#styleLabel");
    if (lbl) lbl.textContent = style.name;
    const brandImg = $("#brandAvatarImg");
    if (brandImg) brandImg.src = style.brandAvatar;
    const mascotImg = $("#mascotAvatarImg");
    if (mascotImg) {
      mascotImg.src = style.avatar;
      mascotImg.alt = `${style.name}小幫手`;
    }
    const mode = document.documentElement.getAttribute("data-theme") || "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "dark" ? style.darkBg : style.c1);
    if (persist) {
      try { localStorage.setItem(STORAGE_STYLE, style.key); } catch {}
    }
    renderStyleGrid();
    renderMascotBubble();
  }

  function toggleStyleMenu(forceOpen) {
    const menu = $("#styleMenu");
    const btn = $("#styleBtn");
    if (!menu || !btn) return;
    const open = typeof forceOpen === "boolean" ? forceOpen : menu.hidden;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  }

  function renderMascotBubble() {
    const next = state.items
      .filter((x) => x.category === "upcoming" && !x.dateApprox)
      .map((x) => ({ x, d: daysUntil(x.releaseDate) }))
      .filter((o) => o.d !== null && o.d > 0)
      .sort((a, b) => a.d - b.d)[0];
    const airing = state.items.filter((x) => x.category === "onair" && x.subStatus === "airing").length;
    const name = next ? next.x.titleZh.replace(/（.*?）/g, "") : "";
    const style = getStyleMeta(document.documentElement.getAttribute("data-style") || DEFAULT_STYLE);
    const bubble = $("#mascotBubble");
    if (bubble) bubble.textContent = style.greet(next, name, airing);
  }

  const LINK_ICON_SVG = `<svg class="link-ico" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;

  function cleanSearchZh(titleZh, forCatchup = false) {
    let s = String(titleZh || "")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/（.*?）|\(.*?\)/g, "")
      .replace(/＋.*$/g, "")
      .replace(/[「」【】『』]/g, " ")
      .replace(/\s*第\s*[一二三四五六七八九十0-9]+\s*[季彈部幕章].*$/g, "")
      .replace(/\s*Season\s*\d+.*$/gi, "")
      .replace(/\s*S\d+\b.*$/gi, "")
      .replace(/\s*[・·]?\s*(下半部?|上半部?|後篇|前篇|最終樂章|重製版)\s*$/g, "")
      .replace(/^(劇場版|電影版|最終樂章)\s*/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (forCatchup) {
      s = s
        .replace(/[：:].*$/g, "")
        .replace(/\s+VS\s+.*$/gi, "")
        .replace(/\s+(THE\s+MOVIE|Movie|F\s+Last\s+Date|Last\s+Date).*$/gi, "")
        .replace(/不會夢到摯友$/g, "")
        .replace(/！+/g, "")
        .trim();
    }
    return s || String(titleZh || "").trim();
  }

  function cleanTheaterZh(titleZh) {
    return String(titleZh || "")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/（.*?）|\(.*?\)/g, "")
      .replace(/＋.*$/g, "")
      .replace(/[「」【】『』]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanSearchEn(item, forCatchup = false) {
    let s = String(item.titleRomaji || item.titleZh || "")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/\(.*?\)|（.*?）/g, "")
      .replace(/\s*[-–—]\s*(2nd|3rd|\d+th)\s*(&\s*\d+\w*\s*)?STAGE.*$/gi, "")
      .replace(/\s*[-–—]?\s*(Season\s*\d+|(2nd|3rd|4th)\s*Season|Part\s*\d+|Cour\s*\d+|Kouhen).*$/gi, "")
      .replace(/\s+THE\s+ANIMATION.*$/gi, "")
      .replace(/\s+Movie(\s*\d+)?.*$/gi, "")
      .replace(/\s+THE\s+MOVIE.*$/gi, "")
      .trim();
    if (s.length > 60) {
      s = s.split(/[:：～~]/)[0].trim();
    }
    if (forCatchup) {
      s = s.split(/[:：]/)[0].trim();
    }
    return s || cleanSearchZh(item.titleZh, forCatchup);
  }

  function cleanSearchJp(item) {
    let s = String(item.titleNative || item.titleRomaji || item.titleZh || "")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/\s*\/.*$/g, "")
      .replace(/\(.*?\)|（.*?）/g, "")
      .trim();
    if (s.length > 48) {
      s = s.split(/[。：:～~　]/)[0].trim();
    }
    return s || cleanSearchZh(item.titleZh, false);
  }

  function getPlatformUrl(platformObjOrKey, item, forCatchup = false) {
    const platObj = typeof platformObjOrKey === "object" && platformObjOrKey ? platformObjOrKey : { key: platformObjOrKey };
    if (platObj.url) return platObj.url;

    const platformKey = platObj.key;
    const noteMatch = forCatchup && platObj.note ? /《([^》]+)》/.exec(platObj.note) : null;
    const baseZh = noteMatch ? noteMatch[1].trim() : cleanSearchZh(item.titleZh, forCatchup);
    const theaterZh = noteMatch ? noteMatch[1].trim() : cleanTheaterZh(item.titleZh);
    const qZh = encodeURIComponent(baseZh);
    const qTheater = encodeURIComponent(theaterZh);
    const qEn = encodeURIComponent(cleanSearchEn(item, forCatchup));

    switch (platformKey) {
      case "baha":
        return item.bahaSn
          ? `https://ani.gamer.com.tw/animeRef.php?sn=${item.bahaSn}`
          : `https://ani.gamer.com.tw/search.php?keyword=${qZh}`;
      case "netflix":
        return `https://www.netflix.com/search?q=${qZh}`;
      case "prime":
        return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${qEn}`;
      case "max":
        return `https://www.hbomax.com/tw/zh`;
      case "disney":
        return `https://www.disneyplus.com/zh-tw`;
      case "crunchyroll":
        return `https://www.crunchyroll.com/search?q=${qEn}`;
      case "iqiyi":
        return `https://www.iq.com/search?query=${qZh}`;
      case "bilibili":
        return `https://search.bilibili.com/all?keyword=${qZh}`;
      case "youtube":
        return `https://www.youtube.com/results?search_query=${qEn}+official`;
      case "theater":
        return `https://www.google.com/search?q=${qTheater}+%E5%8F%B0%E7%81%A3%E4%B8%8A%E6%98%A0+%E6%99%82%E5%88%BB%E8%A1%A8`;
      default:
        return item.siteUrl;
    }
  }

  function buildCommunityLinks(item) {
    const qZh = encodeURIComponent(cleanSearchZh(item.titleZh, false));
    const qJp = encodeURIComponent(cleanSearchJp(item));
    const siteLabel = /wikipedia\.org/.test(item.siteUrl || "")
      ? "維基百科資料頁連結"
      : /tvmaze\.com/.test(item.siteUrl || "")
        ? "TVMaze 作品資料頁連結"
        : "AniList 作品資料頁連結";
    return [
      { label: "PTT C_Chat 討論連結", url: `https://www.google.com/search?q=site:ptt.cc/bbs/C_Chat+${qZh}` },
      { label: "Dcard 動漫版連結", url: `https://www.dcard.tw/search?query=${qZh}&forum=anime` },
      { label: item.category === "western" ? "YouTube 官方預告連結" : "YouTube 官方 PV 連結", url: `https://www.youtube.com/results?search_query=${qJp}+${item.category === "western" ? "trailer" : "PV"}` },
      { label: "Bilibili 評論區連結", url: `https://search.bilibili.com/all?keyword=${qZh}` },
      { label: siteLabel, url: item.siteUrl },
    ];
  }

  function toggleWatchlist(id, e) {
    if (e) e.stopPropagation();
    const item = state.items.find((x) => x.id === id);
    if (!item) return;
    if (state.watchlist.has(id)) {
      state.watchlist.delete(id);
      showToast(`已移出追番清單：${item.titleZh}`);
    } else {
      state.watchlist.add(id);
      showToast(`★ 已加入追番清單：${item.titleZh}`);
    }
    saveWatchlist();
    renderCurrentView();
    if (!$("#detailModal").hidden) renderDetailModal(item);
    if (!$("#watchlistModal").hidden) renderWatchlistDrawer();
  }

  // ========================= STREAMING FILTER BAR =========================
  function renderStreamBar() {
    const baseItems =
      state.tab === "onair" || state.tab === "upcoming" || state.tab === "movie" || state.tab === "western"
        ? state.items.filter((x) => x.category === state.tab)
        : state.items;

    const totalAll = baseItems.length;
    const pills = [
      `
        <button type="button" class="stream-pill ${state.streamFilter === "all" ? "is-active" : ""}" data-stream="all" style="--p-color:#39c5bb">
          <span class="stream-dot"></span>
          全部平台
          <span class="stream-cnt">${totalAll}</span>
        </button>
      `,
    ];

    (DATA.platforms || []).forEach((p) => {
      const cnt = baseItems.filter((x) => hasPlatform(x, p.key)).length;
      if (cnt === 0 && state.streamFilter !== p.key) return;
      const active = state.streamFilter === p.key ? "is-active" : "";
      pills.push(`
        <button type="button" class="stream-pill ${active}" data-stream="${p.key}" style="--p-color:${p.color}">
          <span class="stream-dot"></span>
          ${escapeHtml(p.name)}
          <span class="stream-cnt">${cnt}</span>
        </button>
      `);
    });

    $("#streamFilterPills").innerHTML = pills.join("");
    $("#resetStreamBtn").hidden = state.streamFilter === "all";
  }

  // ========================= CARD GENERATOR =========================
  function createCardHtml(item) {
    const saved = state.watchlist.has(item.id);
    const cd = formatCountdownBadge(item);

    let topBadgeHtml = "";
    if (item.category === "onair") {
      topBadgeHtml = item.subStatus === "airing"
        ? `<span class="pill-badge pill-airing">● ${WEEKDAY_NAMES[item.weekday] || "每週"}熱播</span>`
        : `<span class="pill-badge pill-done">本季完結可補</span>`;
    } else if (item.category === "upcoming") {
      const d = daysUntil(item.releaseDate);
      const label = d !== null && d > 0 && d <= 60 ? `倒數 ${d} 天` : (item.releaseLabel || cd.text);
      topBadgeHtml = `<span class="pill-badge pill-upcoming">${escapeHtml(label)}</span>`;
    } else if (item.category === "movie") {
      topBadgeHtml = item.subStatus === "tw_now"
        ? `<span class="pill-badge pill-movie-tw">台灣熱映中</span>`
        : item.subStatus === "stream_now"
          ? `<span class="pill-badge pill-stream">已上串流</span>`
        : item.subStatus === "tw_soon"
          ? `<span class="pill-badge pill-movie-tw">${escapeHtml(cd.text)}台灣上映</span>`
          : `<span class="pill-badge pill-movie-jp">日本 ${escapeHtml(item.jpRelease.replace("日本 ", "").replace(" 上映", ""))}</span>`;
    } else if (item.category === "western") {
      const favLabel = item.id === 900011 ? "★ 易軒＆喬喬最愛" : "★ 易軒最愛";
      topBadgeHtml = item.yixuanPick
        ? `<span class="pill-badge pill-yixuan">${favLabel}</span>`
        : `<span class="pill-badge pill-western">${item.subStatus === "pixar_family" ? "皮克斯・院線" : "歐美獨立／影集"}</span>`;
    }

    const coverLeft = item.category === "onair"
      ? (item.bahaViews && !/獨佔|獨家|同步/.test(item.bahaViews) ? `巴哈 ${item.bahaViews}` : item.epText)
      : item.category === "upcoming"
        ? (item.releaseLabel || item.releaseDate)
        : item.category === "western"
          ? (item.epText || item.releaseLabel)
          : (item.twRelease || item.jpRelease);

    const scoreHtml = item.score
      ? `<span class="cover-score">★ ${(item.score / 10).toFixed(1)}</span>`
      : (item.popularity ? `<span class="cover-score">${Math.round(item.popularity / 1000)}k 關注</span>` : "");

    // Streaming platform chips (prioritize currently active filter platform first; fallback if JP-only)
    const visiblePlats = (item.platforms || []).filter(platformVisible);
    const plats = (visiblePlats.length ? visiblePlats : (item.platforms || []).slice(0, 1)).slice().sort((a, b) => {
      if (state.streamFilter === "all") return 0;
      return (a.key === state.streamFilter ? -1 : 0) - (b.key === state.streamFilter ? -1 : 0);
    });
    const shownPlats = plats.slice(0, 3);
    const moreCount = plats.length - shownPlats.length;
    const streamChipsHtml = shownPlats
      .map((p) => {
        const meta = PLATFORM_MAP[p.key] || { short: p.key, color: "#39c5bb" };
        const isExcl = /獨佔|獨家/.test(p.note || "") || p.key === state.streamFilter;
        const cls = [isExcl ? "is-excl" : "", p.region === "jp" ? "is-jp" : "", p.tentative ? "is-tentative" : ""].join(" ");
        const suffix = /獨佔|獨家/.test(p.note || "") ? " 獨佔" : p.tentative ? " <small>預計</small>" : p.region === "jp" ? " <small>日本</small>" : "";
        return `<span class="stream-chip ${cls}" style="--p-color:${meta.color}" title="${escapeHtml((p.note || meta.name) + "｜" + (REGION_LABEL[p.region] || ""))}"><span class="stream-chip-dot"></span>${escapeHtml(meta.short)}${suffix}</span>`;
      })
      .join("") + (moreCount > 0 ? `<span class="stream-chip">+${moreCount}</span>` : "");

    const dateRows = item.category === "movie"
      ? `<div class="card-date-rows">
           <div class="date-row-tw">台灣：${escapeHtml(item.twRelease)}</div>
           <div class="date-row-jp">日本：${escapeHtml(item.jpRelease)}</div>
         </div>`
      : `<p class="card-buzz">${escapeHtml(item.buzz)}</p>`;

    const platEntries = [
      ["baha", item.ranks.baha],
      ["bili", item.ranks.bili],
      ["ptt", item.ranks.ptt],
      ["dcard", item.ranks.dcard],
      ["jp", item.ranks.jp],
    ]
      .filter(([, r]) => typeof r === "number")
      .sort((a, b) => a[1] - b[1])
      .slice(0, 3);

    const rankChipsHtml = platEntries
      .map(([k, r]) => {
        const m = SOURCE_META[k];
        return `<span class="mini-rank-chip" style="--chip-color:${m.color}">${m.short} #${r}</span>`;
      })
      .join("");

    return `
      <article class="anime-card" data-id="${item.id}" tabindex="0" role="button" aria-label="查看 ${escapeHtml(item.titleZh)} 詳情">
        <div class="card-cover">
          <img src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${POSTER_FALLBACK_SVG}'" />
          <div class="card-top-badges">${topBadgeHtml}</div>
          <button type="button" class="card-star-btn ${saved ? "is-saved" : ""}" data-star="${item.id}" aria-label="加入或移除追番清單" title="${saved ? "已在追番清單" : "加入追番清單"}">
            ${saved ? "★" : "☆"}
          </button>
          <div class="card-cover-footer">
            <span class="cover-ep">${escapeHtml(coverLeft)}</span>
            ${scoreHtml}
          </div>
        </div>
        <div class="card-body">
          <h3 class="card-title">${escapeHtml(item.titleZh)}</h3>
          <div class="card-meta">
            <span class="card-meta-left">${escapeHtml(item.studio)}${item.agent ? " · " + escapeHtml(item.agent) : ""}</span>
          </div>
          <div class="card-streams">${streamChipsHtml}</div>
          ${dateRows}
          <div class="card-platform-dots">${rankChipsHtml}</div>
        </div>
      </article>
    `;
  }

  // ========================= HERO & OVERVIEW =========================
  function getHeroItems() {
    const featured = state.items.filter((x) => x.hero);
    return featured.length ? featured : state.items.slice(0, 5);
  }

  function renderHero() {
    const heroes = getHeroItems();
    const item = heroes[state.heroIdx % heroes.length];
    const saved = state.watchlist.has(item.id);
    const cd = formatCountdownBadge(item);

    $("#heroBg").style.backgroundImage = `url("${item.banner || item.poster}")`;

    const metaParts = [
      item.studio,
      item.agent,
      item.category === "movie" ? item.twRelease : (item.releaseLabel || item.epText),
      item.score ? `★ ${(item.score / 10).toFixed(1)}` : null,
    ].filter(Boolean);

    const streamTags = (item.platforms || [])
      .filter(platformVisible)
      .slice(0, 4)
      .map((p) => {
        const pm = PLATFORM_MAP[p.key];
        return `<span class="hero-stream-tag">${escapeHtml(pm ? pm.name : p.key)}${p.note ? " · " + escapeHtml(p.note) : ""}</span>`;
      })
      .join("");

    $("#heroInner").innerHTML = `
      <div class="hero-poster">
        <img src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" referrerpolicy="no-referrer" />
      </div>
      <div class="hero-copy">
        <div class="hero-kicker">${escapeHtml(item.heroBadge || cd.text)}</div>
        <h1 class="hero-title">${escapeHtml(item.titleZh)}</h1>
        <div class="hero-sub">
          ${metaParts.map((p) => `<span>${escapeHtml(p)}</span>`).join('<span class="divider">·</span>')}
        </div>
        <div class="hero-streams">${streamTags}</div>
        <p class="hero-buzz">${escapeHtml(item.buzz)}</p>
        <div class="hero-cta-row">
          <button type="button" class="btn-primary" data-open-id="${item.id}">查看可看平台與詳情</button>
          <button type="button" class="btn-secondary ${saved ? "is-saved" : ""}" data-star="${item.id}">
            ${saved ? "★ 已在追番清單" : "☆ 加入追番"}
          </button>
        </div>
      </div>
    `;

    $("#heroDots").innerHTML = heroes
      .map(
        (h, i) => `<button type="button" class="hero-dot ${i === state.heroIdx ? "is-active" : ""}" data-hero-idx="${i}" aria-label="切換至 ${escapeHtml(h.titleZh)}"></button>`
      )
      .join("");
  }

  function startHeroAutoplay() {
    stopHeroAutoplay();
    state.heroTimer = setInterval(() => {
      const heroes = getHeroItems();
      state.heroIdx = (state.heroIdx + 1) % heroes.length;
      if (state.tab === "overview" && !state.search && state.streamFilter === "all") renderHero();
    }, 6500);
  }

  function stopHeroAutoplay() {
    if (state.heroTimer) {
      clearInterval(state.heroTimer);
      state.heroTimer = null;
    }
  }

  function renderCountdownRail() {
    const candidates = state.items
      .filter((x) => {
        if (x.category === "movie" && (x.subStatus === "tw_soon" || x.subStatus === "tw_now")) return true;
        if (x.category === "upcoming" && x.subStatus === "winter2027") return true;
        return false;
      })
      .sort((a, b) => {
        const da = a.subStatus === "tw_now" ? -1 : (daysUntil(a.releaseDate) ?? 999);
        const db = b.subStatus === "tw_now" ? -1 : (daysUntil(b.releaseDate) ?? 999);
        if (da !== db) return da - db;
        return b.heat - a.heat;
      })
      .slice(0, 6);

    $("#countdownRailList").innerHTML = candidates
      .map((item, idx) => {
        const cd = formatCountdownBadge(item);
        const primaryPlat = item.platforms?.[0] ? PLATFORM_MAP[item.platforms[0].key]?.short : "";
        const catLabel = item.category === "movie" ? "劇場版" : "2027 冬番";
        const subText = item.category === "movie" ? item.twRelease : `${item.releaseLabel}${primaryPlat ? " · " + primaryPlat : ""}`;
        return `
          <li class="rail-item" data-id="${item.id}" tabindex="0" role="button">
            <span class="rail-num">${String(idx + 1).padStart(2, "0")}</span>
            <img class="rail-thumb" src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" loading="lazy" referrerpolicy="no-referrer" />
            <div class="rail-meta">
              <div class="rail-name">${escapeHtml(item.titleZh)}</div>
              <div class="rail-sub">${catLabel} · ${escapeHtml(subText)}</div>
            </div>
            <span class="countdown-pill ${cd.cls}">${escapeHtml(cd.text)}</span>
          </li>
        `;
      })
      .join("");
  }

  function renderQuickSourcePills() {
    $("#quickSourcePills").innerHTML = DATA.sources
      .map(
        (s) => `
          <button type="button" class="source-pill" data-jump-source="${s.key}" style="--src-color:${s.color}">
            <span class="source-dot"></span>
            ${escapeHtml(s.name)}
          </button>
        `
      )
      .join("");
  }

  function renderOverview() {
    const showcase = $("#overviewPlatformShowcase");
    const defaultWrap = $("#overviewDefaultContent");

    if (state.streamFilter !== "all") {
      const pm = PLATFORM_MAP[state.streamFilter] || { name: state.streamFilter };
      const matched = state.items
        .filter((x) => hasPlatform(x, state.streamFilter))
        .sort((a, b) => b.heat - a.heat);

      showcase.hidden = false;
      defaultWrap.hidden = true;
      $("#platformShowcaseTitle").innerHTML = `${escapeHtml(pm.name)} 可看清單 <span class="muted-count">(${matched.length} 部)</span>`;
      $("#platformShowcaseSub").textContent = `橫跨 On 檔、2027 新番與劇場版；點擊卡片可一鍵前往 ${pm.name} 搜尋或觀看`;
      $("#platformShowcaseGrid").innerHTML = matched.length
        ? matched.map((x) => createCardHtml(x)).join("")
        : `<div class="empty-state" style="grid-column:1/-1">此平台目前尚無收錄作品。</div>`;
      return;
    }

    showcase.hidden = true;
    defaultWrap.hidden = false;
    renderHero();
    renderCountdownRail();

    const topUpcoming = state.items
      .filter((x) => x.category === "upcoming" && x.subStatus === "winter2027")
      .sort((a, b) => (daysUntil(a.releaseDate) ?? 999) - (daysUntil(b.releaseDate) ?? 999))
      .slice(0, 5);
    $("#overviewUpcomingGrid").innerHTML = topUpcoming.map((x) => createCardHtml(x)).join("");

    const topMovies = state.items
      .filter((x) => x.category === "movie")
      .sort((a, b) => {
        const prio = { tw_soon: 0, tw_now: 1, stream_now: 2, jp_upcoming: 3 };
        const diff = (prio[a.subStatus] ?? 9) - (prio[b.subStatus] ?? 9);
        return diff !== 0 ? diff : b.heat - a.heat;
      })
      .slice(0, 5);
    $("#overviewMovieGrid").innerHTML = topMovies.map((x) => createCardHtml(x)).join("");

    const topOnair = state.items
      .filter((x) => x.category === "onair")
      .sort((a, b) => b.heat - a.heat)
      .slice(0, 5);
    $("#overviewOnairGrid").innerHTML = topOnair.map((x) => createCardHtml(x)).join("");

    const topWestern = state.items
      .filter((x) => x.category === "western")
      .sort((a, b) => (b.yixuanPick ? 1 : 0) - (a.yixuanPick ? 1 : 0) || b.heat - a.heat)
      .slice(0, 5);
    $("#overviewWesternGrid").innerHTML = topWestern.map((x) => createCardHtml(x)).join("");
  }

  // ========================= ON-AIR VIEW =========================
  function renderOnair() {
    let list = state.items.filter((x) => x.category === "onair" && hasPlatform(x, state.streamFilter));
    if (state.onairStatus !== "all") {
      list = list.filter((x) => x.subStatus === state.onairStatus);
    }
    if (state.onairDay > 0) {
      list = list.filter((x) => getWeekday(x) === state.onairDay);
    }

    list.sort((a, b) => {
      if (state.onairSort === "baha") return (a.ranks.baha ?? 99) - (b.ranks.baha ?? 99);
      if (state.onairSort === "score") return (b.score || 0) - (a.score || 0);
      return b.heat - a.heat;
    });

    $("#onairGrid").innerHTML = list.length
      ? list.map((x) => createCardHtml(x)).join("")
      : `<div class="empty-state" style="grid-column:1/-1">目前篩選條件下沒有 On 檔作品，試試切換回「全部平台」或「全週」。</div>`;
  }

  // ========================= UPCOMING VIEW =========================
  function renderUpcoming() {
    let list = state.items.filter((x) => x.category === "upcoming" && hasPlatform(x, state.streamFilter));
    if (state.upcomingSeason !== "all") {
      list = list.filter((x) => x.subStatus === state.upcomingSeason);
    }

    list.sort((a, b) => {
      if (state.upcomingSort === "heat") return b.heat - a.heat;
      if (state.upcomingSort === "pop") return (b.popularity || 0) - (a.popularity || 0);
      const da = daysUntil(a.releaseDate) ?? 9999;
      const db = daysUntil(b.releaseDate) ?? 9999;
      return da !== db ? da - db : b.heat - a.heat;
    });

    $("#upcomingGrid").innerHTML = list.length
      ? list.map((x) => createCardHtml(x)).join("")
      : `<div class="empty-state" style="grid-column:1/-1">此串流平台目前沒有符合的即將開播新番，請點上方「顯示全部平台」查看全部。</div>`;
  }

  // ========================= MOVIE VIEW =========================
  function renderMovies() {
    let list = state.items.filter((x) => x.category === "movie" && hasPlatform(x, state.streamFilter));
    if (state.movieStatus === "tw_focus") {
      list = list.filter((x) => x.subStatus === "tw_now" || x.subStatus === "tw_soon");
    } else if (state.movieStatus === "stream_now") {
      list = list.filter((x) => x.subStatus === "stream_now");
    } else if (state.movieStatus === "jp_upcoming") {
      list = list.filter((x) => x.subStatus === "jp_upcoming");
    }

    list.sort((a, b) => {
      if (state.movieSort === "heat") return b.heat - a.heat;
      if (state.movieSort === "date") {
        const rankDate = (it) => {
          if (it.subStatus === "tw_now") return -1000;
          if (it.subStatus === "stream_now") return 99999;
          const d = daysUntil(it.releaseDate);
          if (d === null) return 9999;
          return d >= 0 ? d : 5000 + Math.abs(d);
        };
        return rankDate(a) - rankDate(b);
      }
      const prio = { tw_soon: 0, tw_now: 1, stream_now: 2, jp_upcoming: 3 };
      const pDiff = (prio[a.subStatus] ?? 9) - (prio[b.subStatus] ?? 9);
      if (pDiff !== 0) return pDiff;
      return (daysUntil(a.releaseDate) ?? 9999) - (daysUntil(b.releaseDate) ?? 9999);
    });

    $("#movieGrid").innerHTML = list.length
      ? list.map((x) => createCardHtml(x)).join("")
      : `<div class="empty-state" style="grid-column:1/-1">此串流平台目前沒有符合的劇場版電影，請切換「全部平台」瀏覽完整片單。</div>`;
  }

  // ========================= WESTERN & YIXUAN VIEW =========================
  function renderWestern() {
    let list = state.items.filter((x) => x.category === "western" && hasPlatform(x, state.streamFilter));
    if (state.westernFilter === "yixuan") {
      list = list.filter((x) => x.yixuanPick);
    } else if (state.westernFilter !== "all") {
      list = list.filter((x) => x.subStatus === state.westernFilter);
    }

    list.sort((a, b) => {
      if (state.westernSort === "score") return (b.score || 0) - (a.score || 0);
      if (state.westernSort === "heat") return b.heat - a.heat;
      const yp = (b.yixuanPick ? 1 : 0) - (a.yixuanPick ? 1 : 0);
      return yp !== 0 ? yp : b.heat - a.heat;
    });

    $("#westernGrid").innerHTML = list.length
      ? list.map((x) => createCardHtml(x)).join("")
      : `<div class="empty-state" style="grid-column:1/-1">此串流平台目前沒有符合的歐美動畫，請切換「全部平台」查看全部。</div>`;
  }

  // ========================= RANKINGS VIEW =========================
  function renderPlatformTabs() {
    $("#platformTabs").innerHTML = DATA.sources
      .map((s) => {
        const active = state.rankingSource === s.key ? "is-active" : "";
        return `
          <button type="button" class="platform-tab ${active}" data-plat="${s.key}" style="--plat-color:${s.color}" role="tab" aria-selected="${active ? "true" : "false"}">
            <span class="platform-tab-top">
              <span class="source-dot" style="background:${s.color}"></span>
              ${escapeHtml(s.short)}
            </span>
            <small>${escapeHtml(s.name)}</small>
          </button>
        `;
      })
      .join("");
  }

  function renderRankings() {
    renderPlatformTabs();
    const src = state.rankingSource;
    const meta = SOURCE_META[src] || SOURCE_META.all;
    $("#rankingSourceNote").textContent = src === "all" ? meta.desc : `${meta.desc}（名次為各分類內排名）`;

    let list = state.items.filter((x) => hasPlatform(x, state.streamFilter));
    if (state.rankingScope !== "all") {
      list = list.filter((x) => x.category === state.rankingScope);
    }

    const catNames = { onair: "On 檔", upcoming: "即將開播", movie: "劇場版", western: "歐美精選" };

    const renderRow = (item, num) => {
            const rankCls = num <= 3 ? `rank-${num}` : "";
            const saved = state.watchlist.has(item.id);
            const streamChips = (item.platforms || []).filter(platformVisible)
              .slice(0, 3)
              .map((p) => {
                const pm = PLATFORM_MAP[p.key] || { short: p.key, color: "#39c5bb" };
                return `<span class="stream-chip" style="--p-color:${pm.color}"><span class="stream-chip-dot"></span>${escapeHtml(pm.short)}</span>`;
              })
              .join("");

            const rankChips = ["baha", "bili", "ptt", "dcard", "jp"]
              .filter((k) => typeof item.ranks[k] === "number")
              .map((k) => {
                const sm = SOURCE_META[k];
                return `<span class="mini-rank-chip" style="--chip-color:${sm.color}">${sm.short} #${item.ranks[k]}</span>`;
              })
              .join("");

            const rightPrimary = src === "baha" && item.bahaViews
              ? item.bahaViews
              : (item.score ? `★ ${(item.score / 10).toFixed(1)}` : `熱度 ${Math.round(item.heat)}`);

            const rightSub = item.category === "movie"
              ? item.twRelease
              : (item.category === "upcoming" ? item.releaseLabel : item.epText);

            return `
              <li class="rank-row ${rankCls}" data-id="${item.id}" tabindex="0" role="button">
                <div class="rank-num-box">${String(num).padStart(2, "0")}</div>
                <img class="rank-poster" src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" loading="lazy" referrerpolicy="no-referrer" />
                <div class="rank-info">
                  <div class="rank-title-line">
                    <h3 class="rank-title">${escapeHtml(item.titleZh)}</h3>
                    <span class="pill-badge pill-soft">${catNames[item.category]}</span>
                    ${saved ? `<span class="pill-badge pill-upcoming">★ 已追番</span>` : ""}
                  </div>
                  <p class="rank-buzz">${escapeHtml(item.buzz)}</p>
                  <div class="rank-chips">${streamChips}${rankChips}</div>
                </div>
                <div class="rank-right">
                  <div class="rank-score-big">${escapeHtml(rightPrimary)}</div>
                  <div class="rank-sub-meta">${escapeHtml(rightSub)}</div>
                </div>
              </li>
            `;
    };

    let html = "";
    if (src === "all") {
      list.sort((a, b) => b.heat - a.heat);
      html = list.slice(0, 20).map((it, i) => renderRow(it, i + 1)).join("");
    } else {
      // Platform ranks are per-category, so render one ranked group per category (no fake duplicate #1s)
      const ranked = list.filter((x) => typeof x.ranks[src] === "number");
      const groups = state.rankingScope === "all" ? ["onair", "upcoming", "movie", "western"] : [state.rankingScope];
      groups.forEach((cat) => {
        const g = ranked
          .filter((x) => x.category === cat)
          .sort((a, b) => a.ranks[src] - b.ranks[src])
          .slice(0, state.rankingScope === "all" ? 5 : 20);
        if (!g.length) return;
        if (state.rankingScope === "all") {
          html += `<li class="rank-group-head">${catNames[cat]} · ${escapeHtml(meta.short)} Top ${g.length}</li>`;
        }
        html += g.map((it) => renderRow(it, it.ranks[src])).join("");
      });
    }

    $("#leaderboardList").innerHTML = html || `<div class="empty-state">此平台篩選條件下沒有對應榜單作品，請點上方「顯示全部平台」。</div>`;
  }

  // ========================= SEARCH =========================
  function renderSearch() {
    const q = state.search.trim().toLowerCase();
    const searchSec = $("#searchSection");
    const allViews = $$(".view-section[id^='view-']");

    if (!q) {
      searchSec.hidden = true;
      allViews.forEach((v) => {
        v.hidden = v.id !== `view-${state.tab}`;
      });
      return;
    }

    allViews.forEach((v) => (v.hidden = true));
    searchSec.hidden = false;

    const matches = state.items.filter((x) => {
      if (!hasPlatform(x, state.streamFilter)) return false;
      const platNames = (x.platforms || [])
        .filter(platformVisible)
        .map((p) => `${p.key} ${PLATFORM_MAP[p.key]?.name || ""} ${p.note || ""}`)
        .join(" ");
      const hay = [
        x.titleZh,
        x.titleNative,
        x.titleRomaji,
        x.studio,
        x.agent,
        x.buzz,
        platNames,
        ...(x.tags || []),
        ...(x.genres || []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    $("#searchResultCount").textContent = `(${matches.length})`;
    $("#searchGrid").innerHTML = matches.length
      ? matches.map((x) => createCardHtml(x)).join("")
      : `<div class="empty-state" style="grid-column:1/-1">找不到符合「${escapeHtml(state.search)}」的作品，試試簡短關鍵字（例如：Netflix、Prime、HBO、藥師、排球）。</div>`;
  }

  // ========================= DETAIL MODAL =========================
  function renderDetailModal(item) {
    const saved = state.watchlist.has(item.id);
    const commLinks = buildCommunityLinks(item);
    const cd = formatCountdownBadge(item);

    const scheduleLabel = item.category === "movie"
      ? `${item.twRelease}`
      : item.category === "western"
        ? (item.releaseLabel || item.epText)
        : (item.category === "upcoming" ? `${item.releaseLabel}（${cd.text}）` : item.epText);

    const subSchedule = item.category === "movie"
      ? item.jpRelease
      : item.category === "western"
        ? (item.twRelease || item.jpRelease)
        : item.category === "onair" && item.subStatus !== "airing"
          ? "本季已完結（可一次補完）"
          : getWeekday(item) ? `每${WEEKDAY_NAMES[getWeekday(item)]}更新` : (item.dateApprox ? "確切日期待公布" : "檔期追蹤中");

    const watchCardsHtml = (item.platforms || [])
      .map((p) => {
        const pm = PLATFORM_MAP[p.key] || { name: p.key, color: "#39c5bb" };
        const url = getPlatformUrl(p, item, false);
        const region = p.region || "tw";
        const ctaText = p.key === "theater"
          ? "查詢上映時刻連結"
          : p.url
            ? "前往官方觀看連結"
            : "開啟平台搜尋連結";
        return `
          <a class="watch-card ${region === "jp" ? "is-jp" : ""} ${p.url ? "is-direct" : ""}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="--p-color:${pm.color}">
            <div class="watch-card-top">
              <span class="watch-plat-name">${escapeHtml(pm.name)}</span>
              <span class="region-tag ${region}">${p.tentative ? "預計・" : ""}${REGION_LABEL[region] || ""}</span>
            </div>
            <small class="watch-note">${escapeHtml(p.note || "前往查看")}</small>
            <span class="watch-link-cta">
              ${LINK_ICON_SVG}
              <span>${ctaText}</span>
              <span class="watch-arrow" aria-hidden="true">↗</span>
            </span>
          </a>
        `;
      })
      .join("");

    const catchupHtml = (item.catchupPlatforms && item.catchupPlatforms.length)
      ? `
        <h3 class="modal-section-label">前作／相關作品可先補番 <span class="link-hint-badge">🔗 點擊開啟補番連結</span></h3>
        <div class="watch-grid">
          ${item.catchupPlatforms.map((p) => {
            const pm = PLATFORM_MAP[p.key] || { name: p.key, color: "#eab308" };
            const url = getPlatformUrl(p, item, true);
            const ctaText = p.key === "theater"
              ? "查詢續集上映連結"
              : p.url
                ? "前往補番連結"
                : "開啟補番搜尋連結";
            return `
              <a class="watch-card ${p.url ? "is-direct" : ""}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="--p-color:${pm.color}">
                <div class="watch-card-top">
                  <span class="watch-plat-name">${escapeHtml(pm.name)}</span>
                  <span class="region-tag">補前作</span>
                </div>
                <small class="watch-note">${escapeHtml(p.note || "補看前作")}</small>
                <span class="watch-link-cta">
                  ${LINK_ICON_SVG}
                  <span>${ctaText}</span>
                  <span class="watch-arrow" aria-hidden="true">↗</span>
                </span>
              </a>
            `;
          }).join("")}
        </div>
      `
      : "";

    const metersHtml = ["baha", "bili", "ptt", "dcard", "jp"]
      .map((k) => {
        const m = SOURCE_META[k];
        const r = item.ranks[k];
        return `
          <div class="meter-card" style="--m-color:${m.color}">
            <small>${m.short}</small>
            <strong>${typeof r === "number" ? `#${r}` : "—"}</strong>
          </div>
        `;
      })
      .join("");

    $("#detailModalBody").innerHTML = `
      <div class="modal-hero" style="background-image:url('${escapeHtml(item.banner || item.poster)}')"></div>
      <div class="modal-content">
        <div class="modal-top">
          <img class="modal-poster" src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" referrerpolicy="no-referrer" />
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px">
              ${(item.tags || []).map((t) => `<span class="pill-badge pill-soft">${escapeHtml(t)}</span>`).join("")}
            </div>
            <h2 class="modal-title" id="modalTitle">${escapeHtml(item.titleZh)}</h2>
            <div class="modal-native">${escapeHtml(item.titleNative || item.titleRomaji)}</div>
            <div class="hero-cta-row">
              <button type="button" class="btn-outline ${saved ? "is-saved" : ""}" data-star="${item.id}">
                ${saved ? "★ 已在我的追番清單" : "☆ 加入我的追番清單"}
              </button>
            </div>
          </div>
        </div>

        <div class="modal-kv-grid">
          <div class="kv-box">
            <small>播映／上映進度</small>
            <strong>${escapeHtml(scheduleLabel)}</strong>
          </div>
          <div class="kv-box">
            <small>${item.category === "movie" ? "日本原檔期" : "更新時段"}</small>
            <strong>${escapeHtml(subSchedule)}</strong>
          </div>
          <div class="kv-box">
            <small>動畫製作 / 代理</small>
            <strong>${escapeHtml(item.studio)}${item.agent ? " · " + escapeHtml(item.agent) : ""}</strong>
          </div>
          <div class="kv-box">
            <small>口碑評分 / 觀看熱度</small>
            <strong>${item.score ? `★ ${(item.score / 10).toFixed(1)} / 10` : "開播前期待"}${item.bahaViews ? " · " + escapeHtml(item.bahaViews) : ""}</strong>
          </div>
        </div>

        <div class="modal-buzz-box">${escapeHtml(item.buzz)}</div>

        <h3 class="modal-section-label">哪裡可以看（串流平台與上映通路） <span class="link-hint-badge">🔗 點擊卡片開啟連結</span></h3>
        <div class="watch-grid">${watchCardsHtml}</div>
        ${catchupHtml}

        <h3 class="modal-section-label">台日中 5 平台熱度名次</h3>
        <div class="platform-meter-grid">${metersHtml}</div>

        <h3 class="modal-section-label">社群討論與預告直達連結</h3>
        <div class="ext-links">
          ${commLinks
            .map(
              (l) => `<a class="ext-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${LINK_ICON_SVG}<span>${escapeHtml(l.label)}</span><span class="ext-arrow" aria-hidden="true">↗</span></a>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function openDetail(id) {
    const item = state.items.find((x) => x.id === Number(id));
    if (!item) return;
    renderDetailModal(item);
    const modal = $("#detailModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeModals() {
    ["#detailModal", "#watchlistModal"].forEach((sel) => {
      const m = $(sel);
      m.hidden = true;
      m.setAttribute("aria-hidden", "true");
    });
    document.body.style.overflow = "";
  }

  // ========================= WATCHLIST DRAWER =========================
  function renderWatchlistDrawer() {
    const savedItems = state.items.filter((x) => state.watchlist.has(x.id));
    const body = $("#watchlistBody");
    if (!savedItems.length) {
      body.innerHTML = `<div class="empty-state">尚未收藏任何動畫或劇場版。<br/>點擊卡片右上角的 <strong>☆</strong> 就能加入你的追番清單！</div>`;
      return;
    }

    body.innerHTML = savedItems
      .map((item) => {
        const cd = formatCountdownBadge(item);
        const plats = (item.platforms || []).filter(platformVisible).slice(0, 2).map((p) => PLATFORM_MAP[p.key]?.short || p.key).join(" / ");
        const info = item.category === "movie" ? item.twRelease : (item.releaseLabel || item.epText);
        return `
          <div class="drawer-item" data-id="${item.id}">
            <img src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" referrerpolicy="no-referrer" />
            <div class="rail-meta">
              <div class="rail-name">${escapeHtml(item.titleZh)}</div>
              <div class="rail-sub">${escapeHtml(info)}${plats ? " · " + escapeHtml(plats) : ""}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="countdown-pill ${cd.cls}">${escapeHtml(cd.text)}</span>
              <button type="button" class="ghost-btn" data-star="${item.id}" title="移除">移除</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function openWatchlist() {
    renderWatchlistDrawer();
    const modal = $("#watchlistModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  // ========================= TAB NAVIGATION =========================
  function switchTab(tabName, updateHash = true) {
    if (!VALID_TABS.has(tabName)) tabName = "overview";
    state.tab = tabName;
    state.search = "";
    $("#searchInput").value = "";
    $("#searchClear").hidden = true;
    $("#searchSection").hidden = true;

    $$(".nav-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tabName);
    });
    $$(".view-section[id^='view-']").forEach((sec) => {
      sec.hidden = sec.id !== `view-${tabName}`;
    });

    if (updateHash && window.location.hash !== `#${tabName}`) {
      try { history.replaceState(null, "", `#${tabName}`); } catch {}
    }

    if (state.streamFilter !== "all" && (tabName === "onair" || tabName === "upcoming" || tabName === "movie" || tabName === "western")) {
      const hasAny = state.items.some((x) => x.category === tabName && hasPlatform(x, state.streamFilter));
      if (!hasAny) {
        state.streamFilter = "all";
        showToast("此分類尚無該平台片單，已切換回全部平台");
      }
    }

    renderStreamBar();
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setStreamFilter(key) {
    state.streamFilter = key;
    renderStreamBar();
    renderCurrentView();
  }

  function renderCurrentView() {
    if (state.search.trim()) {
      renderSearch();
      return;
    }
    if (state.tab === "overview") renderOverview();
    else if (state.tab === "onair") renderOnair();
    else if (state.tab === "upcoming") renderUpcoming();
    else if (state.tab === "movie") renderMovies();
    else if (state.tab === "western") renderWestern();
    else if (state.tab === "rankings") renderRankings();
  }

  // ========================= LIVE ANILIST SYNC (ALL ITEMS IN 1 REQUEST) =========================
  function applyLiveUpdates(mediaList, syncedAtMs) {
    const map = new Map(mediaList.map((m) => [m.id, m]));
    let updated = 0;
    state.items.forEach((item) => {
      const live = map.get(item.id);
      if (!live) return;
      if (typeof live.averageScore === "number") item.score = live.averageScore;
      if (typeof live.popularity === "number") item.popularity = live.popularity;
      if (typeof live.trending === "number") item.trending = live.trending;
      // Keep On-Air & Upcoming status truthful using AniList's live status
      if (item.category === "onair" && live.status) {
        if (live.status === "FINISHED" && item.subStatus === "airing") item.subStatus = "season_done";
        if (live.status === "RELEASING" && live.nextAiringEpisode && item.subStatus === "season_done") item.subStatus = "airing";
      } else if (item.category === "upcoming" && live.status === "RELEASING") {
        item.category = "onair";
        item.subStatus = "airing";
      }
      if (live.nextAiringEpisode) {
        item.nextAiringAt = live.nextAiringEpisode.airingAt;
        item.nextEpisode = live.nextAiringEpisode.episode;
      }
      updated++;
    });

    const t = new Date(syncedAtMs);
    const hh = String(t.getHours()).padStart(2, "0");
    const mm = String(t.getMinutes()).padStart(2, "0");
    $("#syncStatusText").textContent = `即時同步 ${updated} 部評分與集數（${hh}:${mm}）`;
    $("#countOnair").textContent = String(state.items.filter((x) => x.category === "onair").length);
    $("#countUpcoming").textContent = String(state.items.filter((x) => x.category === "upcoming").length);
    renderMascotBubble();
    renderCurrentView();
  }

  async function syncLiveFromAniList(force = false) {
    const btn = $("#syncBtn");
    const label = $("#syncLabel");

    if (!force) {
      try {
        const cached = JSON.parse(localStorage.getItem(STORAGE_LIVE_CACHE) || "null");
        if (cached && Date.now() - cached.at < LIVE_CACHE_TTL_MS && Array.isArray(cached.media)) {
          applyLiveUpdates(cached.media, cached.at);
          return;
        }
      } catch {}
    }

    btn.classList.add("is-syncing");
    btn.disabled = true;
    label.textContent = "同步中…";

    try {
      const ids = state.items.filter((x) => !x.skipAniListSync).map((x) => x.id);
      const query = `
        query ($ids: [Int]) {
          p1: Page(page: 1, perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id averageScore popularity trending status
              nextAiringEpisode { airingAt episode }
            }
          }
          p2: Page(page: 2, perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id averageScore popularity trending status
              nextAiringEpisode { airingAt episode }
            }
          }
        }
      `;
      const resp = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables: { ids } }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const media = [
        ...(json?.data?.p1?.media || []),
        ...(json?.data?.p2?.media || []),
      ];
      if (!media.length) throw new Error("Empty response");

      const now = Date.now();
      try {
        localStorage.setItem(STORAGE_LIVE_CACHE, JSON.stringify({ at: now, media }));
      } catch {}
      applyLiveUpdates(media, now);
      if (force) showToast(`已即時更新 ${media.length} 部動畫最新評分與集數倒數`);
    } catch {
      if (force) showToast("目前使用內建最新快照資料（稍後可再點擊同步）");
    } finally {
      btn.classList.remove("is-syncing");
      btn.disabled = false;
      label.textContent = "即時同步";
    }
  }

  function formatCloudUpdated(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${mm}/${dd} ${hh}:${mi}`;
  }

  // ========================= INIT & EVENTS =========================
  function initCountsAndMeta() {
    $("#countOnair").textContent = String(state.items.filter((x) => x.category === "onair").length);
    $("#countUpcoming").textContent = String(state.items.filter((x) => x.category === "upcoming").length);
    $("#countMovie").textContent = String(state.items.filter((x) => x.category === "movie").length);
    $("#countWestern").textContent = String(state.items.filter((x) => x.category === "western").length);
    $("#seasonBadge").textContent = DATA.seasonLabel;
    const cloudTime = formatCloudUpdated(DATA.generatedAt);
    const autoBadge = $("#autoUpdateBadge");
    if (autoBadge) {
      autoBadge.textContent = cloudTime ? `☁️ 每 8h 自動更新 · ${cloudTime}` : "☁️ 每 8 小時自動更新";
      autoBadge.title = `雲端 GitHub Actions 每 8 小時（00:00 / 08:00 / 16:00 台北時間）自動抓取最新評分、集數與檔期；上次更新：${DATA.generatedAt || "—"}`;
    }
    const baseNote = DATA.dataNote || "";
    $("#dataNote").textContent = cloudTime
      ? `${baseNote}｜雲端每 8 小時自動更新（上次更新：${cloudTime}）`
      : baseNote;
    $("#includeJpToggle").checked = state.includeJp;
    applyStyle(document.documentElement.getAttribute("data-style") || DEFAULT_STYLE, false);
    applyTheme(document.documentElement.getAttribute("data-theme") || "light", false);

    const d = new Date();
    const days = ["日", "一", "二", "三", "四", "五", "六"];
    $("#todayDateText").textContent = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}（週${days[d.getDay()]}）`;
    updateWatchlistCount();
  }

  function bindEvents() {
    document.addEventListener("click", (e) => {
      const stylePick = e.target.closest("[data-style-pick]");
      if (stylePick) {
        const key = stylePick.dataset.stylePick;
        applyStyle(key, true);
        toggleStyleMenu(false);
        showToast(`已切換「${getStyleMeta(key).name}」風格`);
        return;
      }

      if (!e.target.closest("#styleMenu") && !e.target.closest("#styleBtn")) {
        toggleStyleMenu(false);
      }

      const starBtn = e.target.closest("[data-star]");
      if (starBtn) {
        toggleWatchlist(Number(starBtn.dataset.star), e);
        return;
      }

      const streamBtn = e.target.closest("[data-stream]");
      if (streamBtn) {
        setStreamFilter(streamBtn.dataset.stream);
        return;
      }

      const navBtn = e.target.closest(".nav-tab[data-tab]");
      if (navBtn) {
        switchTab(navBtn.dataset.tab);
        return;
      }

      const jumpBtn = e.target.closest("[data-jump]");
      if (jumpBtn) {
        switchTab(jumpBtn.dataset.jump);
        return;
      }

      const jumpSrc = e.target.closest("[data-jump-source]");
      if (jumpSrc) {
        state.rankingSource = jumpSrc.dataset.jumpSource;
        switchTab("rankings");
        return;
      }

      const platBtn = e.target.closest("[data-plat]");
      if (platBtn) {
        state.rankingSource = platBtn.dataset.plat;
        renderRankings();
        return;
      }

      const heroDot = e.target.closest("[data-hero-idx]");
      if (heroDot) {
        state.heroIdx = Number(heroDot.dataset.heroIdx);
        renderHero();
        startHeroAutoplay();
        return;
      }

      const openBtn = e.target.closest("[data-open-id]");
      if (openBtn) {
        openDetail(openBtn.dataset.openId);
        return;
      }

      const card = e.target.closest("[data-id]");
      if (card && !e.target.closest("a")) {
        openDetail(card.dataset.id);
        return;
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        toggleStyleMenu(false);
        closeModals();
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        const card = document.activeElement?.closest?.("[data-id]");
        if (card) {
          e.preventDefault();
          openDetail(card.dataset.id);
        }
      }
    });

    $("#brandHome").addEventListener("click", (e) => {
      e.preventDefault();
      state.streamFilter = "all";
      switchTab("overview");
    });

    $("#resetStreamBtn").addEventListener("click", () => setStreamFilter("all"));
    $("#clearPlatformShowcaseBtn").addEventListener("click", () => setStreamFilter("all"));

    $("#heroPrev").addEventListener("click", () => {
      const len = getHeroItems().length;
      state.heroIdx = (state.heroIdx - 1 + len) % len;
      renderHero();
      startHeroAutoplay();
    });

    $("#heroNext").addEventListener("click", () => {
      const len = getHeroItems().length;
      state.heroIdx = (state.heroIdx + 1) % len;
      renderHero();
      startHeroAutoplay();
    });

    $("#heroStage").addEventListener("mouseenter", stopHeroAutoplay);
    $("#heroStage").addEventListener("mouseleave", startHeroAutoplay);

    const searchInput = $("#searchInput");
    const searchClear = $("#searchClear");
    searchInput.addEventListener("input", () => {
      state.search = searchInput.value;
      searchClear.hidden = !state.search;
      renderSearch();
    });
    const clearSearch = () => {
      state.search = "";
      searchInput.value = "";
      searchClear.hidden = true;
      renderSearch();
    };
    searchClear.addEventListener("click", clearSearch);
    $("#exitSearchBtn").addEventListener("click", clearSearch);

    $("#onairStatusFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-val]");
      if (!b) return;
      state.onairStatus = b.dataset.val;
      $$("#onairStatusFilters .filter-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderOnair();
    });
    $("#weekdayFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-day]");
      if (!b) return;
      state.onairDay = Number(b.dataset.day);
      $$("#weekdayFilters .day-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderOnair();
    });
    $("#onairSort").addEventListener("change", (e) => {
      state.onairSort = e.target.value;
      renderOnair();
    });

    $("#upcomingSeasonFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-val]");
      if (!b) return;
      state.upcomingSeason = b.dataset.val;
      $$("#upcomingSeasonFilters .filter-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderUpcoming();
    });
    $("#upcomingSort").addEventListener("change", (e) => {
      state.upcomingSort = e.target.value;
      renderUpcoming();
    });

    $("#movieStatusFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-val]");
      if (!b) return;
      state.movieStatus = b.dataset.val;
      $$("#movieStatusFilters .filter-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderMovies();
    });
    $("#movieSort").addEventListener("change", (e) => {
      state.movieSort = e.target.value;
      renderMovies();
    });

    $("#westernFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-val]");
      if (!b) return;
      state.westernFilter = b.dataset.val;
      $$("#westernFilters .filter-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderWestern();
    });
    $("#westernSort").addEventListener("change", (e) => {
      state.westernSort = e.target.value;
      renderWestern();
    });

    $("#rankingScopeFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-val]");
      if (!b) return;
      state.rankingScope = b.dataset.val;
      $$("#rankingScopeFilters .filter-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderRankings();
    });

    $("#watchlistBtn").addEventListener("click", openWatchlist);
    $("#watchlistClose").addEventListener("click", closeModals);
    $("#detailModalClose").addEventListener("click", closeModals);
    $("#detailModal").addEventListener("click", (e) => {
      if (e.target === $("#detailModal")) closeModals();
    });
    $("#watchlistModal").addEventListener("click", (e) => {
      if (e.target === $("#watchlistModal")) closeModals();
    });

    $("#syncBtn").addEventListener("click", () => syncLiveFromAniList(true));

    $("#styleBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleStyleMenu();
    });

    $("#themeBtn").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next, true);
      showToast(next === "dark" ? "已切換深色介面 🌙" : "已切換淺色介面 ☀️");
    });

    $("#includeJpToggle").addEventListener("change", (e) => {
      state.includeJp = e.target.checked;
      try { localStorage.setItem(STORAGE_INCLUDE_JP, state.includeJp ? "1" : "0"); } catch {}
      if (!state.includeJp && state.streamFilter !== "all" && !state.items.some((x) => hasPlatform(x, state.streamFilter))) {
        state.streamFilter = "all";
      }
      renderStreamBar();
      renderCurrentView();
    });

    const backTopBtn = $("#backTopBtn");
    if (backTopBtn) {
      window.addEventListener("scroll", () => {
        backTopBtn.hidden = window.scrollY < 560;
      }, { passive: true });
      backTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    window.addEventListener("hashchange", () => {
      const h = window.location.hash.replace(/^#/, "");
      if (VALID_TABS.has(h) && h !== state.tab) {
        switchTab(h, false);
      }
    });
  }

  // Boot
  initCountsAndMeta();
  renderStreamBar();
  renderQuickSourcePills();
  bindEvents();
  const initialHash = window.location.hash.replace(/^#/, "");
  if (VALID_TABS.has(initialHash) && initialHash !== "overview") {
    switchTab(initialHash, false);
  } else {
    renderOverview();
  }
  startHeroAutoplay();
  syncLiveFromAniList(false);
})();
