(() => {
  "use strict";

  const DATA = window.ANIME_RADAR_DATA;
  if (!DATA || !Array.isArray(DATA.items)) return;

  const STORAGE_WATCHLIST = "anime_radar_watchlist_v1";
  const STORAGE_LIVE_CACHE = "anime_radar_live_cache_v1";
  const LIVE_CACHE_TTL_MS = 30 * 60 * 1000;

  const WEEKDAY_NAMES = ["", "週一", "週二", "週三", "週四", "週五", "週六", "週日"];
  const SOURCE_META = {
    all:   { name: "全網綜合熱度", short: "綜合", color: "#f5c443", desc: "綜合巴哈、B站、PTT、Dcard 與日本趨勢加權排序" },
    baha:  { name: "巴哈姆特動畫瘋", short: "巴哈", color: "#00b4d8", desc: "以台灣巴哈姆特動畫瘋人氣、彈幕熱度與觀看量為核心" },
    bili:  { name: "Bilibili 嗶哩嗶哩", short: "B站", color: "#fb7299", desc: "以 B 站追番數、討論熱度與熱門二創話題為主" },
    ptt:   { name: "PTT C_Chat", short: "PTT", color: "#a78bfa", desc: "以批踢踢希洽版即時推爆文、迷因與深度討論為主" },
    dcard: { name: "Dcard 動漫版", short: "低卡", color: "#38bdf8", desc: "以大學生／年輕族群在 Dcard 動漫與情感版洗版熱度為主" },
    jp:    { name: "日本流行趨勢榜", short: "日本榜", color: "#fb7185", desc: "以日本 dアニメ、X 趨勢與 AniList 即時熱度為主" },
  };

  // Mutable runtime state
  const state = {
    tab: "overview",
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
    rankingSource: "all",
    rankingScope: "all",
    watchlist: loadWatchlist(),
    items: DATA.items.map((x) => ({ ...x, ranks: { ...x.ranks } })),
  };

  // DOM references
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
    const diffMs = target.getTime() - getTodayLocal().getTime();
    return Math.round(diffMs / 86400000);
  }

  function formatCountdownBadge(item) {
    if (item.category === "movie" && item.subStatus === "tw_now") {
      return { text: "台灣熱映中", cls: "is-live" };
    }
    if (item.category === "onair") {
      if (item.nextAiringAt) {
        const hrs = Math.max(1, Math.round((item.nextAiringAt * 1000 - Date.now()) / 3600000));
        if (hrs < 24) return { text: `${hrs} 小時後更新`, cls: "is-live" };
        const d = Math.round(hrs / 24);
        return { text: `${d} 天後第 ${item.nextEpisode || ""} 話`, cls: "is-live" };
      }
      return item.subStatus === "airing"
        ? { text: `${WEEKDAY_NAMES[item.weekday] || "每週"}更新`, cls: "is-live" }
        : { text: "本季完結可補", cls: "is-soon" };
    }
    const d = daysUntil(item.releaseDate);
    if (d !== null) {
      if (d <= 0) return { text: "熱播／上映中", cls: "is-live" };
      if (d <= 60) {
        return {
          text: `${d} 天後`,
          cls: item.category === "movie" ? "is-movie" : "is-soon",
        };
      }
      return {
        text: item.releaseDate.slice(0, 7).replace("-", "/"),
        cls: item.category === "movie" ? "is-movie" : "is-soon",
      };
    }
    return { text: item.releaseLabel || "2027 預定", cls: "is-soon" };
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
    if (!$("#detailModal").hidden) {
      renderDetailModal(item);
    }
    if (!$("#watchlistModal").hidden) {
      renderWatchlistDrawer();
    }
  }

  // Build external deep links
  function buildExternalLinks(item) {
    const qZh = encodeURIComponent(item.titleZh.replace(/（.*?）|\(.*?\)/g, "").trim());
    const qJp = encodeURIComponent(item.titleNative || item.titleZh);
    const bahaUrl = item.bahaSn
      ? `https://ani.gamer.com.tw/animeRef.php?sn=${item.bahaSn}`
      : `https://ani.gamer.com.tw/search.php?keyword=${qZh}`;

    return [
      { label: item.bahaSn ? "🐉 直達巴哈動畫瘋" : "🐉 巴哈動畫瘋搜尋", url: bahaUrl, primary: true },
      { label: "📺 Bilibili 搜尋", url: `https://search.bilibili.com/all?keyword=${qZh}` },
      { label: "💬 PTT C_Chat 討論", url: `https://www.google.com/search?q=site:ptt.cc/bbs/C_Chat+${qZh}` },
      { label: "🎓 Dcard 動漫版", url: `https://www.dcard.tw/search?query=${qZh}&forum=acg` },
      { label: "▶️ YouTube 官方 PV", url: `https://www.youtube.com/results?search_query=${qJp}+PV` },
      { label: "🌐 AniList 資料", url: item.siteUrl },
    ];
  }

  // Card HTML generator
  function createCardHtml(item, opts = {}) {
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
        ? `<span class="pill-badge pill-movie-tw">🇹🇼 台灣熱映中</span>`
        : item.subStatus === "tw_soon"
          ? `<span class="pill-badge pill-movie-tw">🇹🇼 ${escapeHtml(cd.text)}台灣上映</span>`
          : `<span class="pill-badge pill-movie-jp">🇯🇵 ${escapeHtml(item.jpRelease.replace("日本 ", "").replace(" 上映", ""))}</span>`;
    }

    const coverLeft = item.category === "onair"
      ? (item.bahaViews && item.bahaViews !== "Netflix 獨家" ? `巴哈 ${item.bahaViews}` : item.epText)
      : item.category === "upcoming"
        ? (item.releaseLabel || item.releaseDate)
        : (item.twRelease || item.jpRelease);

    const scoreHtml = item.score
      ? `<span class="cover-score">★ ${(item.score / 10).toFixed(1)}</span>`
      : (item.popularity ? `<span class="cover-score">${Math.round(item.popularity / 1000)}k 關注</span>` : "");

    const dateRows = item.category === "movie"
      ? `<div class="card-date-rows">
           <div class="date-row-tw">🇹🇼 ${escapeHtml(item.twRelease)}</div>
           <div class="date-row-jp">🇯🇵 ${escapeHtml(item.jpRelease)}</div>
         </div>`
      : `<p class="card-buzz">${escapeHtml(item.buzz)}</p>`;

    // Show top 2 strongest platform rank chips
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

    const chipsHtml = platEntries
      .map(([k, r]) => {
        const m = SOURCE_META[k];
        return `<span class="mini-rank-chip" style="--chip-color:${m.color}">${m.short} #${r}</span>`;
      })
      .join("");

    return `
      <article class="anime-card" data-id="${item.id}" tabindex="0" role="button" aria-label="查看 ${escapeHtml(item.titleZh)} 詳情">
        <div class="card-cover">
          <img src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" loading="lazy" referrerpolicy="no-referrer" />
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
          ${dateRows}
          <div class="card-platform-dots">${chipsHtml}</div>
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

    const bgUrl = item.banner || item.poster;
    $("#heroBg").style.backgroundImage = `url("${bgUrl}")`;

    const metaParts = [
      item.studio,
      item.agent,
      item.category === "movie" ? item.twRelease : (item.releaseLabel || item.epText),
      item.score ? `★ ${(item.score / 10).toFixed(1)}` : null,
    ].filter(Boolean);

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
        <p class="hero-buzz">${escapeHtml(item.buzz)}</p>
        <div class="hero-cta-row">
          <button type="button" class="btn-primary" data-open-id="${item.id}">查看詳情與平台連結</button>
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
      if (state.tab === "overview" && !state.search) renderHero();
    }, 6500);
  }

  function stopHeroAutoplay() {
    if (state.heroTimer) {
      clearInterval(state.heroTimer);
      state.heroTimer = null;
    }
  }

  function renderCountdownRail() {
    // Next closest upcoming Winter 2027 TV + Taiwan upcoming movies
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
        const catLabel = item.category === "movie" ? "劇場版" : "2027 冬番";
        const subText = item.category === "movie" ? item.twRelease : `${item.releaseLabel} · ${item.studio}`;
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
        const prio = { tw_soon: 0, tw_now: 1, jp_upcoming: 2 };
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
  }

  // ========================= ON-AIR VIEW =========================
  function renderOnair() {
    let list = state.items.filter((x) => x.category === "onair");
    if (state.onairStatus !== "all") {
      list = list.filter((x) => x.subStatus === state.onairStatus);
    }
    if (state.onairDay > 0) {
      list = list.filter((x) => x.weekday === state.onairDay);
    }

    list.sort((a, b) => {
      if (state.onairSort === "baha") {
        return (a.ranks.baha ?? 99) - (b.ranks.baha ?? 99);
      }
      if (state.onairSort === "score") {
        return (b.score || 0) - (a.score || 0);
      }
      return b.heat - a.heat;
    });

    $("#onairGrid").innerHTML = list.length
      ? list.map((x) => createCardHtml(x)).join("")
      : `<div class="empty-state" style="grid-column:1/-1">此篩選條件目前沒有作品，試試切換成「全週」或「全部 On 檔」。</div>`;
  }

  // ========================= UPCOMING VIEW =========================
  function renderUpcoming() {
    let list = state.items.filter((x) => x.category === "upcoming");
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

    $("#upcomingGrid").innerHTML = list.map((x) => createCardHtml(x)).join("");
  }

  // ========================= MOVIE VIEW =========================
  function renderMovies() {
    let list = state.items.filter((x) => x.category === "movie");
    if (state.movieStatus === "tw_focus") {
      list = list.filter((x) => x.subStatus === "tw_now" || x.subStatus === "tw_soon");
    } else if (state.movieStatus === "jp_upcoming") {
      list = list.filter((x) => x.subStatus === "jp_upcoming");
    }

    list.sort((a, b) => {
      if (state.movieSort === "heat") return b.heat - a.heat;
      if (state.movieSort === "date") {
        const da = daysUntil(a.releaseDate) ?? 9999;
        const db = daysUntil(b.releaseDate) ?? 9999;
        return da - db;
      }
      const prio = { tw_soon: 0, tw_now: 1, jp_upcoming: 2 };
      const pDiff = (prio[a.subStatus] ?? 9) - (prio[b.subStatus] ?? 9);
      if (pDiff !== 0) return pDiff;
      return (daysUntil(a.releaseDate) ?? 9999) - (daysUntil(b.releaseDate) ?? 9999);
    });

    $("#movieGrid").innerHTML = list.map((x) => createCardHtml(x)).join("");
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
    $("#rankingSourceNote").textContent = meta.desc;

    let list = state.items.slice();
    if (state.rankingScope !== "all") {
      list = list.filter((x) => x.category === state.rankingScope);
    }

    if (src === "all") {
      list.sort((a, b) => b.heat - a.heat);
    } else {
      list = list.filter((x) => typeof x.ranks[src] === "number");
      list.sort((a, b) => {
        const diff = a.ranks[src] - b.ranks[src];
        return diff !== 0 ? diff : b.heat - a.heat;
      });
    }

    const topList = list.slice(0, 20);
    const catNames = { onair: "📺 On 檔", upcoming: "🚀 即將開播", movie: "🎬 劇場版" };

    $("#leaderboardList").innerHTML = topList
      .map((item, idx) => {
        const num = idx + 1;
        const rankCls = num <= 3 ? `rank-${num}` : "";
        const saved = state.watchlist.has(item.id);
        const allChips = ["baha", "bili", "ptt", "dcard", "jp"]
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
                <span class="pill-badge pill-done">${catNames[item.category]}</span>
                ${saved ? `<span class="pill-badge pill-upcoming">★ 已追番</span>` : ""}
              </div>
              <p class="rank-buzz">${escapeHtml(item.buzz)}</p>
              <div class="rank-chips">${allChips}</div>
            </div>
            <div class="rank-right">
              <div class="rank-score-big">${escapeHtml(rightPrimary)}</div>
              <div class="rank-sub-meta">${escapeHtml(rightSub)}</div>
            </div>
          </li>
        `;
      })
      .join("");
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
      const hay = [
        x.titleZh,
        x.titleNative,
        x.titleRomaji,
        x.studio,
        x.agent,
        x.buzz,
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
      : `<div class="empty-state" style="grid-column:1/-1">找不到符合「${escapeHtml(state.search)}」的作品，試試簡短關鍵字（例如：藥師、柯南、排球、MAPPA）。</div>`;
  }

  // ========================= DETAIL MODAL =========================
  function renderDetailModal(item) {
    const saved = state.watchlist.has(item.id);
    const links = buildExternalLinks(item);
    const cd = formatCountdownBadge(item);

    const scheduleLabel = item.category === "movie"
      ? `${item.twRelease}`
      : (item.category === "upcoming" ? `${item.releaseLabel}（${cd.text}）` : item.epText);

    const subSchedule = item.category === "movie"
      ? item.jpRelease
      : (item.weekday ? `每${WEEKDAY_NAMES[item.weekday]}更新` : "檔期追蹤中");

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
              ${(item.tags || []).map((t) => `<span class="pill-badge pill-done">${escapeHtml(t)}</span>`).join("")}
            </div>
            <h2 class="modal-title" id="modalTitle">${escapeHtml(item.titleZh)}</h2>
            <div class="modal-native">${escapeHtml(item.titleNative || item.titleRomaji)}</div>
            <div class="hero-cta-row">
              <button type="button" class="btn-secondary ${saved ? "is-saved" : ""}" data-star="${item.id}">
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
            <small>口碑評分 / 巴哈熱度</small>
            <strong>${item.score ? `★ ${(item.score / 10).toFixed(1)} / 10` : "開播前期待"}${item.bahaViews ? " · " + escapeHtml(item.bahaViews) : ""}</strong>
          </div>
        </div>

        <div class="modal-buzz-box">💡 ${escapeHtml(item.buzz)}</div>

        <h3 class="modal-section-label">台日中 5 平台熱度名次</h3>
        <div class="platform-meter-grid">${metersHtml}</div>

        <h3 class="modal-section-label">一鍵直達各大平台觀看與討論</h3>
        <div class="ext-links">
          ${links
            .map(
              (l) => `<a class="ext-link ${l.primary ? "is-primary" : ""}" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} ↗</a>`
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
        const info = item.category === "movie" ? item.twRelease : (item.releaseLabel || item.epText);
        return `
          <div class="drawer-item" data-id="${item.id}">
            <img src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.titleZh)}" referrerpolicy="no-referrer" />
            <div class="rail-meta">
              <div class="rail-name">${escapeHtml(item.titleZh)}</div>
              <div class="rail-sub">${escapeHtml(info)} · ${escapeHtml(item.studio)}</div>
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
  function switchTab(tabName) {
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

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    else if (state.tab === "rankings") renderRankings();
  }

  // ========================= LIVE ANILIST SYNC =========================
  function applyLiveUpdates(mediaList, syncedAtMs) {
    const map = new Map(mediaList.map((m) => [m.id, m]));
    let updated = 0;
    state.items.forEach((item) => {
      const live = map.get(item.id);
      if (!live) return;
      if (typeof live.averageScore === "number") item.score = live.averageScore;
      if (typeof live.popularity === "number") item.popularity = live.popularity;
      if (typeof live.trending === "number") item.trending = live.trending;
      if (live.nextAiringEpisode) {
        item.nextAiringAt = live.nextAiringEpisode.airingAt;
        item.nextEpisode = live.nextAiringEpisode.episode;
      }
      updated++;
    });

    const t = new Date(syncedAtMs);
    const hh = String(t.getHours()).padStart(2, "0");
    const mm = String(t.getMinutes()).padStart(2, "0");
    $("#syncStatusText").textContent = `已即時同步 ${updated} 部作品最新評分與集數倒數（${hh}:${mm}）`;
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
      const ids = state.items.map((x) => x.id);
      const query = `
        query ($ids: [Int]) {
          p1: Page(page: 1, perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id
              averageScore
              popularity
              trending
              status
              nextAiringEpisode { airingAt episode }
            }
          }
          p2: Page(page: 2, perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id
              averageScore
              popularity
              trending
              status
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
      if (force) showToast(`🔄 已從 AniList 即時更新 ${media.length} 部動畫最新狀態`);
    } catch {
      if (force) showToast("目前使用內建最新快照資料（稍後可再點擊同步）");
    } finally {
      btn.classList.remove("is-syncing");
      btn.disabled = false;
      label.textContent = "即時同步";
    }
  }

  // ========================= INIT & EVENTS =========================
  function initCountsAndMeta() {
    $("#countOnair").textContent = String(state.items.filter((x) => x.category === "onair").length);
    $("#countUpcoming").textContent = String(state.items.filter((x) => x.category === "upcoming").length);
    $("#countMovie").textContent = String(state.items.filter((x) => x.category === "movie").length);
    $("#seasonBadge").textContent = DATA.seasonLabel;

    const d = new Date();
    const days = ["日", "一", "二", "三", "四", "五", "六"];
    $("#todayDateText").textContent = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}（週${days[d.getDay()]}）`;
    updateWatchlistCount();
  }

  function bindEvents() {
    // Nav tabs (desktop + mobile)
    document.addEventListener("click", (e) => {
      const starBtn = e.target.closest("[data-star]");
      if (starBtn) {
        toggleWatchlist(Number(starBtn.dataset.star), e);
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

    // Keyboard activation for cards
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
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
      switchTab("overview");
    });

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

    // Search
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

    // On-Air filters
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

    // Upcoming filters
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

    // Movie filters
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

    // Ranking scope filters
    $("#rankingScopeFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-val]");
      if (!b) return;
      state.rankingScope = b.dataset.val;
      $$("#rankingScopeFilters .filter-pill").forEach((x) => x.classList.toggle("is-active", x === b));
      renderRankings();
    });

    // Modals
    $("#watchlistBtn").addEventListener("click", openWatchlist);
    $("#watchlistClose").addEventListener("click", closeModals);
    $("#detailModalClose").addEventListener("click", closeModals);
    $("#detailModal").addEventListener("click", (e) => {
      if (e.target === $("#detailModal")) closeModals();
    });
    $("#watchlistModal").addEventListener("click", (e) => {
      if (e.target === $("#watchlistModal")) closeModals();
    });

    // Live Sync
    $("#syncBtn").addEventListener("click", () => syncLiveFromAniList(true));
  }

  // Boot
  initCountsAndMeta();
  renderQuickSourcePills();
  bindEvents();
  renderOverview();
  startHeroAutoplay();
  // Quietly refresh from cache or AniList API once on boot
  syncLiveFromAniList(false);
})();
