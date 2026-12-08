// 화면 그리기. 계산은 logic.js에 있다.
import {
  ROLES,
  ROLE_LABELS,
  TIERS,
  TIER_LABELS,
  chooseTiers,
  counterView,
  enemyGroups,
  mapGroups,
  mapName,
  mapStatusView,
  myLink,
  myPicks,
  rankingView,
  saveTiers,
  shortDate,
  statusView,
  topTable,
} from "./logic.js";

const COUNTERWATCH = "https://www.counterwatch.gg/";

const $ = (id) => document.getElementById(id);

/** 글자는 모두 textContent로 넣는다. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

/** null과 false는 건너뛴다. replaceChildren은 null을 글자 "null"로 넣는다. */
function fill(el, ...children) {
  el.replaceChildren(...children.flat().filter((child) => child != null && child !== false));
}

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const pct = (n) => (typeof n === "number" ? `${n.toFixed(1)}%` : "—");

const state = {
  result: null,
  counters: null,
  tiers: {},
  fromLink: false,
  editing: false,
  saveFailed: false,
  enemy: null,
  map: null, // 내 픽에서 고른 전장. 판마다 바뀌므로 저장하지 않고 내 링크에도 넣지 않는다
  mapOpen: false,
};

function lowSampleText(reasons) {
  const days = state.result?.settings?.lowSampleDays;
  return reasons
    .map((reason) => (reason === "tier" ? "이 등급은 경기 수가 적어요" : `패치 후 ${days}일 이내라 경기 수가 적어요`))
    .join(" · ");
}

function lowSampleBadge(reasons) {
  if (!reasons?.length) return null;
  return h("span", { class: "badge warn", title: lowSampleText(reasons) }, "표본 적음");
}

/* 위쪽: 갱신 시각, 어제와 같아요, 갱신 실패 */

function renderStatus() {
  const view = statusView(state.result);
  const patch = state.result?.patch;
  fill($("status"),
    view.updated ? h("span", { class: "stamp" }, h("strong", {}, view.updated), " 갱신") : h("span", {}, "아직 갱신 전"),
    view.unchanged ? h("span", { class: "badge calm" }, "어제와 같아요") : null,
    patch ? h("span", {}, `최근 패치 ${shortDate(patch.date)}`) : null,
    h("span", {}, "넥슨 영웅 통계 기준"),
  );
  const alert = $("alert");
  if (view.failed) {
    alert.textContent = view.failed.lastSuccess
      ? `오늘 갱신에 실패해 이전 결과를 보여주고 있어요. 마지막 성공 갱신: ${view.failed.lastSuccess}`
      : "갱신에 실패했어요. 아직 보여줄 결과가 없어요.";
    alert.hidden = false;
  } else {
    alert.hidden = true;
  }
  const ratio = state.result?.settings?.pickRateRatio;
  $("rule").textContent = ratio
    ? `순위: 픽률이 역할 평균의 ${Math.round(ratio * 100)}% 이상인 영웅을 승률 순으로 매겨요. 승률이 같으면 픽률이 높은 영웅이 앞이에요.`
    : "";
}

/* 내 픽 */

function rerenderTiers() {
  renderMine();
  renderBoard();
}

function useStoredTiers() {
  history.replaceState(null, "", location.pathname + location.hash);
  ({ tiers: state.tiers, fromLink: state.fromLink } = chooseTiers("", getStorage()));
  rerenderTiers();
}

function saveLinkTiers() {
  state.saveFailed = !saveTiers(getStorage(), state.tiers);
  history.replaceState(null, "", location.pathname + location.hash);
  state.fromLink = false;
  rerenderTiers();
}

function linkBanner() {
  return h(
    "div",
    { class: "banner" },
    h("p", {}, "링크로 받은 등급으로 보고 있어요. 이 브라우저에 저장한 내 등급은 바뀌지 않아요."),
    h(
      "div",
      { class: "banner-actions" },
      h("button", { class: "btn secondary small", type: "button", onclick: saveLinkTiers }, "이 등급을 내 등급으로 저장"),
      h("button", { class: "btn ghost small", type: "button", onclick: useStoredTiers }, "내 등급으로 보기"),
    ),
  );
}

function tierEditor() {
  const first = Object.keys(state.tiers).length === 0;
  const form = h(
    "form",
    {
      class: "editor",
      onsubmit: (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const tiers = {};
        for (const role of ROLES) if (data.get(role)) tiers[role] = data.get(role);
        state.saveFailed = !saveTiers(getStorage(), tiers);
        state.tiers = tiers;
        state.editing = false;
        rerenderTiers();
      },
    },
    first
      ? h("p", { class: "intro" }, "하는 역할만 내 등급을 고르면 여기에 그 등급의 1~3위가 떠요. 로그인 없이 이 브라우저에 저장돼요.")
      : null,
    ROLES.map((role) =>
      h(
        "label",
        { class: `field role-${role}` },
        h("span", { class: "role-name" }, ROLE_LABELS[role]),
        h(
          "select",
          { name: role },
          h("option", { value: "" }, "안 함"),
          TIERS.map((tier) => h("option", { value: tier, selected: state.tiers[role] === tier }, TIER_LABELS[tier])),
        ),
      ),
    ),
    h(
      "div",
      { class: "editor-actions" },
      h("button", { class: "btn primary", type: "submit" }, first ? "등급 등록" : "저장"),
      first
        ? null
        : h("button", { class: "btn ghost", type: "button", onclick: () => { state.editing = false; renderMine(); } }, "취소"),
    ),
  );
  return form;
}

function pickCard(pick) {
  return h(
    "article",
    { class: `pick role-${pick.role}` },
    h(
      "header",
      { class: "pick-head" },
      h("span", { class: "role-name" }, ROLE_LABELS[pick.role]),
      h("span", { class: "tier" }, TIER_LABELS[pick.tier]),
      lowSampleBadge(pick.lowSample),
      h(
        "button",
        { class: "link-btn more", type: "button", onclick: () => openRanking(pick.tier, pick.role) },
        pick.map ? "모든 전장 순위" : "전체 순위",
      ),
    ),
    pick.heroes.length
      ? h(
          "ol",
          { class: "top3" },
          pick.heroes.map((hero) =>
            h(
              "li",
              {},
              h("span", { class: "rank" }, hero.rank),
              h(
                "span",
                {},
                h("span", { class: "name" }, hero.name),
                h("span", { class: "rates" }, `픽률 ${pct(hero.pickRate)} · 금지율 ${pct(hero.banRate)}`),
              ),
              h("span", { class: "win" }, h("small", {}, "승률"), pct(hero.winRate)),
            ),
          ),
        )
      : h("p", { class: "empty" }, pick.map ? "이 전장 결과가 아직 없어요" : "이 등급 결과가 아직 없어요"),
    pick.map
      ? h(
          "p",
          { class: "overall-top" },
          "모든 전장 1위 ",
          pick.overallTop ? [h("strong", {}, pick.overallTop.name), ` ${pct(pick.overallTop.winRate)}`] : "없음",
        )
      : null,
  );
}

/* 내 픽의 전장 고르기 */

function chooseMap(mapId) {
  state.map = mapId;
  state.mapOpen = false;
  renderMine();
}

function mapToggle() {
  const name = state.map ? mapName(state.result, state.map) : "모든 전장";
  return h(
    "button",
    {
      class: state.map ? "btn secondary small map-toggle chosen" : "btn secondary small map-toggle",
      type: "button",
      "aria-expanded": String(state.mapOpen),
      "aria-controls": "map-picker",
      onclick: () => {
        state.mapOpen = !state.mapOpen;
        renderMine();
      },
    },
    h("span", { class: "map-label" }, "전장"),
    h("span", { class: "map-current" }, name),
    h("span", { class: "caret", "aria-hidden": "true" }, state.mapOpen ? "▴" : "▾"),
  );
}

function mapPicker(groups) {
  const chip = (mapId, label) =>
    h("button", { class: "chip", type: "button", "aria-pressed": String(state.map === mapId), onclick: () => chooseMap(mapId) }, label);
  return h(
    "div",
    { class: "map-picker", id: "map-picker" },
    h("div", { class: "chips" }, chip(null, "모든 전장")),
    groups.map((mode) =>
      h(
        "div",
        { class: "map-group" },
        h("h3", { class: "group-name" }, mode.name),
        h("div", { class: "chips" }, mode.maps.map((map) => chip(map.id, map.name))),
      ),
    ),
  );
}

function mapNotice() {
  if (!state.map) return null;
  const view = mapStatusView(state.result);
  if (!view.failed) return null;
  return h(
    "p",
    { class: "note warn map-notice" },
    view.date
      ? `오늘 전장별 숫자를 갱신하지 못해 ${view.date} 전장별 숫자를 보여주고 있어요.`
      : "오늘 전장별 숫자를 갱신하지 못했어요.",
  );
}

function linkRow() {
  const url = myLink(location.href, state.tiers);
  const done = h("span", { class: "hint", "aria-live": "polite" });
  const input = h("input", { id: "mylink", readonly: true, value: url, onfocus: (e) => e.target.select() });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      done.textContent = "복사했어요";
    } catch {
      input.focus();
      done.textContent = "주소를 길게 눌러 복사하세요";
    }
  };
  return h(
    "div",
    { class: "mylink" },
    h("label", { for: "mylink" }, "내 링크 · 다른 기기에서 열면 같은 등급으로 보여요"),
    input,
    h("button", { class: "btn secondary small", type: "button", onclick: copy }, "복사"),
    done,
  );
}

function renderMine() {
  const actions = $("mine-actions");
  const parts = [];
  fill(actions);
  if (state.fromLink) parts.push(linkBanner());
  if (state.editing || (!state.fromLink && Object.keys(state.tiers).length === 0)) {
    parts.push(tierEditor());
  } else {
    const groups = mapGroups(state.result);
    if (!groups.some((mode) => mode.maps.some((map) => map.id === state.map))) state.map = null;
    if (groups.length) {
      actions.append(mapToggle());
      if (state.mapOpen) parts.push(mapPicker(groups));
    } else {
      state.mapOpen = false;
    }
    parts.push(mapNotice());
    parts.push(...myPicks(state.result, state.tiers, state.map).map(pickCard));
    if (!state.fromLink) {
      actions.append(
        h("button", { class: "btn ghost small", type: "button", onclick: () => { state.editing = true; renderMine(); } }, "티어 바꾸기"),
      );
      parts.push(linkRow());
    }
  }
  if (state.saveFailed) {
    parts.push(
      h(
        "p",
        { class: "note warn" },
        "이 브라우저는 저장을 막아 두어서 지금 화면에만 적용했어요. 내 링크를 북마크하면 다음에도 같은 등급으로 볼 수 있어요.",
      ),
    );
  }
  fill($("mine-body"), ...parts);
}

/* 카운터 찾기 */

function safeCounterwatch(url) {
  return typeof url === "string" && url.startsWith(COUNTERWATCH) ? url : COUNTERWATCH;
}

function renderCounterResult() {
  const out = $("counter-result");
  const view = counterView(state.counters, state.enemy);
  if (!view) {
    fill(out, h("p", { class: "empty" }, "상대 영웅을 고르면 그 영웅에게 강한 영웅이 역할별로 상성 순서대로 나와요."));
    return;
  }
  const patch = view.lastChangedPatch;
  fill(out,
    h(
      "div",
      { class: "result-head" },
      h("h3", {}, `${view.name} 상대로 강한 영웅`),
      h("a", { href: safeCounterwatch(view.counterwatch), target: "_blank", rel: "noopener" }, `Counterwatch에서 ${view.name} 상성 보기`),
    ),
    h(
      "div",
      { class: "result-roles" },
      view.roles.map((role) =>
        h(
          "section",
          { class: `result-role role-${role.role}` },
          h("h4", {}, ROLE_LABELS[role.role]),
          role.items.length
            ? h(
                "ol",
                {},
                role.items.map((item) =>
                  h("li", {}, h("span", { class: "name" }, item.name), h("span", { class: "reason" }, item.reason)),
                ),
              )
            : h("p", { class: "empty" }, "없음"),
        ),
      ),
    ),
    h("p", { class: "source" }, `상성표 마지막 변경: ${patch?.title ?? shortDate(patch?.date) ?? "알 수 없음"}`),
  );
}

function selectEnemy(heroId) {
  state.enemy = heroId;
  for (const chip of document.querySelectorAll("#enemy-list .chip")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.hero === heroId));
  }
  renderCounterResult();
  const out = $("counter-result");
  const rect = out.getBoundingClientRect();
  if (rect.top > window.innerHeight - 80 || rect.top < 0) {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    out.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  }
}

function renderCounters() {
  if (!state.counters) {
    fill($("enemy-list"));
    fill($("counter-result"), h("p", { class: "empty" }, "상성표를 준비하고 있어요."));
    return;
  }
  fill($("enemy-list"),
    ...enemyGroups(state.counters, state.result).map((group) =>
      h(
        "div",
        { class: `enemy-group role-${group.role}` },
        h("h3", { class: "group-name" }, ROLE_LABELS[group.role]),
        h(
          "div",
          { class: "chips" },
          group.heroes.map((hero) =>
            h(
              "button",
              {
                class: "chip",
                type: "button",
                "data-hero": hero.heroId,
                "aria-pressed": String(state.enemy === hero.heroId),
                onclick: () => selectEnemy(hero.heroId),
              },
              hero.name,
            ),
          ),
        ),
      ),
    ),
  );
  renderCounterResult();
}

/* 등급별 1위 */

function renderBoard() {
  const rows = topTable(state.result);
  if (rows.every((row) => ROLES.every((role) => !row.cells[role]))) {
    fill($("board"), h("p", { class: "empty" }, "아직 결과가 없어요."));
    return;
  }
  const mine = (tier, role) => state.tiers[role] === tier;
  const table = h(
    "table",
    { class: "board-table" },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, h("span", { class: "sr-only" }, "등급")),
        ROLES.map((role) => h("th", { scope: "col", class: `role-${role}` }, ROLE_LABELS[role])),
      ),
    ),
    h(
      "tbody",
      {},
      rows.map((row) =>
        h(
          "tr",
          {},
          h("th", { scope: "row" }, TIER_LABELS[row.tier], row.lowSample.length ? h("br") : null, lowSampleBadge(row.lowSample)),
          ROLES.map((role) => {
            const hero = row.cells[role];
            if (!hero) return h("td", {}, h("span", { class: "cell none" }, "—"));
            return h(
              "td",
              {},
              h(
                "button",
                {
                  class: mine(row.tier, role) ? "cell mine-cell" : "cell",
                  type: "button",
                  "aria-label": `${TIER_LABELS[row.tier]} ${ROLE_LABELS[role]} 1위 ${hero.name}, 승률 ${pct(hero.winRate)}. 전체 순위 보기`,
                  onclick: () => openRanking(row.tier, role),
                },
                h("span", { class: "name" }, hero.name),
                h("span", { class: "win" }, `승률 ${pct(hero.winRate)}`),
              ),
            );
          }),
        ),
      ),
    ),
  );
  const hasMine = Object.keys(state.tiers).length > 0;
  // 폰에서는 title 툴팁이 안 보이므로 표본 적음 이유를 표 아래에 글로 적는다.
  const fewTiers = rows.filter((row) => row.lowSample.includes("tier")).map((row) => TIER_LABELS[row.tier]);
  const reasons = [];
  if (fewTiers.length) reasons.push(`${fewTiers.join(", ")}은 경기 수가 적어요`);
  if (rows.some((row) => row.lowSample.includes("patch"))) {
    reasons.push(`패치 후 ${state.result?.settings?.lowSampleDays}일 이내라 모든 등급의 경기 수가 적어요`);
  }
  fill($("board"),
    table,
    hasMine ? h("p", { class: "legend" }, h("span", { class: "swatch" }), "내 등급 칸") : null,
    reasons.length ? h("p", { class: "legend" }, `표본 적음: ${reasons.join(" · ")}`) : null,
  );
}

/* 전체 순위 */

function rankRow(hero, rankCell, className) {
  return h(
    "tr",
    { class: className },
    h("td", {}, rankCell),
    h("td", { class: "hero" }, hero.name),
    h("td", {}, pct(hero.winRate)),
    h("td", {}, pct(hero.pickRate)),
    h("td", {}, pct(hero.banRate)),
  );
}

function openRanking(tier, role) {
  const view = rankingView(state.result, tier, role);
  const ratio = state.result?.settings?.pickRateRatio;
  $("ranking-title").textContent = `${TIER_LABELS[tier]} · ${ROLE_LABELS[role]} 전체 순위`;
  const body = [];
  if (view.lowSample.length) body.push(h("p", { class: "note warn" }, `표본 적음: ${lowSampleText(view.lowSample)}`));
  if (view.floor != null) {
    body.push(
      h(
        "p",
        { class: "rule" },
        `픽률 ${view.floor}% 이상(역할 평균의 ${Math.round(ratio * 100)}%)인 영웅을 승률 순으로 매겼어요.`,
      ),
    );
  }
  body.push(
    h(
      "table",
      { class: "rank-table" },
      h("thead", {}, h("tr", {}, ["순위", "영웅", "승률", "픽률", "금지율"].map((label) => h("th", { scope: "col" }, label)))),
      h(
        "tbody",
        {},
        view.ranked.map((hero) => rankRow(hero, `${hero.rank}위`, hero.rank <= 3 ? "top" : null)),
        view.lowPick.length
          ? h("tr", { class: "divider" }, h("td", { colspan: 5 }, `픽률 낮음 · 픽률 ${view.floor}% 미만이라 순위에서 뺐어요`))
          : null,
        view.lowPick.map((hero) => rankRow(hero, h("span", { class: "badge dim" }, "픽률 낮음"), "low")),
      ),
    ),
  );
  if (!view.ranked.length && !view.lowPick.length) body.splice(0, body.length, h("p", { class: "empty" }, "이 칸의 결과가 아직 없어요."));
  fill($("ranking-body"), ...body);
  $("ranking").showModal();
}

function setupDialog() {
  const dialog = $("ranking");
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

/* 시작 */

async function loadJson(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

async function start() {
  ({ tiers: state.tiers, fromLink: state.fromLink } = chooseTiers(location.search, getStorage()));
  setupDialog();
  const [result, counters] = await Promise.allSettled([loadJson("data/today.json"), loadJson("data/counters.json")]);
  state.result = result.status === "fulfilled" ? result.value : null;
  state.counters = counters.status === "fulfilled" ? counters.value : null;
  if (!state.result) {
    const alert = $("alert");
    alert.textContent = "오늘 결과를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.";
    alert.hidden = false;
  } else {
    renderStatus();
  }
  renderMine();
  renderCounters();
  renderBoard();
}

start();
