#!/usr/bin/env python3
"""
Anime Radar 8-Hour Auto-Updater
Refreshes live AniList (62 JP anime) + TVMaze (7 Western series) metadata,
auto-promotes seasonal / theatrical lifecycle transitions, refreshes JP trending ranks,
and updates data/anime_data.js cleanly without touching verified streaming URLs.
Pure Python 3 stdlib (zero external pip dependencies).
"""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

TZ_TAIPEI = timezone(timedelta(hours=8))
REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = REPO_ROOT / "data" / "anime_data.js"
USER_AGENT = "AnimeRadarAutoUpdater/1.0 (https://egotsai.github.io/anime-radar/)"

ANILIST_QUERY = """
query ($ids: [Int]) {
  p1: Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: ANIME) {
      id
      status
      averageScore
      popularity
      trending
      episodes
      startDate { year month day }
      nextAiringEpisode { airingAt episode }
    }
  }
  p2: Page(page: 2, perPage: 50) {
    media(id_in: $ids, type: ANIME) {
      id
      status
      averageScore
      popularity
      trending
      episodes
      startDate { year month day }
      nextAiringEpisode { airingAt episode }
    }
  }
}
"""


def http_json(url: str, payload: dict | None = None, retries: int = 3) -> dict | None:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    body = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(payload).encode("utf-8")

    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=body, headers=headers)
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError) as exc:
            print(f"[warn] attempt {attempt + 1}/{retries} failed for {url}: {exc}", file=sys.stderr)
            if attempt + 1 < retries:
                time.sleep(2 * (attempt + 1))
    return None


def compute_season_label(now_tp: datetime) -> str:
    y, m, d = now_tp.year, now_tp.month, now_tp.day
    if (m == 12 and d >= 20) or (m == 1 and d <= 5):
        next_y = y + 1 if m == 12 else y
        return f"{next_y - 1} 秋末 → {next_y} 1 月冬番交接期"
    if m in (1, 2) or (m == 3 and d <= 20):
        return f"{y} 冬季新番熱播期"
    if m == 3 and d > 20:
        return f"{y} 冬末 → 4 月春番交接期"
    if m in (4, 5) or (m == 6 and d <= 20):
        return f"{y} 春季新番熱播期"
    if m == 6 and d > 20:
        return f"{y} 春末 → 7 月夏番交接期"
    if m in (7, 8) or (m == 9 and d <= 20):
        return f"{y} 夏季新番熱播期"
    if m == 9 and d > 20:
        return f"{y} 夏末 → 10 月秋番交接期"
    return f"{y} 秋季新番熱播期"


def iso_to_date(iso_str: str) -> date | None:
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", str(iso_str or "").strip())
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def main() -> int:
    if not DATA_FILE.is_file():
        print(f"[error] Missing {DATA_FILE}", file=sys.stderr)
        return 1

    raw = DATA_FILE.read_text(encoding="utf-8")
    prefix_match = re.match(r"^(.*?window\.ANIME_RADAR_DATA\s*=\s*)", raw, re.S)
    if not prefix_match:
        print("[error] Cannot locate window.ANIME_RADAR_DATA assignment", file=sys.stderr)
        return 1

    json_body = raw[prefix_match.end():].rstrip().rstrip(";")
    data = json.loads(json_body)
    items: list[dict] = data.get("items", [])

    now_tp = datetime.now(TZ_TAIPEI)
    today_tp = now_tp.date()

    # 1. Batch fetch live AniList data for all Japanese anime
    ani_ids = [int(it["id"]) for it in items if not it.get("skipAniListSync")]
    live_ani: dict[int, dict] = {}
    ani_resp = http_json("https://graphql.anilist.co", {"query": ANILIST_QUERY, "variables": {"ids": ani_ids}})
    if ani_resp and "data" in ani_resp:
        media_list = (ani_resp["data"].get("p1", {}).get("media") or []) + (
            ani_resp["data"].get("p2", {}).get("media") or []
        )
        for m in media_list:
            if m and "id" in m:
                live_ani[int(m["id"])] = m

    anilist_updated = 0
    tvmaze_updated = 0
    promoted_events: list[str] = []

    for it in items:
        iid = int(it["id"])
        cat = it.get("category")

        # --- AniList refresh ---
        live = live_ani.get(iid)
        if live:
            anilist_updated += 1
            if isinstance(live.get("averageScore"), int) and live["averageScore"] > 0:
                it["score"] = live["averageScore"]
            if isinstance(live.get("popularity"), int) and live["popularity"] > 0:
                it["popularity"] = live["popularity"]
            if isinstance(live.get("trending"), int):
                it["trending"] = live["trending"]

            nxt = live.get("nextAiringEpisode")
            if isinstance(nxt, dict) and nxt.get("airingAt"):
                it["nextAiringAt"] = int(nxt["airingAt"])
                it["nextEpisode"] = int(nxt.get("episode") or 1)
                air_dt = datetime.fromtimestamp(it["nextAiringAt"], TZ_TAIPEI)
                it["weekday"] = air_dt.isoweekday()

            sd = live.get("startDate") or {}
            if sd.get("year") and sd.get("month") and sd.get("day"):
                live_iso = f"{sd['year']:04d}-{sd['month']:02d}-{sd['day']:02d}"
                if cat == "upcoming":
                    it["releaseDate"] = live_iso
                    it["dateApprox"] = False
                    it["releaseLabel"] = f"{sd['year']}/{sd['month']:02d}/{sd['day']:02d} 開播"

            live_status = live.get("status")
            if cat == "upcoming" and live_status == "RELEASING":
                it["category"] = "onair"
                it["subStatus"] = "airing"
                ep_num = max(1, (it.get("nextEpisode") or 2) - 1)
                it["epText"] = f"第 {ep_num} 話熱播中"
                promoted_events.append(f"upcoming->onair:{it['titleZh']}")
            elif cat == "onair" and live_status == "FINISHED" and it.get("subStatus") == "airing":
                it["subStatus"] = "season_done"
                it.pop("nextAiringAt", None)
                it.pop("nextEpisode", None)
                total_eps = live.get("episodes")
                if total_eps:
                    it["epText"] = f"全 {total_eps} 話（本季完結）"
                promoted_events.append(f"airing->done:{it['titleZh']}")
            elif cat == "onair" and live_status == "RELEASING" and nxt:
                it["subStatus"] = "airing"

        # --- Movie TW release lifecycle auto-promotion ---
        if it.get("category") == "movie" and it.get("subStatus") == "tw_soon":
            rd = iso_to_date(it.get("releaseDate", ""))
            if rd and today_tp >= rd:
                it["subStatus"] = "tw_now"
                promoted_events.append(f"movie_tw_now:{it['titleZh']}")

        # --- TVMaze live refresh for Western shows ---
        site_url = str(it.get("siteUrl") or "")
        tvm_m = re.search(r"tvmaze\.com/shows/(\d+)", site_url)
        if tvm_m:
            show_id = tvm_m.group(1)
            show = http_json(f"https://api.tvmaze.com/shows/{show_id}?embed=nextepisode", retries=2)
            if show:
                tvmaze_updated += 1
                # Keep curated IMDb ratings for Western titles; only backfill score if missing
                rating_avg = (show.get("rating") or {}).get("average")
                if not it.get("score") and isinstance(rating_avg, (int, float)) and rating_avg > 0:
                    it["score"] = int(round(rating_avg * 10))
                nxt_ep = (show.get("_embedded") or {}).get("nextepisode")
                if isinstance(nxt_ep, dict) and nxt_ep.get("airdate"):
                    it["nextAirdate"] = nxt_ep["airdate"]
            time.sleep(0.25)

    # 2. Refresh dynamic JP trend ranks (ranks.jp) per category from live AniList trending + popularity
    for target_cat in ("onair", "upcoming", "movie"):
        group = [it for it in items if it.get("category") == target_cat and not it.get("skipAniListSync")]
        scored = sorted(
            group,
            key=lambda x: ((x.get("trending") or 0) * 1200 + (x.get("popularity") or 0), x.get("score") or 0),
            reverse=True,
        )
        for idx, it in enumerate(scored[:12], start=1):
            ranks = it.setdefault("ranks", {})
            ranks["jp"] = idx

    # 3. Update timestamps, dynamic season label, and auto-update metadata
    data["generatedAt"] = now_tp.isoformat(timespec="seconds")
    data["seasonLabel"] = compute_season_label(now_tp)
    data["autoUpdate"] = {
        "intervalHours": 8,
        "scheduleTaipei": "00:00 / 08:00 / 16:00 (UTC+8)",
        "lastRunTaipei": now_tp.strftime("%Y-%m-%d %H:%M:%S +08:00"),
        "anilistUpdated": anilist_updated,
        "tvmazeUpdated": tvmaze_updated,
        "promotedCount": len(promoted_events),
    }

    header = "// Anime Radar v8 (Auto-updated every 8h via GitHub Actions + Verified Links)\n"
    output = header + "window.ANIME_RADAR_DATA = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n"
    DATA_FILE.write_text(output, encoding="utf-8", newline="\n")

    print(
        f"AUTO_UPDATE_OK | time={data['generatedAt']} | season={data['seasonLabel']} | "
        f"anilist={anilist_updated}/{len(ani_ids)} | tvmaze={tvmaze_updated} | promoted={len(promoted_events)}"
    )
    if promoted_events:
        print("PROMOTED:", ", ".join(promoted_events))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
