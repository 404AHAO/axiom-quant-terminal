(() => {
  "use strict";

  const DEFAULT_WATCHLIST = [
    "BTCUSDT",
    "ETHUSDT",
    "SOLUSDT",
    "BNBUSDT",
    "XRPUSDT",
    "DOGEUSDT"
  ];
  const STORAGE_KEYS = {
    watchlist: "axiom.watchlist.v1",
    selected: "axiom.selected.v1",
    settings: "axiom.settings.v2",
    reviewTrades: "axiom.reviewTrades.v1",
    liveTest: "axiom.liveStrategyTest.v1",
    liveTests: "axiom.liveStrategyTests.v2",
    learning: "axiom.adaptiveLearning.v1",
    openingSignals: "axiom.openingSignals.v1",
    chartWorkspaces: "axiom.chartWorkspaces.v1"
  };
  const INTERVALS = {
    "5m": 5 * 60 * 1000,
    "15m": 15 * 60 * 1000,
    "1h": 60 * 60 * 1000,
    "4h": 4 * 60 * 60 * 1000,
    "1d": 24 * 60 * 60 * 1000,
    "1w": 7 * 24 * 60 * 60 * 1000,
    "1M": 30 * 24 * 60 * 60 * 1000
  };
  const SYNC_INTERVALS = {
    tickers: 5000,
    depth: 4000,
    candles: 10000,
    live: 15000,
    scan: 20000
  };
  const DEFAULT_CHART_CONFIG = {
    ema: {
      enabled: true,
      periods: [9, 21, 55],
      colors: ["#7fb0ff", "#e8b464", "#a78bfa"]
    },
    sar: {
      enabled: false,
      start: 0.02,
      step: 0.02,
      max: 0.2
    },
    supportResistance: {
      enabled: true,
      pivotWindow: 2,
      clusterAtr: 0.35,
      maxLevels: 3
    },
    supertrend: {
      enabled: false,
      period: 10,
      multiplier: 3
    },
    donchian: {
      enabled: false,
      period: 20
    },
    macd: {
      enabled: false,
      fast: 12,
      slow: 26,
      signal: 9
    },
    kdj: {
      enabled: false,
      period: 9,
      kPeriod: 3,
      dPeriod: 3
    }
  };
  const DEFAULT_CHART_STYLE = {
    color: "#7fb0ff",
    lineWidth: 1.5
  };
  const THEME_IDS = new Set([
    "deep-sea",
    "dark-particles",
    "copper-haze",
    "aurora-night"
  ]);
  const THEME_META = {
    "deep-sea": {
      label: "深海",
      color: "#111416",
      particleCount: 30,
      colors: ["190, 216, 239"],
      type: "dust"
    },
    "dark-particles": {
      label: "暗黑粒子",
      color: "#050708",
      particleCount: 104,
      colors: ["220, 231, 238", "144, 166, 182"],
      type: "network"
    },
    "copper-haze": {
      label: "赤铜微光",
      color: "#120c09",
      particleCount: 52,
      colors: ["242, 160, 97", "214, 116, 67"],
      type: "embers"
    },
    "aurora-night": {
      label: "极光冷夜",
      color: "#071012",
      particleCount: 72,
      colors: ["111, 221, 196", "116, 139, 231"],
      type: "aurora"
    }
  };
  const LEARNING_FEATURES = [
    "EMA 趋势",
    "长期趋势",
    "MACD 动能",
    "RSI 偏移",
    "成交量",
    "K线实体",
    "短周期动量"
  ];
  const isPackagedIosApp =
    window.__AXIOM_IOS_NATIVE__ === true ||
    ["capacitor:", "ionic:"].includes(window.location.protocol);
  const hasLocalApi =
    !isPackagedIosApp &&
    ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  const state = {
    watchlist: readStoredWatchlist(),
    selected: readBusinessItem(STORAGE_KEYS.selected) || "BTCUSDT",
    settings: readStoredSettings(),
    interval: "15m",
    tickers: new Map(),
    priceHistory: new Map(),
    candles: [],
    strategy: null,
    hoverIndex: null,
    chartStart: 0,
    chartCount: 0,
    chartDrag: null,
    chartMode: "candles",
    showIndicators: true,
    view: "terminal",
    researchPanel: "backtest",
    research: { result: null, error: null },
    liveTest: null,
    liveTests: readStoredLiveTests(),
    liveSessionFilter: "all",
    liveMonitor: {
      running: false,
      lastRefreshAt: null,
      error: null
    },
    liveCurve: [],
    liveLogView: "assessment",
    reviewTrades: readStoredTrades(),
    reviewFilter: "all",
    reviewSymbol: "all",
    reviewCurve: [],
    equityViews: {
      live: { start: 0, count: 0, drag: null, hoverIndex: null },
      review: { start: 0, count: 0, drag: null, hoverIndex: null }
    },
    scan: {
      running: false,
      results: new Map(),
      cache: new Map(),
      updatedAt: null,
      interval: null
    },
    learning: readStoredLearning(),
    openingSignals: readStoredOpeningSignals(),
    chartWorkspaces: readStoredChartWorkspaces(),
    chartUi: {
      tool: "cursor",
      selectedDrawingId: null,
      draft: null,
      interaction: null,
      undo: [],
      redo: [],
      style: { ...DEFAULT_CHART_STYLE },
      textPoint: null,
      geometry: null
    },
    depth: {
      asks: [],
      bids: [],
      trades: [],
      provider: null,
      updatedAt: null,
      error: null,
      loading: false,
      view: "book",
      precision: 0.01,
      loadToken: 0
    },
    learningModel: null,
    learningPrediction: null,
    instruments: [],
    selectedInstrument: null,
    instrumentQuery: "",
    loadToken: 0,
    autoRefreshTimer: null,
    lastSyncAt: null,
    lastSyncLabel: "等待首次同步"
  };

  state.liveTest =
    state.liveTests[`${state.selected}:${state.interval}`] ||
    Object.values(state.liveTests).sort(
      (a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0)
    )[0] ||
    null;

  const el = {};
  document.querySelectorAll("[id]").forEach((node) => {
    el[node.id] = node;
  });

  let chartObserver;
  let refreshInFlight = false;
  let fullSyncInFlight = false;
  let openingAlertTimer = null;
  let themeAnimationFrame = 0;
  let themeParticles = [];
  let themeCanvasSize = { width: 0, height: 0, dpr: 1 };
  let activeTheme = "";
  let lastThemeFrame = 0;
  let themeResizeTimer = 0;
  const syncChannel =
    "BroadcastChannel" in window
      ? new BroadcastChannel("axiom-web-sync-v1")
      : null;
  const externalSyncSeen = new Map();

  function businessStorageKey(baseKey) {
    return window.AxiomAuth?.storageKey(baseKey) || `axiom.pending-auth.${baseKey}`;
  }

  function readBusinessItem(baseKey) {
    return localStorage.getItem(businessStorageKey(baseKey));
  }

  function writeBusinessItem(baseKey, value) {
    localStorage.setItem(businessStorageKey(baseKey), value);
  }

  function removeBusinessItem(baseKey) {
    localStorage.removeItem(businessStorageKey(baseKey));
  }

  function readStoredWatchlist() {
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.watchlist) || "null"
      );
      if (Array.isArray(parsed)) {
        const valid = parsed
          .map((item) => String(item).toUpperCase())
          .filter((item) => /^[A-Z0-9]{4,24}$/.test(item))
          .slice(0, 30);
        if (valid.length) return valid;
      }
    } catch {
      // Ignore malformed local state and use the defaults.
    }
    return [...DEFAULT_WATCHLIST];
  }

  function readStoredTrades() {
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.reviewTrades) || "[]"
      );
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((trade) => trade && typeof trade === "object")
        .slice(0, 500);
    } catch {
      return [];
    }
  }

  function readStoredLiveTest() {
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.liveTest) || "null"
      );
      if (!parsed || typeof parsed !== "object" || !parsed.params) return null;
      return {
        ...parsed,
        trades: Array.isArray(parsed.trades) ? parsed.trades : [],
        curve: Array.isArray(parsed.curve) ? parsed.curve : [],
        positionHistory: Array.isArray(parsed.positionHistory)
          ? parsed.positionHistory
          : [],
        assessmentHistory: Array.isArray(parsed.assessmentHistory)
          ? parsed.assessmentHistory
          : []
      };
    } catch {
      return null;
    }
  }

  function readStoredLiveTests() {
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.liveTests) || "null"
      );
      if (parsed && typeof parsed === "object") {
        const sessions = {};
        Object.entries(parsed).forEach(([key, session]) => {
          if (!session || typeof session !== "object" || !session.params) return;
          const normalizedKey =
            key.includes(":") ? key : `${session.symbol}:${session.interval}`;
          sessions[normalizedKey] = {
            ...session,
            trades: Array.isArray(session.trades) ? session.trades : [],
            curve: Array.isArray(session.curve) ? session.curve : [],
            positionHistory: Array.isArray(session.positionHistory)
              ? session.positionHistory
              : [],
            assessmentHistory: Array.isArray(session.assessmentHistory)
              ? session.assessmentHistory
              : []
          };
        });
        if (Object.keys(sessions).length) return sessions;
      }
    } catch {
      // 兼容旧版单会话存储。
    }
    const legacy = readStoredLiveTest();
    if (!legacy) return {};
    const key = `${legacy.symbol}:${legacy.interval}`;
    return { [key]: legacy };
  }

  function readStoredLearning() {
    const defaults = {
      enabled: true,
      filterLive: true,
      threshold: 0.56,
      models: {},
      logs: {}
    };
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.learning) || "null"
      );
      if (!parsed || typeof parsed !== "object") return defaults;
      return {
        enabled: parsed.enabled !== false,
        filterLive: parsed.filterLive !== false,
        threshold: clampNumber(parsed.threshold, 0.51, 0.9, 0.56),
        models:
          parsed.models && typeof parsed.models === "object"
            ? parsed.models
            : {},
        logs:
          parsed.logs && typeof parsed.logs === "object" ? parsed.logs : {}
      };
    } catch {
      return defaults;
    }
  }

  function readStoredSettings() {
    const defaults = {
      marginMode: "cross",
      stopMode: "dynamic",
      leverage: 200,
      accountEquity: 300,
      capital: 30,
      stopRoi: 200,
      takeRoi: 300,
      syncLiveEquity: true,
      theme: "deep-sea",
      themeUpdatedAt: 0
    };
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.settings) || "null"
      );
      if (!parsed || typeof parsed !== "object") return defaults;
      return {
        marginMode: parsed.marginMode === "isolated" ? "isolated" : "cross",
        stopMode: parsed.stopMode === "fixed" ? "fixed" : "dynamic",
        leverage: clampNumber(parsed.leverage, 1, 500, defaults.leverage),
        accountEquity: clampNumber(
          parsed.accountEquity,
          10,
          10000000,
          defaults.accountEquity
        ),
        capital: clampNumber(parsed.capital, 10, 10000000, defaults.capital),
        stopRoi: clampNumber(parsed.stopRoi, 1, 1000, defaults.stopRoi),
        takeRoi: clampNumber(parsed.takeRoi, 1, 2000, defaults.takeRoi),
        syncLiveEquity:
          parsed.syncLiveEquity === undefined
            ? defaults.syncLiveEquity
            : Boolean(parsed.syncLiveEquity),
        theme: THEME_IDS.has(parsed.theme) ? parsed.theme : defaults.theme,
        themeUpdatedAt: Math.max(0, Number(parsed.themeUpdatedAt) || 0)
      };
    } catch {
      return defaults;
    }
  }

  function normalizeChartConfig(input = {}) {
    const source = input && typeof input === "object" ? input : {};
    return {
      ema: {
        ...DEFAULT_CHART_CONFIG.ema,
        ...(source.ema || {}),
        periods: Array.isArray(source.ema?.periods)
          ? source.ema.periods.slice(0, 3).map((value, index) =>
              Math.round(clampNumber(value, 2, 250, DEFAULT_CHART_CONFIG.ema.periods[index]))
            )
          : [...DEFAULT_CHART_CONFIG.ema.periods]
      },
      sar: {
        ...DEFAULT_CHART_CONFIG.sar,
        ...(source.sar || {}),
        start: clampNumber(source.sar?.start, 0.001, 0.2, 0.02),
        step: clampNumber(source.sar?.step, 0.001, 0.2, 0.02),
        max: clampNumber(source.sar?.max, 0.01, 1, 0.2)
      },
      supportResistance: {
        ...DEFAULT_CHART_CONFIG.supportResistance,
        ...(source.supportResistance || {}),
        pivotWindow: Math.round(
          clampNumber(source.supportResistance?.pivotWindow, 1, 10, 2)
        ),
        clusterAtr: clampNumber(
          source.supportResistance?.clusterAtr,
          0.05,
          2,
          0.35
        ),
        maxLevels: Math.round(
          clampNumber(source.supportResistance?.maxLevels, 1, 6, 3)
        )
      },
      supertrend: {
        ...DEFAULT_CHART_CONFIG.supertrend,
        ...(source.supertrend || {}),
        period: Math.round(
          clampNumber(source.supertrend?.period, 2, 100, 10)
        ),
        multiplier: clampNumber(
          source.supertrend?.multiplier,
          0.5,
          10,
          3
        )
      },
      donchian: {
        ...DEFAULT_CHART_CONFIG.donchian,
        ...(source.donchian || {}),
        period: Math.round(
          clampNumber(source.donchian?.period, 2, 200, 20)
        )
      },
      macd: {
        ...DEFAULT_CHART_CONFIG.macd,
        ...(source.macd || {}),
        fast: Math.round(clampNumber(source.macd?.fast, 2, 100, 12)),
        slow: Math.round(clampNumber(source.macd?.slow, 3, 200, 26)),
        signal: Math.round(clampNumber(source.macd?.signal, 2, 100, 9))
      },
      kdj: {
        ...DEFAULT_CHART_CONFIG.kdj,
        ...(source.kdj || {}),
        period: Math.round(clampNumber(source.kdj?.period, 2, 100, 9)),
        kPeriod: Math.round(clampNumber(source.kdj?.kPeriod, 1, 50, 3)),
        dPeriod: Math.round(clampNumber(source.kdj?.dPeriod, 1, 50, 3))
      }
    };
  }

  function readStoredChartWorkspaces() {
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.chartWorkspaces) || "{}"
      );
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {};
      }
      return Object.fromEntries(
        Object.entries(parsed).flatMap(([key, value]) => {
          if (!key.includes(":") || !value || typeof value !== "object") {
            return [];
          }
          return [
            [
              key,
              {
                config: normalizeChartConfig(value.config),
                drawings: Array.isArray(value.drawings)
                  ? value.drawings.slice(0, 300)
                  : [],
                updatedAt: Number(value.updatedAt) || 0
              }
            ]
          ];
        })
      );
    } catch {
      return {};
    }
  }

  function readStoredOpeningSignals() {
    const defaults = {
      directions: {},
      current: null,
      selectedCommandId: null,
      latestCommands: {},
      history: [],
      notificationsEnabled: false
    };
    try {
      const parsed = JSON.parse(
        readBusinessItem(STORAGE_KEYS.openingSignals) || "null"
      );
      if (!parsed || typeof parsed !== "object") return defaults;
      const current =
        parsed.current && typeof parsed.current === "object"
          ? parsed.current
          : null;
      const latestCommands =
        parsed.latestCommands && typeof parsed.latestCommands === "object"
          ? { ...parsed.latestCommands }
          : {};
      if (current?.symbol && !latestCommands[current.symbol]) {
        latestCommands[current.symbol] = current;
      }
      return {
        directions:
          parsed.directions && typeof parsed.directions === "object"
            ? parsed.directions
            : {},
        current,
        selectedCommandId:
          typeof parsed.selectedCommandId === "string"
            ? parsed.selectedCommandId
            : null,
        latestCommands,
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
        notificationsEnabled: parsed.notificationsEnabled === true
      };
    } catch {
      return defaults;
    }
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function themeMeta(theme) {
    return THEME_META[THEME_IDS.has(theme) ? theme : "deep-sea"];
  }

  function resizeThemeParticles() {
    const canvas = el.themeParticles;
    if (!canvas) return false;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (
      width === themeCanvasSize.width &&
      height === themeCanvasSize.height &&
      dpr === themeCanvasSize.dpr
    ) {
      return false;
    }
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const context = canvas.getContext("2d");
    context?.setTransform(dpr, 0, 0, dpr, 0, 0);
    themeCanvasSize = { width, height, dpr };
    return true;
  }

  function seedThemeParticles(theme) {
    const meta = themeMeta(theme);
    const areaScale = Math.min(
      1.6,
      Math.max(0.55, (window.innerWidth * window.innerHeight) / (1440 * 900))
    );
    const count = Math.max(18, Math.round(meta.particleCount * areaScale));
    themeParticles = Array.from({ length: count }, (_, index) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx:
        meta.type === "embers"
          ? (Math.random() - 0.5) * 0.08
          : (Math.random() - 0.5) * 0.16,
      vy:
        meta.type === "embers"
          ? -0.08 - Math.random() * 0.16
          : (Math.random() - 0.5) * 0.12,
      size:
        meta.type === "network"
          ? 0.55 + Math.random() * 1.2
          : 0.7 + Math.random() * 1.65,
      alpha: 0.25 + Math.random() * 0.55,
      color: meta.colors[index % meta.colors.length],
      phase: Math.random() * Math.PI * 2
    }));
  }

  function paintThemeFrame(timestamp = 0) {
    const canvas = el.themeParticles;
    if (!canvas || document.visibilityState === "hidden") return;
    resizeThemeParticles();
    const context = canvas.getContext("2d");
    if (!context) return;
    const meta = themeMeta(activeTheme);
    const width = themeCanvasSize.width;
    const height = themeCanvasSize.height;
    context.clearRect(0, 0, width, height);

    themeParticles.forEach((particle) => {
      particle.x += particle.vx;
      particle.y += particle.vy;
      if (meta.type === "ember" || meta.type === "embers") {
        particle.x += Math.sin(timestamp / 1700 + particle.phase) * 0.03;
      }
      if (particle.x < -20) particle.x = width + 20;
      if (particle.x > width + 20) particle.x = -20;
      if (particle.y < -20) {
        particle.y = height + 20;
        particle.x = Math.random() * width;
      }
      if (particle.y > height + 20) particle.y = -20;
    });

    if (meta.type === "network") {
      context.lineWidth = 0.6;
      for (let index = 0; index < themeParticles.length; index += 1) {
        const first = themeParticles[index];
        for (
          let nextIndex = index + 1;
          nextIndex < themeParticles.length;
          nextIndex += 1
        ) {
          const second = themeParticles[nextIndex];
          const dx = first.x - second.x;
          const dy = first.y - second.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 116) continue;
          context.beginPath();
          context.strokeStyle = `rgba(${first.color}, ${(1 - distance / 116) * 0.11})`;
          context.moveTo(first.x, first.y);
          context.lineTo(second.x, second.y);
          context.stroke();
        }
      }
    }

    themeParticles.forEach((particle) => {
      const shimmer =
        meta.type === "aurora"
          ? 0.72 + Math.sin(timestamp / 1100 + particle.phase) * 0.22
          : 1;
      context.beginPath();
      context.fillStyle = `rgba(${particle.color}, ${particle.alpha * shimmer})`;
      context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      context.fill();
      if (meta.type === "embers" && particle.size > 1.5) {
        context.beginPath();
        context.fillStyle = `rgba(${particle.color}, ${particle.alpha * 0.08})`;
        context.arc(particle.x, particle.y, particle.size * 4.5, 0, Math.PI * 2);
        context.fill();
      }
    });
  }

  function runThemeAnimation(timestamp = 0) {
    if (document.visibilityState === "hidden") {
      themeAnimationFrame = 0;
      return;
    }
    if (timestamp - lastThemeFrame >= 32) {
      lastThemeFrame = timestamp;
      paintThemeFrame(timestamp);
    }
    themeAnimationFrame = window.requestAnimationFrame(runThemeAnimation);
  }

  function startThemeAnimation(theme, { resized = false } = {}) {
    if (!el.themeParticles) return;
    const changedTheme = activeTheme !== theme;
    activeTheme = theme;
    if (changedTheme || resized) {
      seedThemeParticles(theme);
    }
    resizeThemeParticles();
    paintThemeFrame(performance.now());
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.cancelAnimationFrame(themeAnimationFrame);
      themeAnimationFrame = 0;
      return;
    }
    if (!themeAnimationFrame) {
      themeAnimationFrame = window.requestAnimationFrame(runThemeAnimation);
    }
  }

  function applyTheme(theme, { persist = false } = {}) {
    const nextTheme = THEME_IDS.has(theme) ? theme : "deep-sea";
    const meta = themeMeta(nextTheme);
    const changed = state.settings.theme !== nextTheme;
    state.settings.theme = nextTheme;
    if (persist && changed) {
      state.settings.themeUpdatedAt = Date.now();
    }
    document.documentElement.dataset.theme = nextTheme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", meta.color);
    document.querySelectorAll("[data-theme-option]").forEach((button) => {
      const selected = button.dataset.themeOption === nextTheme;
      button.setAttribute("aria-pressed", String(selected));
    });
    if (el.themeButton) {
      el.themeButton.title = `当前主题：${meta.label}`;
      el.themeButton.setAttribute("aria-label", `切换界面主题，当前${meta.label}`);
    }
    startThemeAnimation(nextTheme);
    if (persist && changed) persistState();
  }

  function closeThemePopover() {
    if (!el.themePopover) return;
    el.themePopover.hidden = true;
    el.themeButton?.setAttribute("aria-expanded", "false");
  }

  function toggleThemePopover() {
    if (!el.themePopover) return;
    const nextOpen = el.themePopover.hidden;
    if (nextOpen && el.accountPopover) {
      el.accountPopover.hidden = true;
      el.accountButton?.setAttribute("aria-expanded", "false");
    }
    el.themePopover.hidden = !nextOpen;
    el.themeButton?.setAttribute("aria-expanded", String(nextOpen));
  }

  function persistState() {
    writeBusinessItem(
      STORAGE_KEYS.watchlist,
      JSON.stringify(state.watchlist)
    );
    writeBusinessItem(STORAGE_KEYS.selected, state.selected);
    writeBusinessItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    broadcastSync("preferences");
    window.AxiomCloud?.queueSave("preferences");
    renderOpeningCommand();
  }

  function hydrateStateFromStorage() {
    state.watchlist = readStoredWatchlist();
    const storedSelected = readBusinessItem(STORAGE_KEYS.selected);
    state.selected =
      storedSelected && state.watchlist.includes(storedSelected)
        ? storedSelected
        : state.watchlist[0];
    state.settings = readStoredSettings();
    state.reviewTrades = readStoredTrades();
    state.liveTests = readStoredLiveTests();
    state.liveTest =
      state.liveTests[`${state.selected}:${state.interval}`] ||
      Object.values(state.liveTests).sort(
        (a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0)
      )[0] ||
      null;
    state.learning = readStoredLearning();
    state.learningModel =
      state.learning.models[learningKey(state.selected, state.interval)] || null;
    state.openingSignals = readStoredOpeningSignals();
    state.chartWorkspaces = readStoredChartWorkspaces();
  }

  function chartWorkspaceKey(symbol = state.selected, interval = state.interval) {
    return `${symbol}:${interval}`;
  }

  function getChartWorkspace() {
    const key = chartWorkspaceKey();
    if (!state.chartWorkspaces[key]) {
      state.chartWorkspaces[key] = {
        config: normalizeChartConfig(),
        drawings: [],
        updatedAt: 0
      };
    } else {
      state.chartWorkspaces[key].config = normalizeChartConfig(
        state.chartWorkspaces[key].config
      );
      state.chartWorkspaces[key].drawings = Array.isArray(
        state.chartWorkspaces[key].drawings
      )
        ? state.chartWorkspaces[key].drawings.slice(0, 300)
        : [];
    }
    return state.chartWorkspaces[key];
  }

  function persistChartWorkspace({ broadcast = true } = {}) {
    const key = chartWorkspaceKey();
    const workspace = getChartWorkspace();
    workspace.drawings = workspace.drawings.slice(0, 300);
    workspace.updatedAt = Date.now();
    writeBusinessItem(
      STORAGE_KEYS.chartWorkspaces,
      JSON.stringify(state.chartWorkspaces)
    );
    if (broadcast) broadcastSync("chart", { chartKey: key });
    window.AxiomCloud?.queueSave("chart", { chartKey: key });
  }

  function activateChartWorkspace() {
    state.chartUi.tool = "cursor";
    state.chartUi.selectedDrawingId = null;
    state.chartUi.draft = null;
    state.chartUi.interaction = null;
    state.chartUi.undo = [];
    state.chartUi.redo = [];
    state.chartUi.textPoint = null;
    state.chartUi.geometry = null;
    el.chartTextEditor?.classList.add("hidden");
    renderIndicatorSettings();
    renderDrawingToolbar();
  }

  function baseAsset(symbol) {
    return symbol.replace(/USDT$/i, "") || symbol;
  }

  function coinIconMarkup(base, extraClass = "") {
    const code = String(base || "?")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 12) || "?";
    const cdnCode = code.toLowerCase();
    return `
      <span class="coin-icon ${escapeHtml(extraClass)}" title="${escapeHtml(code)}">
        <span class="coin-icon-fallback">${escapeHtml(code.slice(0, 2))}</span>
        <img
          src="https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/32/color/${encodeURIComponent(cdnCode)}.png"
          alt=""
          loading="lazy"
          draggable="false"
          referrerpolicy="no-referrer"
          onerror="this.remove()"
        />
      </span>
    `;
  }

  function formatPrice(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "--";
    const digits =
      number >= 10000
        ? 2
        : number >= 1000
          ? 2
          : number >= 100
            ? 2
            : number >= 1
              ? 3
              : number >= 0.01
                ? 5
                : 7;
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(number);
  }

  function formatCompact(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "--";
    return new Intl.NumberFormat("zh-CN", {
      notation: "compact",
      maximumFractionDigits: 2
    }).format(number);
  }

  function formatSigned(value, digits = 2) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "--";
    return `${number >= 0 ? "+" : ""}${number.toFixed(digits)}%`;
  }

  function changeClass(value) {
    const number = Number(value);
    if (number > 0) return "change-up";
    if (number < 0) return "change-down";
    return "change-neutral";
  }

  function toneClass(value) {
    const number = Number(value);
    if (number > 0) return "up";
    if (number < 0) return "down";
    return "neutral";
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type === "error" ? "error" : ""}`;
    toast.textContent = message;
    el.toastRegion.appendChild(toast);
    window.setTimeout(() => {
      toast.classList.add("out");
      window.setTimeout(() => toast.remove(), 200);
    }, 3200);
  }

  function formatOpeningCommandTime(timestamp = Date.now()) {
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    })
      .formatToParts(new Date(timestamp))
      .reduce((result, part) => {
        if (part.type !== "literal") result[part.type] = part.value;
        return result;
      }, {});
    return `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  }

  function buildOpeningCommandText(command, timestamp = Date.now()) {
    return [
      "┌──────── 开仓指令 ────────",
      `│ 币种： ${baseAsset(command.symbol)}`,
      `│ 时间： ${formatOpeningCommandTime(timestamp)}`,
      `│ 模式： ${command.mode}`,
      `│ 杠杆： ${command.leverage}X（${command.marginMode}）`,
      `│ 操作方向： ${command.directionText}`,
      `│ 建仓量： ${formatCompact(command.capital)}u（占权益 ${command.marginUsagePct.toFixed(1)}%）`,
      `│ 建仓点位： ${formatPrice(command.entry)}`,
      `│ 止赢位： ${formatPrice(command.take)}`,
      `│ 止损位： ${formatPrice(command.stop)}`,
      "└──────────────────────────"
    ].join("\n");
  }

  function buildOpeningCommand(signal) {
    const direction = signal.direction;
    if (direction !== "long" && direction !== "short") return null;
    const entry = Number(signal.entry);
    const stop = Number(signal.stop);
    const take = Number(signal.take);
    if (
      ![entry, stop, take].every((value) => Number.isFinite(value) && value > 0)
    ) {
      return null;
    }
    if (
      (direction === "long" && (stop >= entry || take <= entry)) ||
      (direction === "short" && (stop <= entry || take >= entry))
    ) {
      return null;
    }

    const leverage = clampNumber(state.settings.leverage, 1, 500, 200);
    const accountEquity = clampNumber(
      state.settings.accountEquity,
      10,
      10000000,
      300
    );
    const capital = clampNumber(state.settings.capital, 10, 10000000, 30);
    const marginMode = state.settings.marginMode === "isolated" ? "逐仓" : "全仓";
    const notional = capital * leverage;
    const quantity = notional / entry;
    const stopMovePct = (Math.abs(entry - stop) / entry) * 100;
    const takeMovePct = (Math.abs(take - entry) / entry) * 100;
    const stopLossAmount = notional * (stopMovePct / 100);
    const takeProfitAmount = notional * (takeMovePct / 100);
    const accountRiskPct = (stopLossAmount / accountEquity) * 100;
    const accountProfitPct = (takeProfitAmount / accountEquity) * 100;
    const marginUsagePct = (capital / accountEquity) * 100;
    const maintenanceMargin = notional * 0.004;
    const estimatedFees = notional * 0.001;
    const lossBuffer =
      state.settings.marginMode === "isolated"
        ? capital - maintenanceMargin - estimatedFees
        : accountEquity - maintenanceMargin - estimatedFees;
    const liquidationDistancePct = Math.max(
      0.02,
      (Math.max(0, lossBuffer) / notional) * 100
    );
    const directionFactor = direction === "long" ? 1 : -1;
    const liquidationPrice =
      entry * (1 - directionFactor * (liquidationDistancePct / 100));
    const directionText = direction === "long" ? "区间做多" : "区间做空";
    const signalTime = Number(signal.candleTime) || Date.now();
    const command = {
      id: `${signal.symbol}:${signal.interval}:${direction}:${signalTime}`,
      symbol: signal.symbol,
      interval: signal.interval,
      direction,
      directionText,
      mode: "市价单",
      marginMode,
      leverage,
      capital,
      accountEquity,
      marginUsagePct,
      entry,
      stop,
      take,
      notional,
      quantity,
      stopMovePct,
      takeMovePct,
      stopLossAmount,
      takeProfitAmount,
      accountRiskPct,
      accountProfitPct,
      riskReward: stopMovePct ? takeMovePct / stopMovePct : 0,
      liquidationPrice,
      liquidationDistancePct,
      score: Number(signal.score) || 0,
      confidence: Number(signal.confidence) || 0,
      signalTime,
      createdAt: Date.now()
    };
    command.text = buildOpeningCommandText(command, command.createdAt);
    return command;
  }

  function persistOpeningSignals() {
    state.openingSignals.history = state.openingSignals.history.slice(0, 40);
    writeBusinessItem(
      STORAGE_KEYS.openingSignals,
      JSON.stringify(state.openingSignals)
    );
    broadcastSync("signals");
  }

  function latestOpeningCommands() {
    const latest = state.openingSignals.latestCommands || {};
    const migrated = { ...latest };
    state.openingSignals.history.forEach((command) => {
      if (command?.symbol && !migrated[command.symbol]) {
        migrated[command.symbol] = command;
      }
    });
    state.openingSignals.latestCommands = migrated;
    return state.watchlist.map((symbol) => ({
      symbol,
      command: migrated[symbol] || null
    }));
  }

  function selectedOpeningCommand() {
    const selectedId = state.openingSignals.selectedCommandId;
    const candidates = Object.values(
      state.openingSignals.latestCommands || {}
    ).filter((command) => state.watchlist.includes(command.symbol));
    return (
      candidates.find((command) => command.id === selectedId) ||
      (state.watchlist.includes(state.openingSignals.current?.symbol)
        ? state.openingSignals.current
        : null) ||
      candidates[0] ||
      null
    );
  }

  function renderOpeningCommand() {
    const commandOptions = latestOpeningCommands();
    const commands = commandOptions
      .map((item) => item.command)
      .filter(Boolean);
    const command = selectedOpeningCommand();
    if (el.openingCommandSelector) {
      const previousValue =
        command?.id || state.openingSignals.selectedCommandId || "";
      el.openingCommandSelector.innerHTML = commandOptions.length
        ? commandOptions
            .map(
              ({ symbol, command: item }) => `
                <option value="${escapeHtml(item?.id || "")}" ${item ? "" : "disabled"}>
                  ${escapeHtml(symbol)} · ${item ? `${escapeHtml(item.directionText)} · ${escapeHtml(item.interval)}` : "等待信号"}
                </option>
              `
            )
            .join("")
        : '<option value="">等待有效信号</option>';
      el.openingCommandSelector.disabled = commands.length === 0;
      if (
        previousValue &&
        commands.some((item) => item.id === previousValue)
      ) {
        el.openingCommandSelector.value = previousValue;
      }
      el.openingCommandSelector.classList.toggle(
        "live",
        Boolean(commands.length)
      );
    }
    const pushButton = el.openingPushToggle;
    if (pushButton) {
      const supported = "Notification" in window;
      const permission = supported ? Notification.permission : "unsupported";
      pushButton.classList.toggle(
        "active",
        state.openingSignals.notificationsEnabled && permission === "granted"
      );
      pushButton.textContent =
        permission === "unsupported"
          ? "浏览器不支持"
          : permission === "denied"
            ? "通知已禁用"
            : state.openingSignals.notificationsEnabled
              ? "推送已开启"
              : "开启推送";
    }

    if (!command) {
      el.openingCommandEmpty?.classList.remove("hidden");
      el.openingCommandContent?.classList.add("hidden");
      if (el.copyOpeningCommand) el.copyOpeningCommand.disabled = true;
      return;
    }

    el.openingCommandEmpty?.classList.add("hidden");
    el.openingCommandContent?.classList.remove("hidden");
    if (el.openingCommandText) {
      el.openingCommandText.textContent = buildOpeningCommandText(command);
    }
    if (el.copyOpeningCommand) el.copyOpeningCommand.disabled = false;
    if (el.commandQuantity) {
      el.commandQuantity.textContent = `${command.quantity.toFixed(5)} ${baseAsset(command.symbol)}`;
    }
    if (el.commandNotional) {
      el.commandNotional.textContent = `${formatCompact(command.notional)} USDT`;
    }
    if (el.commandStopDistance) {
      el.commandStopDistance.textContent = `${command.stopMovePct.toFixed(2)}%`;
    }
    if (el.commandTakeDistance) {
      el.commandTakeDistance.textContent = `${command.takeMovePct.toFixed(2)}%`;
    }
    if (el.commandRiskReward) {
      el.commandRiskReward.textContent = `1:${command.riskReward.toFixed(1)}`;
    }
    if (el.commandLiquidation) {
      el.commandLiquidation.textContent =
        `${formatPrice(command.liquidationPrice)} · ${command.liquidationDistancePct.toFixed(2)}%`;
    }
    if (el.commandLoss) {
      el.commandLoss.textContent =
        `${formatCompact(command.stopLossAmount)}U · 账户 -${command.accountRiskPct.toFixed(1)}%`;
    }
    if (el.commandProfit) {
      el.commandProfit.textContent =
        `${formatCompact(command.takeProfitAmount)}U · 账户 +${command.accountProfitPct.toFixed(1)}%`;
    }
  }

  function updateOpeningCommandClock() {
    const command = selectedOpeningCommand();
    if (
      !command ||
      !el.openingCommandText ||
      el.openingCommandContent?.classList.contains("hidden")
    ) {
      return;
    }
    el.openingCommandText.textContent = buildOpeningCommandText(command);
  }

  function showOpeningAlert(command) {
    if (!el.openingAlert) return;
    if (el.openingAlertTitle) {
      el.openingAlertTitle.textContent =
        `${command.symbol} · ${command.directionText}`;
    }
    if (el.openingAlertSummary) {
      el.openingAlertSummary.textContent =
        `${command.leverage}X ${command.marginMode} · ${formatCompact(command.capital)}U 保证金 · 入场 ${formatPrice(command.entry)}`;
    }
    el.openingAlert.hidden = false;
    window.clearTimeout(openingAlertTimer);
    openingAlertTimer = window.setTimeout(() => {
      el.openingAlert.hidden = true;
    }, 15000);

    if (
      state.openingSignals.notificationsEnabled &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      try {
        const notification = new Notification(
          `开仓指令 · ${command.symbol} ${command.interval}`,
          {
            body: `${command.directionText} · ${command.leverage}X ${command.marginMode} · ${formatCompact(command.capital)}U 保证金\n入场 ${formatPrice(command.entry)} · 止损 ${formatPrice(command.stop)} · 止盈 ${formatPrice(command.take)}`,
            tag: `axiom-opening-${command.symbol}-${command.interval}`,
            renotify: true
          }
        );
        notification.onclick = () => {
          window.focus();
          state.openingSignals.selectedCommandId = command.id;
          renderOpeningCommand();
          el.openingCommandPanel?.scrollIntoView({
            behavior: "smooth",
            block: "center"
          });
          notification.close();
        };
      } catch {
        // 浏览器可能临时拒绝通知，页面内提醒仍然可用。
      }
    }
  }

  function processOpeningSignal(signal) {
    if (!signal?.symbol || !signal?.interval) return;
    const marketKey = `${signal.symbol}:${signal.interval}`;
    const previousDirection =
      state.openingSignals.directions[marketKey] || "wait";

    if (signal.direction !== "long" && signal.direction !== "short") {
      if (previousDirection !== "wait") {
        state.openingSignals.directions[marketKey] = "wait";
        persistOpeningSignals();
      }
      return;
    }
    if (previousDirection === signal.direction) return;

    const command = buildOpeningCommand(signal);
    if (!command) return;
    state.openingSignals.directions[marketKey] = signal.direction;
    state.openingSignals.current = command;
    state.openingSignals.selectedCommandId = command.id;
    state.openingSignals.latestCommands = {
      ...(state.openingSignals.latestCommands || {}),
      [command.symbol]: command
    };
    state.openingSignals.history.unshift(command);
    state.openingSignals.history = state.openingSignals.history
      .filter(
        (item, index, rows) =>
          rows.findIndex((candidate) => candidate.id === item.id) === index
      )
      .slice(0, 40);
    persistOpeningSignals();
    renderOpeningCommand();
    showOpeningAlert(command);
  }

  async function toggleOpeningPush() {
    if (!("Notification" in window)) {
      showToast("当前浏览器不支持系统通知，页面内提醒仍会正常显示", "error");
      return;
    }
    if (Notification.permission === "denied") {
      showToast("浏览器通知已被禁用，请在站点权限中重新开启", "error");
      renderOpeningCommand();
      return;
    }
    if (state.openingSignals.notificationsEnabled) {
      state.openingSignals.notificationsEnabled = false;
      persistOpeningSignals();
      renderOpeningCommand();
      showToast("浏览器推送已关闭，页面内提醒继续保留");
      return;
    }
    const permission = await Notification.requestPermission();
    state.openingSignals.notificationsEnabled = permission === "granted";
    persistOpeningSignals();
    renderOpeningCommand();
    if (permission === "granted") {
      showToast("开仓指令推送已开启");
    } else {
      showToast("未获得通知权限，页面内提醒仍会正常显示", "error");
    }
  }

  function openOpeningCommandPanel() {
    el.openingAlert && (el.openingAlert.hidden = true);
    el.openingCommandPanel?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
  }

  function syncAgeText() {
    if (!state.lastSyncAt) return "等待首次同步";
    const seconds = Math.max(
      0,
      Math.floor((Date.now() - state.lastSyncAt) / 1000)
    );
    if (seconds < 5) return `刚刚 · ${state.lastSyncLabel}`;
    if (seconds < 60) return `${seconds} 秒前 · ${state.lastSyncLabel}`;
    return `${Math.floor(seconds / 60)} 分钟前 · ${state.lastSyncLabel}`;
  }

  function updateMobileSyncStatus() {
    if (!el.mobileSyncLabel || !el.mobileSyncDot) return;
    const disconnected = navigator.onLine === false;
    el.mobileSyncDot.className = disconnected
      ? "offline"
      : state.lastSyncAt
        ? "live"
        : "waiting";
    el.mobileSyncLabel.textContent = disconnected
      ? "等待联网"
      : state.lastSyncAt
        ? "实时同步中"
        : "正在同步";
    el.mobileSyncTime.textContent = syncAgeText();
    el.mobileSyncBar?.classList.toggle("offline", disconnected);
  }

  function markDataSynced(label = "行情与策略") {
    state.lastSyncAt = Date.now();
    state.lastSyncLabel = label;
    updateMobileSyncStatus();
  }

  function broadcastSync(scope, detail = {}) {
    syncChannel?.postMessage({
      scope,
      userId: window.AxiomAuth?.user?.id || "",
      at: Date.now(),
      ...detail
    });
  }

  function applyExternalSync(scope) {
    const now = Date.now();
    if (now - Number(externalSyncSeen.get(scope) || 0) < 120) return;
    externalSyncSeen.set(scope, now);

    if (scope === "preferences") {
      state.watchlist = readStoredWatchlist();
      const storedSelected = readBusinessItem(STORAGE_KEYS.selected);
      state.selected =
        storedSelected && state.watchlist.includes(storedSelected)
          ? storedSelected
          : state.watchlist[0];
      const storedSettings = readStoredSettings();
      const localThemeAt = Number(state.settings.themeUpdatedAt) || 0;
      const storedThemeAt = Number(storedSettings.themeUpdatedAt) || 0;
      if (
        localThemeAt > storedThemeAt &&
        state.settings.theme !== storedSettings.theme
      ) {
        // 云同步回执较慢时，保留用户刚刚选择的新主题并重新排队保存。
        storedSettings.theme = state.settings.theme;
        storedSettings.themeUpdatedAt = localThemeAt;
        writeBusinessItem(
          STORAGE_KEYS.settings,
          JSON.stringify(storedSettings)
        );
        window.AxiomCloud?.queueSave("preferences");
      }
      state.settings = storedSettings;
      syncSettingsUI();
      renderWatchlist();
      renderMarketHeader();
      refreshTickers();
      loadCandles({ silent: true });
    } else if (scope === "live") {
      const currentKey = liveSessionKey(state.liveTest);
      state.liveTests = readStoredLiveTests();
      state.liveTest =
        state.liveTests[currentKey] ||
        state.liveTests[`${state.selected}:${state.interval}`] ||
        Object.values(state.liveTests).sort(
          (a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0)
        )[0] ||
        null;
      renderLiveTest();
      renderLiveMonitor();
    } else if (scope === "learning") {
      state.learning = readStoredLearning();
      state.learningModel =
        state.learning.models[learningKey()] || null;
      renderLearningModel();
    } else if (scope === "review") {
      state.reviewTrades = readStoredTrades();
      renderReviewModule();
    } else if (scope === "signals") {
      state.openingSignals = readStoredOpeningSignals();
      renderOpeningCommand();
    } else if (scope === "chart") {
      const key = chartWorkspaceKey();
      const previous = state.chartWorkspaces[key];
      const next = readStoredChartWorkspaces();
      const changed =
        JSON.stringify({
          config: previous?.config,
          drawings: previous?.drawings
        }) !==
        JSON.stringify({
          config: next[key]?.config,
          drawings: next[key]?.drawings
        });
      state.chartWorkspaces = next;
      if (changed) {
        activateChartWorkspace();
        drawChart();
        updateChartLevels();
      }
    }
    markDataSynced("网页数据已同步");
  }

  function applyCloudSync(scope) {
    externalSyncSeen.delete(scope);
    applyExternalSync(scope);
  }

  async function syncAllVisibleData({ manual = false } = {}) {
    if (fullSyncInFlight) return;
    fullSyncInFlight = true;
    el.mobileSyncRefresh?.classList.add("is-refreshing");
    try {
      const tasks = [
        refreshTickers(),
        loadCandles({ silent: true }),
        refreshMarketDepth()
      ];
      if (state.view === "terminal") tasks.push(runMarketScan());
      if (
        Object.values(state.liveTests).some(
          (session) => session.status === "running"
        )
      ) {
        tasks.push(refreshLiveSessions());
      }
      await Promise.allSettled(tasks);
      markDataSynced("全部数据已同步");
      if (manual) showToast("行情、K线、委托、成交与策略数据已同步");
    } finally {
      fullSyncInFlight = false;
      el.mobileSyncRefresh?.classList.remove("is-refreshing");
    }
  }

  async function fetchJsonWithTimeout(url, timeoutMs, signal) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.ok === false) {
        throw new Error(body.error || `行情请求失败（${response.status}）`);
      }
      return body;
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }

  function directSwapSymbol(symbol) {
    return `${symbol.replace(/USDT$/i, "")}-USDT-SWAP`;
  }

  function directTicker(source, raw, symbol) {
    if (source === "OKX Swap") {
      const last = Number(raw.last);
      const open = Number(raw.open24h);
      return {
        symbol,
        price: last,
        change24h: open ? ((last - open) / open) * 100 : 0,
        high24h: Number(raw.high24h),
        low24h: Number(raw.low24h),
        volume24h: Number(raw.vol24h),
        quoteVolume24h: Number(raw.volCcy24h),
        provider: `${source} · 直连`,
        transport: "browser"
      };
    }
    if (source === "Bybit Futures") {
      return {
        symbol,
        price: Number(raw.lastPrice),
        change24h: Number(raw.price24hPcnt) * 100,
        high24h: Number(raw.highPrice24h),
        low24h: Number(raw.lowPrice24h),
        volume24h: Number(raw.volume24h),
        quoteVolume24h: Number(raw.turnover24h),
        provider: `${source} · 直连`,
        transport: "browser"
      };
    }
    return {
      symbol,
      price: Number(raw.lastPrice),
      change24h: Number(raw.priceChangePercent),
      high24h: Number(raw.highPrice),
      low24h: Number(raw.lowPrice),
      volume24h: Number(raw.volume),
      quoteVolume24h: Number(raw.quoteVolume),
      provider: `${source} · 直连`,
      transport: "browser"
    };
  }

  async function directTickerSource(source, symbols, signal) {
    let rows;
    let symbolMap;
    if (source === "Binance Futures") {
      rows = await fetchJsonWithTimeout(
        "https://fapi.binance.com/fapi/v1/ticker/24hr",
        8000,
        signal
      );
      symbolMap = new Map(rows.map((item) => [item.symbol, item]));
    } else if (source === "OKX Swap") {
      const body = await fetchJsonWithTimeout(
        "https://www.okx.com/api/v5/market/tickers?instType=SWAP",
        8000,
        signal
      );
      symbolMap = new Map(
        (body.data || []).map((item) => [item.instId, item])
      );
    } else if (source === "Bybit Futures") {
      const body = await fetchJsonWithTimeout(
        "https://api.bybit.com/v5/market/tickers?category=linear",
        8000,
        signal
      );
      symbolMap = new Map(
        (body.result?.list || []).map((item) => [item.symbol, item])
      );
    } else {
      rows = await fetchJsonWithTimeout(
        "https://api.binance.com/api/v3/ticker/24hr",
        8000,
        signal
      );
      symbolMap = new Map(rows.map((item) => [item.symbol, item]));
    }
    const tickers = symbols.flatMap((symbol) => {
      const raw = symbolMap.get(
        source === "OKX Swap" ? directSwapSymbol(symbol) : symbol
      );
      return raw ? [directTicker(source, raw, symbol)] : [];
    });
    if (tickers.length !== symbols.length) {
      throw new Error(`${source} 返回的数据不完整`);
    }
    return tickers;
  }

  async function directTickers(symbols, signal) {
    const sources = [
      "Binance Futures",
      "OKX Swap",
      "Bybit Futures",
      "Binance Spot"
    ];
    const tickers = await Promise.any(
      sources.map((source) => directTickerSource(source, symbols, signal))
    );
    return { ok: true, tickers };
  }

  async function directCandleSource(source, symbol, interval, limit, signal) {
    if (source === "OKX Swap") {
      const bars = {
        "5m": "5m",
        "15m": "15m",
        "1h": "1H",
        "4h": "4H",
        "1d": "1D",
        "1w": "1W",
        "1M": "1M"
      };
      const body = await fetchJsonWithTimeout(
        `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(
          directSwapSymbol(symbol)
        )}&bar=${bars[interval] || "15m"}&limit=${limit}`,
        8000,
        signal
      );
      const data = (body.data || [])
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
          quoteVolume: Number(row[7])
        }))
        .sort((a, b) => a.time - b.time);
      if (!data.length) throw new Error(`${source} 暂无K线`);
      return {
        ok: true,
        symbol,
        interval,
        provider: `${source} · 直连`,
        transport: "browser",
        data
      };
    }
    if (source === "Bybit Futures") {
      const bars = {
        "5m": "5",
        "15m": "15",
        "1h": "60",
        "4h": "240",
        "1d": "D",
        "1w": "W",
        "1M": "M"
      };
      const body = await fetchJsonWithTimeout(
        `https://api.bybit.com/v5/market/kline?category=linear&symbol=${encodeURIComponent(
          symbol
        )}&interval=${bars[interval] || "15"}&limit=${limit}`,
        8000,
        signal
      );
      const data = (body.result?.list || [])
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
          quoteVolume: Number(row[6])
        }))
        .sort((a, b) => a.time - b.time);
      if (!data.length) throw new Error(`${source} 暂无K线`);
      return {
        ok: true,
        symbol,
        interval,
        provider: `${source} · 直连`,
        transport: "browser",
        data
      };
    }
    const host =
      source === "Binance Spot"
        ? "https://api.binance.com/api/v3/klines"
        : "https://fapi.binance.com/fapi/v1/klines";
    const rows = await fetchJsonWithTimeout(
      `${host}?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`,
      8000,
      signal
    );
    const data = rows.map((row) => ({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      quoteVolume: Number(row[7])
    }));
    if (!data.length) throw new Error(`${source} 暂无K线`);
    return {
      ok: true,
      symbol,
      interval,
      provider: `${source} · 直连`,
      transport: "browser",
      data
    };
  }

  async function directCandles(symbol, interval, limit, signal) {
    return Promise.any(
      [
        "Binance Futures",
        "OKX Swap",
        "Bybit Futures",
        "Binance Spot"
      ].map((source) =>
        directCandleSource(source, symbol, interval, limit, signal)
      )
    );
  }

  function directBookSide(rows) {
    let total = 0;
    return (rows || []).map((row) => {
      const price = Number(row[0]);
      const size = Number(row[1]);
      total += size;
      return { price, size, total };
    });
  }

  async function directOrderBookSource(source, symbol, limit, signal) {
    let asks;
    let bids;
    if (source === "OKX Swap") {
      const body = await fetchJsonWithTimeout(
        `https://www.okx.com/api/v5/market/books?instId=${encodeURIComponent(
          directSwapSymbol(symbol)
        )}&sz=${limit}`,
        8000,
        signal
      );
      const row = body.data?.[0];
      if (!row) throw new Error(`${source} 盘口为空`);
      asks = directBookSide(row.asks);
      bids = directBookSide(row.bids);
    } else if (source === "Bybit Futures") {
      const body = await fetchJsonWithTimeout(
        `https://api.bybit.com/v5/market/orderbook?category=linear&symbol=${encodeURIComponent(
          symbol
        )}&limit=${limit}`,
        8000,
        signal
      );
      asks = directBookSide(body.result?.a);
      bids = directBookSide(body.result?.b);
    } else {
      const host =
        source === "Binance Spot"
          ? "https://api.binance.com/api/v3/depth"
          : "https://fapi.binance.com/fapi/v1/depth";
      const body = await fetchJsonWithTimeout(
        `${host}?symbol=${encodeURIComponent(symbol)}&limit=${limit}`,
        8000,
        signal
      );
      asks = directBookSide(body.asks);
      bids = directBookSide(body.bids);
    }
    if (!asks.length || !bids.length) throw new Error(`${source} 盘口数据不完整`);
    return {
      ok: true,
      symbol,
      provider: `${source} · 直连`,
      transport: "browser",
      asks,
      bids,
      updatedAt: Date.now()
    };
  }

  async function directOrderBook(symbol, limit, signal) {
    return Promise.any(
      [
        "Binance Futures",
        "OKX Swap",
        "Bybit Futures",
        "Binance Spot"
      ].map((source) =>
        directOrderBookSource(source, symbol, limit, signal)
      )
    );
  }

  async function directTradesSource(source, symbol, limit, signal) {
    let trades;
    if (source === "OKX Swap") {
      const body = await fetchJsonWithTimeout(
        `https://www.okx.com/api/v5/market/trades?instId=${encodeURIComponent(
          directSwapSymbol(symbol)
        )}&limit=${limit}`,
        8000,
        signal
      );
      trades = (body.data || []).map((row) => ({
        id: String(row.tradeId),
        time: Number(row.ts),
        price: Number(row.px),
        size: Number(row.sz),
        side: row.side === "buy" ? "buy" : "sell"
      }));
    } else if (source === "Bybit Futures") {
      const body = await fetchJsonWithTimeout(
        `https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${encodeURIComponent(
          symbol
        )}&limit=${limit}`,
        8000,
        signal
      );
      trades = (body.result?.list || []).map((row) => ({
        id: String(row.execId),
        time: Number(row.time),
        price: Number(row.price),
        size: Number(row.size),
        side: row.side === "Buy" ? "buy" : "sell"
      }));
    } else {
      const host =
        source === "Binance Spot"
          ? "https://api.binance.com/api/v3/trades"
          : "https://fapi.binance.com/fapi/v1/trades";
      const rows = await fetchJsonWithTimeout(
        `${host}?symbol=${encodeURIComponent(symbol)}&limit=${limit}`,
        8000,
        signal
      );
      trades = rows.map((row) => ({
        id: String(row.id),
        time: Number(row.time),
        price: Number(row.price),
        size: Number(row.qty),
        side: row.isBuyerMaker ? "sell" : "buy"
      }));
    }
    if (!trades.length) throw new Error(`${source} 成交数据为空`);
    return {
      ok: true,
      symbol,
      provider: `${source} · 直连`,
      transport: "browser",
      trades,
      updatedAt: Date.now()
    };
  }

  async function directRecentTrades(symbol, limit, signal) {
    return Promise.any(
      [
        "Binance Futures",
        "OKX Swap",
        "Bybit Futures",
        "Binance Spot"
      ].map((source) =>
        directTradesSource(source, symbol, limit, signal)
      )
    );
  }

  async function directInstruments(signal) {
    const [exchangeInfo, tickers] = await Promise.all([
      fetchJsonWithTimeout(
        "https://fapi.binance.com/fapi/v1/exchangeInfo",
        10000,
        signal
      ),
      fetchJsonWithTimeout(
        "https://fapi.binance.com/fapi/v1/ticker/24hr",
        10000,
        signal
      )
    ]);
    const tickerMap = new Map(tickers.map((item) => [item.symbol, item]));
    const instruments = (exchangeInfo.symbols || [])
      .filter(
        (item) =>
          item.contractType === "PERPETUAL" &&
          item.quoteAsset === "USDT" &&
          item.status === "TRADING" &&
          tickerMap.has(item.symbol)
      )
      .map((item) => {
        const ticker = tickerMap.get(item.symbol);
        return {
          symbol: item.symbol,
          base: item.baseAsset,
          quote: item.quoteAsset,
          price: Number(ticker.lastPrice),
          change24h: Number(ticker.priceChangePercent),
          quoteVolume24h: Number(ticker.quoteVolume),
          maxLeverage: null
        };
      })
      .sort((a, b) => b.quoteVolume24h - a.quoteVolume24h)
      .slice(0, 350);
    return { ok: true, instruments };
  }

  async function directApiFetch(pathUrl, signal) {
    const requestUrl = new URL(pathUrl, window.location.origin);
    if (requestUrl.pathname === "/api/tickers") {
      const symbols = (requestUrl.searchParams.get("symbols") || "")
        .split(",")
        .filter(Boolean);
      return directTickers(symbols, signal);
    }
    if (requestUrl.pathname === "/api/ticker") {
      const symbol = requestUrl.searchParams.get("symbol");
      const result = await directTickers([symbol], signal);
      const ticker = result.tickers.find((item) => item.symbol === symbol);
      if (!ticker) throw new Error(`未找到 ${symbol} 行情`);
      return { ok: true, ticker };
    }
    if (requestUrl.pathname === "/api/candles") {
      return directCandles(
        requestUrl.searchParams.get("symbol"),
        requestUrl.searchParams.get("interval"),
        requestUrl.searchParams.get("limit"),
        signal
      );
    }
    if (requestUrl.pathname === "/api/orderbook") {
      return directOrderBook(
        requestUrl.searchParams.get("symbol"),
        Number(requestUrl.searchParams.get("limit") || 20),
        signal
      );
    }
    if (requestUrl.pathname === "/api/trades") {
      return directRecentTrades(
        requestUrl.searchParams.get("symbol"),
        Number(requestUrl.searchParams.get("limit") || 30),
        signal
      );
    }
    if (requestUrl.pathname === "/api/instruments") {
      return directInstruments(signal);
    }
    throw new Error("直连行情接口不支持");
  }

  async function apiFetch(url, timeoutMs = 14000) {
    if (!hasLocalApi) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const result = await directApiFetch(url, controller.signal);
        if (
          result.provider?.includes("直连") ||
          result.tickers?.some?.((item) => item.transport === "browser")
        ) {
          setSourceStatus(result.provider || "浏览器直连", "ok");
        }
        return result;
      } catch (error) {
        throw new Error(`行情线路不可用：${error.message || "浏览器直连失败"}`);
      } finally {
        window.clearTimeout(timeout);
        if (!controller.signal.aborted) controller.abort();
      }
    }
    const serverController = new AbortController();
    const directController = new AbortController();
    const serverTimeout = window.setTimeout(
      () => serverController.abort(),
      timeoutMs
    );
    const directTimeout = window.setTimeout(
      () => directController.abort(),
      10000
    );
    const serverRequest = fetchJsonWithTimeout(
      url,
      timeoutMs,
      serverController.signal
    );
    const directRequest = directApiFetch(url, directController.signal);
    try {
      const result = await Promise.any([serverRequest, directRequest]);
      if (result.provider?.includes("直连") || result.tickers?.some?.((item) => item.transport === "browser")) {
        setSourceStatus(result.provider || "浏览器直连", "ok");
      }
      return result;
    } catch (error) {
      const reasons = (error.errors || [])
        .map((item) => item.message)
        .filter(Boolean);
      throw new Error(
        reasons.length
          ? `行情线路不可用：${reasons.slice(-2).join("；")}`
          : "行情线路不可用"
      );
    } finally {
      window.clearTimeout(serverTimeout);
      window.clearTimeout(directTimeout);
      if (!serverController.signal.aborted) serverController.abort();
      if (!directController.signal.aborted) directController.abort();
    }
  }

  function updateClock() {
    el.headerClock.textContent = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(new Date());
    updateOpeningCommandClock();
    updateMobileSyncStatus();
  }

  function setSourceStatus(label, mode = "ok") {
    el.sourceLabel.textContent = label;
    el.sourceStatus.querySelector(".status-dot").className =
      `status-dot${
        mode === "loading"
          ? " loading"
          : mode === "error"
            ? " error"
            : mode === "stale"
              ? " stale"
              : ""
      }`;
  }

  function setChartLoading(loading) {
    el.chartLoading.classList.toggle("hidden", !loading);
    if (loading) el.chartError.classList.add("hidden");
  }

  function updateTickerHistory(ticker) {
    if (!ticker || !Number.isFinite(ticker.price)) return;
    const history = state.priceHistory.get(ticker.symbol) || [];
    const last = history.at(-1);
    if (!last || Math.abs(last - ticker.price) > Number.EPSILON) {
      history.push(ticker.price);
    }
    state.priceHistory.set(ticker.symbol, history.slice(-30));
  }

  function sparklinePath(symbol) {
    const values = state.priceHistory.get(symbol) || [];
    if (values.length < 2) return "M1 11 H34";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    return values
      .map((value, index) => {
        const x = 1 + (index / (values.length - 1)) * 33;
        const y = 2 + ((max - value) / range) * 18;
        return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join(" ");
  }

  function renderWatchlist() {
    const query = el.watchSearch.value.trim().toUpperCase();
    const visible = state.watchlist.filter((symbol) => symbol.includes(query));

    if (!visible.length) {
      el.watchList.innerHTML = `
        <div class="empty-instruments">
          没有匹配的自选。清空筛选或添加新的交易对。
        </div>
      `;
    } else {
      el.watchList.innerHTML = visible
        .map((symbol) => {
          const ticker = state.tickers.get(symbol);
          const change = ticker?.change24h ?? 0;
          const sparkColor =
            change > 0 ? "var(--green)" : change < 0 ? "var(--red)" : "var(--dim)";
          return `
            <div class="watch-item ${symbol === state.selected ? "active" : ""}" data-symbol="${symbol}">
              <button class="watch-main" type="button" data-select-symbol="${symbol}" aria-label="查看 ${symbol}">
                <span class="watch-name">
                  <strong>${coinIconMarkup(baseAsset(symbol), "watch-coin")}${escapeHtml(baseAsset(symbol))}</strong>
                  <small>${navigator.onLine === false ? "等待联网" : "实时行情"}</small>
                </span>
                <span class="watch-price">
                  <strong>${ticker ? formatPrice(ticker.price) : "--"}</strong>
                  <small class="${changeClass(change)}">${ticker ? formatSigned(change) : "--"}</small>
                </span>
                <svg class="watch-spark ${changeClass(change)}" viewBox="0 0 35 22" aria-hidden="true">
                  <path d="${sparklinePath(symbol)}" style="stroke:${sparkColor}"></path>
                </svg>
              </button>
              <button class="remove-watch" type="button" data-remove-symbol="${symbol}" aria-label="从自选移除 ${symbol}" title="移除自选">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"></path></svg>
              </button>
            </div>
          `;
        })
        .join("");
    }

    el.watchCount.textContent = `${state.watchlist.length} 个合约`;
    el.starButton.classList.toggle(
      "active",
      state.watchlist.includes(state.selected)
    );
    el.starButton.setAttribute(
      "aria-label",
      state.watchlist.includes(state.selected) ? "取消自选" : "加入自选"
    );
    el.starButton.title = el.starButton.getAttribute("aria-label");
  }

  function renderMarketHeader() {
    const ticker = state.tickers.get(state.selected);
    const asset = baseAsset(state.selected);
    el.marketTitle.textContent = state.selected;
    el.assetAvatar.innerHTML = coinIconMarkup(asset, "asset-coin");
    el.marketSubtitle.textContent = ticker
      ? `${ticker.provider} · USDT 本位永续`
      : navigator.onLine === false
        ? "等待网络连接"
        : "正在获取实时行情";

    if (ticker) {
      el.marketPrice.textContent = formatPrice(ticker.price);
      el.marketChange.textContent = formatSigned(ticker.change24h);
      el.marketChange.className = `market-change ${toneClass(ticker.change24h)}`;
      el.marketHigh.textContent = formatPrice(ticker.high24h);
      el.marketLow.textContent = formatPrice(ticker.low24h);
      el.marketVolume.textContent = `${formatCompact(ticker.quoteVolume24h)} USDT`;
    } else {
      el.marketPrice.textContent = "--";
      el.marketChange.textContent = "--";
      el.marketChange.className = "market-change neutral";
      el.marketHigh.textContent = "--";
      el.marketLow.textContent = "--";
      el.marketVolume.textContent = "--";
    }

    renderWatchlist();
    updateRiskPanel();
  }

  async function refreshTickers({ manual = false } = {}) {
    if (refreshInFlight) return;
    refreshInFlight = true;
    if (manual) el.refreshButton.classList.add("is-refreshing");
    if (manual || !state.lastSyncAt) setSourceStatus("同步行情中", "loading");

    try {
      if (navigator.onLine === false) {
        throw new Error("网络未连接，无法获取实时行情");
      }
      const params = new URLSearchParams({
        symbols: state.watchlist.join(",")
      });
      const result = await apiFetch(`/api/tickers?${params}`);
      const tickers = result.tickers;

      tickers.forEach((ticker) => {
        state.tickers.set(ticker.symbol, ticker);
        updateTickerHistory(ticker);
      });
      state.lastSyncAt = Date.now();
      markDataSynced("行情快照");
      const provider = tickers[0]?.provider || "公开行情";
      setSourceStatus(`${provider} · 已同步`, "ok");
      renderMarketHeader();
      updateStrategyLabels();
      renderDepthPanel();
      drawChart();
      if (manual) showToast("实时行情与策略已刷新");
    } catch (error) {
      if (state.tickers.size) {
        setSourceStatus("实时行情中断 · 自动重试", "stale");
      } else {
        setSourceStatus("实时行情连接失败", "error");
      }
      if (manual || !state.tickers.size) {
        showToast(error.message, "error");
      }
    } finally {
      refreshInFlight = false;
      el.refreshButton.classList.remove("is-refreshing");
    }
  }

  async function refreshMarketDepth({ manual = false } = {}) {
    const symbol = state.selected;
    const token = ++state.depth.loadToken;
    state.depth.loading = true;
    renderDepthPanel();
    const [bookResult, tradesResult] = await Promise.allSettled([
      apiFetch(
        `/api/orderbook?symbol=${encodeURIComponent(symbol)}&limit=20`
      ),
      apiFetch(
        `/api/trades?symbol=${encodeURIComponent(symbol)}&limit=30`
      )
    ]);
    if (token !== state.depth.loadToken || symbol !== state.selected) return;

    const errors = [];
    if (bookResult.status === "fulfilled") {
      state.depth.asks = bookResult.value.asks || [];
      state.depth.bids = bookResult.value.bids || [];
      state.depth.provider = bookResult.value.provider || state.depth.provider;
      state.depth.updatedAt =
        bookResult.value.updatedAt || state.depth.updatedAt;
    } else {
      errors.push(bookResult.reason?.message || "盘口加载失败");
    }
    if (tradesResult.status === "fulfilled") {
      state.depth.trades = tradesResult.value.trades || [];
      state.depth.provider =
        tradesResult.value.provider || state.depth.provider;
      state.depth.updatedAt =
        tradesResult.value.updatedAt || state.depth.updatedAt;
    } else {
      errors.push(tradesResult.reason?.message || "成交加载失败");
    }
    state.depth.error = errors.length === 2 ? errors.join("；") : null;
    state.depth.loading = false;
    renderDepthPanel();
    if (manual) {
      showToast(
        errors.length ? "部分委托数据暂不可用" : "委托和成交数据已刷新",
        errors.length ? "error" : "info"
      );
    }
  }

  function renderDepthPanel() {
    if (!el.depthAsks || !el.depthBids || !el.depthTrades) return;
    document.querySelectorAll("[data-depth-view]").forEach((button) => {
      const active = button.dataset.depthView === state.depth.view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    el.depthBookView?.classList.toggle("hidden", state.depth.view !== "book");
    el.depthTradesView?.classList.toggle(
      "hidden",
      state.depth.view !== "trades"
    );

    const currentPrice = state.tickers.get(state.selected)?.price;
    const precision =
      state.depth.precision === "auto"
        ? inferDepthPrecision(currentPrice)
        : clampNumber(state.depth.precision, 0.000001, 100, 0.01);
    const aggregatedAsks = aggregateDepthLevels(
      state.depth.asks,
      precision,
      "ask"
    );
    const aggregatedBids = aggregateDepthLevels(
      state.depth.bids,
      precision,
      "bid"
    );
    const bestAsk = aggregatedAsks[0]?.price;
    const bestBid = aggregatedBids[0]?.price;
    const askTotal = aggregatedAsks.at(-1)?.total || 0;
    const bidTotal = aggregatedBids.at(-1)?.total || 0;
    if (el.depthMidPrice) {
      el.depthMidPrice.textContent = formatDepthPrice(currentPrice, precision);
    }
    if (el.depthSpread) {
      const spread =
        Number.isFinite(bestAsk) && Number.isFinite(bestBid)
          ? Math.max(0, bestAsk - bestBid)
          : null;
      el.depthSpread.textContent =
        spread === null
          ? "价差 --"
          : `价差 ${formatDepthPrice(spread, precision)} · ${((spread / bestAsk) * 10000).toFixed(1)} bps`;
    }
    if (el.depthDirection) {
      const latestSide = state.depth.trades[0]?.side;
      el.depthDirection.textContent =
        latestSide === "buy" ? "↑" : latestSide === "sell" ? "↓" : "·";
      el.depthDirection.className =
        latestSide === "buy" ? "up" : latestSide === "sell" ? "down" : "";
    }
    if (el.depthAskTotal) {
      el.depthAskTotal.textContent = formatCompact(askTotal);
    }
    if (el.depthBidTotal) {
      el.depthBidTotal.textContent = formatCompact(bidTotal);
    }
    if (el.depthRatio) {
      el.depthRatio.textContent = askTotal
        ? `${(bidTotal / askTotal).toFixed(2)} : 1`
        : "--";
    }
    if (el.depthSource) {
      el.depthSource.textContent = state.depth.provider || "等待盘口";
    }

    const visibleRows = 10;
    const asks = aggregatedAsks.slice(0, visibleRows).reverse();
    const bids = aggregatedBids.slice(0, visibleRows);
    const maxTotal = Math.max(
      0,
      ...asks.map((row) => row.total),
      ...bids.map((row) => row.total)
    );
    const depthRows = (rows, side) =>
      rows
        .map(
          (row) => `
            <div class="depth-row ${side}${row.price === (side === "ask" ? bestAsk : bestBid) ? " best" : ""}" style="--depth-width:${maxTotal ? Math.min(100, (row.total / maxTotal) * 100) : 0}%">
              <span>${formatDepthPrice(row.price, precision)}</span>
              <span>${formatCompact(row.size)}</span>
              <span>${formatCompact(row.total)}</span>
            </div>
          `
        )
        .join("");
    el.depthAsks.innerHTML =
      depthRows(asks, "ask") ||
      '<div class="depth-empty">等待卖盘数据</div>';
    el.depthBids.innerHTML =
      depthRows(bids, "bid") ||
      '<div class="depth-empty">等待买盘数据</div>';

    if (el.depthTrades) {
      el.depthTrades.innerHTML = state.depth.trades.length
        ? state.depth.trades
            .slice(0, 24)
            .map(
              (trade) => `
                <div class="depth-row trade ${trade.side}">
                  <span>${formatTradeTime(trade.time)}</span>
                  <span>${formatPrice(trade.price)}</span>
                  <span>${formatCompact(trade.size)}</span>
                </div>
              `
            )
            .join("")
        : '<div class="depth-empty">等待最新成交</div>';
    }

    if (el.depthFoot) {
      const updatedAt = state.depth.updatedAt
        ? new Date(state.depth.updatedAt).toLocaleTimeString("zh-CN", {
            hour12: false
          })
        : "--";
      el.depthFoot.textContent = state.depth.error
        ? state.depth.error
        : state.depth.loading
          ? "正在同步市场委托"
          : `公开市场盘口 · ${updatedAt} 更新`;
    }
  }

  function formatTradeTime(timestamp) {
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return "--";
    return date.toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
  }

  function aggregateDepthLevels(rows, precision, side) {
    const buckets = new Map();
    (rows || []).forEach((row) => {
      const price = Math.round(row.price / precision) * precision;
      buckets.set(price, (buckets.get(price) || 0) + row.size);
    });
    const levels = [...buckets.entries()]
      .map(([price, size]) => ({ price, size }))
      .sort((a, b) => (side === "ask" ? a.price - b.price : b.price - a.price));
    let total = 0;
    return levels.map((level) => {
      total += level.size;
      return { ...level, total };
    });
  }

  function inferDepthPrecision(price) {
    const value = Number(price);
    if (!Number.isFinite(value) || value <= 0) return 0.01;
    if (value >= 100) return 0.01;
    if (value >= 1) return 0.001;
    if (value >= 0.1) return 0.0001;
    if (value >= 0.01) return 0.00001;
    return 0.000001;
  }

  function formatDepthPrice(value, precision) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "--";
    const digits = Math.max(
      0,
      Math.min(8, Math.ceil(-Math.log10(Math.max(precision, 0.00000001))))
    );
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(number);
  }

  async function loadCandles({ silent = false } = {}) {
    const token = ++state.loadToken;
    if (!silent) setChartLoading(true);

    try {
      if (navigator.onLine === false) {
        throw new Error("网络未连接，无法获取实时K线");
      }
      const result = await apiFetch(
        `/api/candles?symbol=${encodeURIComponent(state.selected)}&interval=${state.interval}&limit=180`
      );

      if (token !== state.loadToken) return;
      const previousLength = state.candles.length;
      const previousStart = state.chartStart;
      const previousCount = state.chartCount;
      const wasAtRight =
        previousLength > 0 &&
        previousStart + previousCount >= previousLength - 1;
      state.candles = result.data || [];
      state.hoverIndex = null;
      el.chartError.classList.add("hidden");
      if (!state.candles.length) throw new Error("该交易对暂无K线数据");
      const totalCandles = state.candles.length;
      state.chartCount = previousCount
        ? Math.min(previousCount, totalCandles)
        : totalCandles;
      state.chartStart = wasAtRight
        ? Math.max(0, totalCandles - state.chartCount)
        : clamp(previousStart, 0, totalCandles - state.chartCount);
      updateChartZoomUI();

      const provider = result.provider || "公开行情";
      const lastCandle = state.candles.at(-1);
      el.chartMeta.textContent = `${provider} · ${state.candles.length} 根K线 · ${state.interval}`;
      el.chartLag.textContent = "行情 5s · K线 10s";

      if (!state.tickers.has(state.selected) && lastCandle) {
        state.tickers.set(state.selected, {
          symbol: state.selected,
          price: lastCandle.close,
          change24h:
            ((lastCandle.close - state.candles[0].close) /
              state.candles[0].close) *
            100,
          high24h: Math.max(...state.candles.map((item) => item.high)),
          low24h: Math.min(...state.candles.map((item) => item.low)),
          quoteVolume24h: state.candles.reduce(
            (sum, item) => sum + item.quoteVolume,
            0
          ),
          provider
        });
      }

      runStrategy();
      renderMarketHeader();
      drawChart();
      updateChartLevels();
      if (state.view === "research") {
        if (state.researchPanel === "live") {
          renderResearchHeader();
        } else {
          runResearchBacktest({ quiet: true });
        }
      }
      if (state.liveTest?.status === "running") {
        updateLiveTestFromCandles();
      }
      if (state.learning.enabled) {
        updateLearningMonitor();
      }
      markDataSynced("K线与策略");
    } catch (error) {
      if (token !== state.loadToken) return;
      if (state.candles.length && silent) {
        setSourceStatus("K线更新延迟", "stale");
      } else {
        el.chartError.classList.remove("hidden");
        el.chartErrorText.textContent = error.message;
        setSourceStatus("K线加载失败", "error");
      }
    } finally {
      if (token === state.loadToken && !silent) setChartLoading(false);
    }
  }

  function emaSeries(values, period) {
    if (!values.length) return [];
    const multiplier = 2 / (period + 1);
    const result = [values[0]];
    for (let index = 1; index < values.length; index += 1) {
      result.push(
        values[index] * multiplier + result[index - 1] * (1 - multiplier)
      );
    }
    return result;
  }

  function rsiSeries(values, period = 14) {
    if (values.length <= period) return [];
    let gain = 0;
    let loss = 0;
    for (let index = 1; index <= period; index += 1) {
      const delta = values[index] - values[index - 1];
      gain += Math.max(0, delta);
      loss += Math.max(0, -delta);
    }
    gain /= period;
    loss /= period;
    const result = new Array(period).fill(50);
    result.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
    for (let index = period + 1; index < values.length; index += 1) {
      const delta = values[index] - values[index - 1];
      gain = (gain * (period - 1) + Math.max(0, delta)) / period;
      loss = (loss * (period - 1) + Math.max(0, -delta)) / period;
      result.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
    }
    return result;
  }

  function atrSeries(candles, period = 14) {
    if (candles.length <= period) return [];
    const trueRanges = candles.map((candle, index) => {
      if (index === 0) return candle.high - candle.low;
      const previousClose = candles[index - 1].close;
      return Math.max(
        candle.high - candle.low,
        Math.abs(candle.high - previousClose),
        Math.abs(candle.low - previousClose)
      );
    });
    let atr =
      trueRanges.slice(1, period + 1).reduce((sum, value) => sum + value, 0) /
      period;
    const result = new Array(period).fill(atr);
    result.push(atr);
    for (let index = period + 1; index < candles.length; index += 1) {
      atr = (atr * (period - 1) + trueRanges[index]) / period;
      result.push(atr);
    }
    return result;
  }

  function macdSeries(values) {
    const fast = emaSeries(values, 12);
    const slow = emaSeries(values, 26);
    const line = values.map((_, index) => fast[index] - slow[index]);
    const signal = emaSeries(line, 9);
    const histogram = line.map((value, index) => value - signal[index]);
    return { line, signal, histogram };
  }

  function macdSeriesWithParams(values, fastPeriod, slowPeriod, signalPeriod) {
    const fast = emaSeries(values, fastPeriod);
    const slow = emaSeries(values, slowPeriod);
    const line = values.map((_, index) => fast[index] - slow[index]);
    const signal = emaSeries(line, signalPeriod);
    const histogram = line.map((value, index) => value - signal[index]);
    return { line, signal, histogram };
  }

  function parabolicSarSeries(candles, start = 0.02, step = 0.02, max = 0.2) {
    if (!candles.length) return [];
    let rising = candles[0].close >= candles[0].open;
    let acceleration = start;
    let extreme = rising ? candles[0].high : candles[0].low;
    let sar = rising ? candles[0].low : candles[0].high;
    const result = [{ value: sar, rising }];
    for (let index = 1; index < candles.length; index += 1) {
      sar += acceleration * (extreme - sar);
      if (rising) {
        sar = Math.min(sar, candles[index - 1].low);
        if (index > 1) sar = Math.min(sar, candles[index - 2].low);
        if (candles[index].low < sar) {
          rising = false;
          sar = extreme;
          extreme = candles[index].low;
          acceleration = start;
        } else if (candles[index].high > extreme) {
          extreme = candles[index].high;
          acceleration = Math.min(max, acceleration + step);
        }
      } else {
        sar = Math.max(sar, candles[index - 1].high);
        if (index > 1) sar = Math.max(sar, candles[index - 2].high);
        if (candles[index].high > sar) {
          rising = true;
          sar = extreme;
          extreme = candles[index].high;
          acceleration = start;
        } else if (candles[index].low < extreme) {
          extreme = candles[index].low;
          acceleration = Math.min(max, acceleration + step);
        }
      }
      result.push({ value: sar, rising });
    }
    return result;
  }

  function supertrendSeries(candles, period = 10, multiplier = 3) {
    if (candles.length <= period) return [];
    const atr = atrSeries(candles, period);
    const result = [];
    let previousUpper = null;
    let previousLower = null;
    let previousClose = null;
    let rising = true;
    candles.forEach((candle, index) => {
      const mid = (candle.high + candle.low) / 2;
      const currentAtr = atr[index] || (candle.high - candle.low);
      const basicUpper = mid + multiplier * currentAtr;
      const basicLower = mid - multiplier * currentAtr;
      const finalUpper =
        previousUpper === null ||
        basicUpper < previousUpper ||
        (previousClose !== null && previousClose > previousUpper)
          ? basicUpper
          : previousUpper;
      const finalLower =
        previousLower === null ||
        basicLower > previousLower ||
        (previousClose !== null && previousClose < previousLower)
          ? basicLower
          : previousLower;
      if (previousClose !== null) {
        if (rising && candle.close < finalLower) rising = false;
        else if (!rising && candle.close > finalUpper) rising = true;
      }
      result.push({
        value: rising ? finalLower : finalUpper,
        rising
      });
      previousUpper = finalUpper;
      previousLower = finalLower;
      previousClose = candle.close;
    });
    return result;
  }

  function donchianSeries(candles, period = 20) {
    const result = [];
    for (let index = 0; index < candles.length; index += 1) {
      if (index < period - 1) {
        result.push(null);
        continue;
      }
      const window = candles.slice(index - period + 1, index + 1);
      const upper = Math.max(...window.map((item) => item.high));
      const lower = Math.min(...window.map((item) => item.low));
      result.push({ upper, lower, middle: (upper + lower) / 2 });
    }
    return result;
  }

  function kdjSeries(candles, period = 9, kSmooth = 3, dSmooth = 3) {
    const result = [];
    let previousK = 50;
    let previousD = 50;
    candles.forEach((candle, index) => {
      if (index < period - 1) {
        result.push(null);
        return;
      }
      const window = candles.slice(index - period + 1, index + 1);
      const highest = Math.max(...window.map((item) => item.high));
      const lowest = Math.min(...window.map((item) => item.low));
      const rsv =
        highest === lowest
          ? 50
          : ((candle.close - lowest) / (highest - lowest)) * 100;
      const k =
        ((Math.max(1, kSmooth) - 1) * previousK + rsv) /
        Math.max(1, kSmooth);
      const d =
        ((Math.max(1, dSmooth) - 1) * previousD + k) /
        Math.max(1, dSmooth);
      const j = 3 * k - 2 * d;
      result.push({ k, d, j });
      previousK = k;
      previousD = d;
    });
    return result;
  }

  function automaticSupportResistance(candles, config) {
    const windowSize = Math.max(1, Math.round(config.pivotWindow || 2));
    const maxLevels = Math.max(1, Math.round(config.maxLevels || 3));
    const source = candles.slice(-120);
    if (source.length < windowSize * 2 + 3) {
      return { supports: [], resistances: [] };
    }
    const atr = atrSeries(candles, 14).at(-1) || source.at(-1).close * 0.01;
    const tolerance = Math.max(0.0000001, atr * (config.clusterAtr || 0.35));
    const pivots = [];
    for (let index = windowSize; index < source.length - windowSize; index += 1) {
      const candle = source[index];
      const neighbors = [
        ...source.slice(index - windowSize, index),
        ...source.slice(index + 1, index + windowSize + 1)
      ];
      const isHigh = neighbors.every((item) => candle.high >= item.high);
      const isLow = neighbors.every((item) => candle.low <= item.low);
      if (isHigh) pivots.push(candle.high);
      if (isLow) pivots.push(candle.low);
    }
    const clusters = [];
    pivots.forEach((price) => {
      const match = clusters.find(
        (cluster) => Math.abs(cluster.price - price) <= tolerance
      );
      if (match) {
        match.price =
          (match.price * match.touches + price) / (match.touches + 1);
        match.touches += 1;
      } else {
        clusters.push({ price, touches: 1 });
      }
    });
    const latestPrice = source.at(-1).close;
    const ranked = clusters.sort(
      (a, b) =>
        b.touches - a.touches ||
        Math.abs(a.price - latestPrice) - Math.abs(b.price - latestPrice)
    );
    return {
      supports: ranked
        .filter((level) => level.price < latestPrice)
        .slice(0, maxLevels),
      resistances: ranked
        .filter((level) => level.price > latestPrice)
        .slice(0, maxLevels)
    };
  }

  function calculateStrategySnapshot(candles) {
    if (candles.length < 60) return null;
    const closes = candles.map((item) => item.close);
    const volumes = candles.map((item) => item.volume);
    const ema9 = emaSeries(closes, 9);
    const ema21 = emaSeries(closes, 21);
    const ema55 = emaSeries(closes, 55);
    const rsi = rsiSeries(closes, 14);
    const atr = atrSeries(candles, 14);
    const macd = macdSeries(closes);
    const index = closes.length - 1;
    const price = closes[index];
    const currentAtr = atr[index] || price * 0.008;
    const currentRsi = rsi[index] || 50;
    const currentHistogram = macd.histogram[index] || 0;
    const averageVolume =
      volumes.slice(-21, -1).reduce((sum, value) => sum + value, 0) / 20;
    const volumeRatio = averageVolume ? volumes[index] / averageVolume : 1;
    const trendGap = (ema9[index] - ema21[index]) / Math.max(currentAtr, 1e-9);
    const macdGap = currentHistogram / Math.max(currentAtr, 1e-9);

    let score = 0;
    score += clamp(trendGap * 12, -18, 18);
    score += price > ema55[index] ? 8 : -8;
    score += clamp(macdGap * 34, -15, 15);
    score += currentRsi >= 55 ? 6 : currentRsi <= 45 ? -6 : 0;
    score += currentRsi > 73 ? -6 : currentRsi < 27 ? 6 : 0;
    score +=
      clamp((volumeRatio - 1) * 5, -4, 6) * Math.sign(trendGap || 1);
    score += price > candles[index].open ? 3 : -3;
    score = Math.round(clamp(score, -45, 45));

    let direction = "wait";
    if (score >= 10) direction = "long";
    if (score <= -10) direction = "short";
    const confidence = Math.round(52 + Math.min(39, Math.abs(score) * 0.9));
    const extendedLong = price > ema21[index] + currentAtr * 0.8;
    const extendedShort = price < ema21[index] - currentAtr * 0.8;
    let entry = price;
    if (direction === "long") {
      entry = extendedLong ? ema21[index] + currentAtr * 0.15 : price;
    } else if (direction === "short") {
      entry = extendedShort ? ema21[index] - currentAtr * 0.15 : price;
    }
    const stopDistance = currentAtr * 1.35;
    const takeDistance = currentAtr * 2.35;
    const stop =
      direction === "short" ? entry + stopDistance : entry - stopDistance;
    const take =
      direction === "short" ? entry - takeDistance : entry + takeDistance;

    const rsiText =
      currentRsi >= 70
        ? "超买"
        : currentRsi <= 30
          ? "超卖"
          : currentRsi >= 55
            ? "偏强"
            : currentRsi <= 45
              ? "偏弱"
              : "中性";
    const trendText =
      trendGap > 0.12
        ? "短均线上穿"
        : trendGap < -0.12
          ? "短均线下穿"
          : "均线粘合";
    const macdText =
      currentHistogram > 0
        ? "动能转正"
        : currentHistogram < 0
          ? "动能转负"
          : "动能持平";
    const volumeText =
      volumeRatio >= 1.25
        ? "放量"
        : volumeRatio <= 0.75
          ? "缩量"
          : "量能正常";
    let thesis;
    if (direction === "long") {
      thesis = `${trendText}，${macdText}，结构偏多。${extendedLong ? "价格已偏离均线，等待回踩理想入场区，避免追高。" : "可在结构止损上方观察顺势机会。"}`;
    } else if (direction === "short") {
      thesis = `${trendText}，${macdText}，结构偏空。${extendedShort ? "价格已远离均线，等待反弹后再评估，避免追空。" : "可在结构止损下方观察顺势机会。"}`;
    } else {
      thesis =
        "均线与动能证据分化，当前信号分不足。保持观察，等待下一次量价共振。";
    }

    return {
      direction,
      score,
      confidence,
      thesis,
      entry,
      stop,
      take,
      riskReward: stopDistance ? takeDistance / stopDistance : 0,
      ema9: ema9[index],
      ema21: ema21[index],
      ema55: ema55[index],
      rsi: currentRsi,
      atr: currentAtr,
      macd: currentHistogram,
      volumeRatio,
      evidenceText: `${trendText} · RSI ${currentRsi.toFixed(1)} · ${macdText} · ${volumeText}`
    };
  }

  function runStrategy() {
    if (state.candles.length < 60) {
      state.strategy = null;
      return;
    }
    const candles = state.candles;
    const closes = candles.map((item) => item.close);
    const volumes = candles.map((item) => item.volume);
    const ema9 = emaSeries(closes, 9);
    const ema21 = emaSeries(closes, 21);
    const ema55 = emaSeries(closes, 55);
    const rsi = rsiSeries(closes, 14);
    const atr = atrSeries(candles, 14);
    const macd = macdSeries(closes);
    const index = closes.length - 1;
    const price = closes[index];
    const currentAtr = atr[index] || price * 0.008;
    const currentRsi = rsi[index] || 50;
    const currentHistogram = macd.histogram[index] || 0;
    const averageVolume =
      volumes.slice(-21, -1).reduce((sum, value) => sum + value, 0) / 20;
    const volumeRatio = averageVolume ? volumes[index] / averageVolume : 1;
    const trendGap = (ema9[index] - ema21[index]) / Math.max(currentAtr, 1e-9);
    const macdGap = currentHistogram / Math.max(currentAtr, 1e-9);

    let score = 0;
    score += clamp(trendGap * 12, -18, 18);
    score += price > ema55[index] ? 8 : -8;
    score += clamp(macdGap * 34, -15, 15);
    score += currentRsi >= 55 ? 6 : currentRsi <= 45 ? -6 : 0;
    score += currentRsi > 73 ? -6 : currentRsi < 27 ? 6 : 0;
    score += clamp((volumeRatio - 1) * 5, -4, 6) * Math.sign(trendGap || 1);
    score += price > candles[index].open ? 3 : -3;
    score = Math.round(clamp(score, -45, 45));

    let direction = "wait";
    if (score >= 10) direction = "long";
    if (score <= -10) direction = "short";
    const confidence = Math.round(52 + Math.min(39, Math.abs(score) * 0.9));

    const extendedLong = price > ema21[index] + currentAtr * 0.8;
    const extendedShort = price < ema21[index] - currentAtr * 0.8;
    let entry = price;
    if (direction === "long") {
      entry = extendedLong ? ema21[index] + currentAtr * 0.15 : price;
    } else if (direction === "short") {
      entry = extendedShort ? ema21[index] - currentAtr * 0.15 : price;
    }

    const stopDistance = currentAtr * 1.35;
    const takeDistance = currentAtr * 2.35;
    const strategyStop =
      direction === "short" ? entry + stopDistance : entry - stopDistance;
    const strategyTake =
      direction === "short" ? entry - takeDistance : entry + takeDistance;
    const riskReward = stopDistance ? takeDistance / stopDistance : 0;

    const rsiText =
      currentRsi >= 70
        ? "超买"
        : currentRsi <= 30
          ? "超卖"
          : currentRsi >= 55
            ? "偏强"
            : currentRsi <= 45
              ? "偏弱"
              : "中性";
    const trendText =
      trendGap > 0.12
        ? "短均线上穿"
        : trendGap < -0.12
          ? "短均线下穿"
          : "均线粘合";
    const macdText =
      currentHistogram > 0
        ? "动能转正"
        : currentHistogram < 0
          ? "动能转负"
          : "动能持平";
    const volumeText =
      volumeRatio >= 1.25
        ? "放量"
        : volumeRatio <= 0.75
          ? "缩量"
          : "量能正常";

    let thesis;
    if (direction === "long") {
      thesis = `${trendText}，${macdText}，结构偏多。${extendedLong ? "价格已偏离均线，等待回踩理想入场区，避免追高。" : "可在结构止损上方观察顺势机会。"}`;
    } else if (direction === "short") {
      thesis = `${trendText}，${macdText}，结构偏空。${extendedShort ? "价格已远离均线，等待反弹后再评估，避免追空。" : "可在结构止损下方观察顺势机会。"}`;
    } else {
      thesis =
        "均线与动能证据分化，当前信号分不足。保持观察，等待下一次量价共振。";
    }

    const evidence = [
      {
        label: `EMA 9 ${trendGap >= 0 ? "位于" : "低于"} EMA 21`,
        value: `${trendGap >= 0 ? "+" : ""}${trendGap.toFixed(2)} ATR`,
        tone: trendGap >= 0 ? "positive" : "negative"
      },
      {
        label: `RSI 14 · ${rsiText}`,
        value: currentRsi.toFixed(1),
        tone:
          currentRsi > 70
            ? "negative"
            : currentRsi < 30
              ? "negative"
              : currentRsi >= 50
                ? "positive"
                : "muted"
      },
      {
        label: `MACD · ${macdText}`,
        value: currentHistogram.toFixed(Math.abs(currentHistogram) < 1 ? 4 : 2),
        tone: currentHistogram >= 0 ? "positive" : "negative"
      },
      {
        label: `成交量 · ${volumeText}`,
        value: `${volumeRatio.toFixed(2)}×`,
        tone: volumeRatio >= 1.15 ? "positive" : "muted"
      }
    ];

    state.strategy = {
      direction,
      score,
      confidence,
      thesis,
      entry,
      stop: strategyStop,
      take: strategyTake,
      riskReward,
      ema9: ema9[index],
      ema21: ema21[index],
      ema55: ema55[index],
      rsi: currentRsi,
      atr: currentAtr,
      macd: currentHistogram,
      volumeRatio,
      evidence
    };

    renderStrategy();
    updateRiskPanel();
    const latestCandle = state.candles.at(-1);
    processOpeningSignal({
      symbol: state.selected,
      interval: state.interval,
      direction,
      score,
      confidence,
      entry,
      stop: strategyStop,
      take: strategyTake,
      price: latestCandle?.close,
      candleTime: latestCandle?.time
    });
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function signalIcon(direction) {
    if (direction === "long") {
      return '<path d="M16 25V7M8 15l8-8 8 8"/>';
    }
    if (direction === "short") {
      return '<path d="M16 7v18M8 17l8 8 8-8"/>';
    }
    return '<path d="M7 16h18M16 10l6 6-6 6"/>';
  }

  function renderStrategy() {
    const strategy = state.strategy;
    if (!strategy) return;
    const directionText = {
      long: "偏多 · 顺势观察",
      short: "偏空 · 顺势观察",
      wait: "等待确认"
    }[strategy.direction];
    const shortDirection = strategy.direction === "short";
    const entryHint =
      strategy.direction === "wait"
        ? "信号不足，不主动入场"
        : strategy.entry !== state.candles.at(-1).close
          ? "等待价格回到入场区"
          : "当前价附近可观察";

    el.signalEmblem.className = `signal-emblem ${strategy.direction}`;
    el.signalEmblem.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${signalIcon(strategy.direction)}</svg>`;
    el.signalDirection.textContent = directionText;
    el.signalConfidence.textContent = `${strategy.confidence}% 置信度`;
    el.strategyThesis.textContent = strategy.thesis;
    el.strategyScore.textContent = `${strategy.score >= 0 ? "+" : ""}${strategy.score}`;
    el.entryPrice.textContent = formatPrice(strategy.entry);
    el.entryHint.textContent = entryHint;
    el.strategyStop.textContent = formatPrice(strategy.stop);
    el.strategyStopHint.textContent = `结构止损 · ${((Math.abs(strategy.entry - strategy.stop) / strategy.entry) * 100).toFixed(2)}%`;
    el.strategyTake.textContent = formatPrice(strategy.take);
    el.strategyTakeHint.textContent = `盈亏比 ${strategy.riskReward.toFixed(2)}`;

    const arcLength = 2 * Math.PI * 34;
    const progress = clamp(Math.abs(strategy.score) / 45, 0.06, 1);
    el.scoreArc.style.strokeDasharray = `${arcLength}`;
    el.scoreArc.style.strokeDashoffset = `${arcLength * (1 - progress)}`;
    el.scoreArc.style.stroke =
      strategy.direction === "long"
        ? "var(--green)"
        : strategy.direction === "short"
          ? "var(--red)"
          : "var(--amber)";

    el.evidenceList.innerHTML = strategy.evidence
      .map(
        (item) => `
          <div class="evidence-row">
            <span class="evidence-icon ${item.tone}"></span>
            <span>${escapeHtml(item.label)}</span>
            <b>${escapeHtml(item.value)}</b>
          </div>
        `
      )
      .join("");

    updateIndicators();
    updateChartLevels();
    updateRiskPanel();
  }

  function updateIndicators() {
    const strategy = state.strategy;
    if (!strategy) return;
    el.rsiValue.textContent = strategy.rsi.toFixed(1);
    el.rsiLabel.textContent =
      strategy.rsi >= 70
        ? "超买区"
        : strategy.rsi <= 30
          ? "超卖区"
          : strategy.rsi >= 55
            ? "动能偏强"
            : strategy.rsi <= 45
              ? "动能偏弱"
              : "中性区";
    el.rsiMarker.style.left = `${clamp(strategy.rsi, 2, 98)}%`;

    el.atrValue.textContent = formatPrice(strategy.atr);
    el.atrLabel.textContent = `${((strategy.atr / (state.candles.at(-1)?.close || 1)) * 100).toFixed(2)}% 波幅`;
    const atrPosition = clamp(
      (strategy.atr / (state.candles.at(-1)?.close || 1)) * 8000,
      4,
      96
    );
    el.atrMarker.style.left = `${atrPosition}%`;

    el.macdValue.textContent = `${strategy.macd >= 0 ? "+" : ""}${strategy.macd.toFixed(
      Math.abs(strategy.macd) < 1 ? 4 : 2
    )}`;
    el.macdLabel.textContent =
      strategy.macd > 0 ? "多头动能" : strategy.macd < 0 ? "空头动能" : "动能收敛";
    el.macdMarker.style.left = `${clamp(50 + strategy.macd * 20, 4, 96)}%`;

    el.indicatorNote.textContent =
      strategy.direction === "wait"
        ? "指标之间未形成一致方向，当前更适合观察而非开仓。"
        : `量能为近期均值的 ${strategy.volumeRatio.toFixed(2)} 倍，需等待下一根K线确认。`;
  }

  function updateStrategyLabels() {
    const ticker = state.tickers.get(state.selected);
    if (!ticker) return;
    el.marketPrice.textContent = formatPrice(ticker.price);
    updateRiskPanel();
  }

  function calculateRisk() {
    const strategy = state.strategy;
    const ticker = state.tickers.get(state.selected);
    const price = ticker?.price || state.candles.at(-1)?.close;
    if (!price || !strategy) return null;

    const referenceChange = Number(ticker?.change24h) || 0;
    const direction =
      strategy.direction === "short"
        ? "short"
        : strategy.direction === "long"
          ? "long"
          : referenceChange < 0
            ? "short"
            : "long";
    const leverage = clampNumber(state.settings.leverage, 1, 500, 200);
    const accountEquity = clampNumber(
      state.settings.accountEquity,
      10,
      10000000,
      300
    );
    const capital = clampNumber(state.settings.capital, 10, 10000000, 30);
    const directionFactor = direction === "long" ? 1 : -1;
    const useDynamicStop = state.settings.stopMode === "dynamic";
    const dynamicStopPrice =
      strategy.direction === "wait"
        ? price - directionFactor * strategy.atr * 1.35
        : strategy.stop;
    const dynamicTakePrice =
      strategy.direction === "wait"
        ? price + directionFactor * strategy.atr * 2.35
        : strategy.take;
    const stopMovePct = useDynamicStop
      ? (Math.abs(price - dynamicStopPrice) / price) * 100
      : state.settings.stopRoi / leverage;
    const takeMovePct = useDynamicStop
      ? (Math.abs(dynamicTakePrice - price) / price) * 100
      : state.settings.takeRoi / leverage;
    const maintenanceMarginPct = 0.4;
    const notional = capital * leverage;
    const maintenanceMargin = notional * (maintenanceMarginPct / 100);
    const estimatedRoundTripFees = notional * 0.001;
    const lossBuffer =
      state.settings.marginMode === "cross"
        ? accountEquity - maintenanceMargin - estimatedRoundTripFees
        : capital - maintenanceMargin - estimatedRoundTripFees;
    const liquidationDistancePct = Math.max(
      0.02,
      (Math.max(0, lossBuffer) / notional) * 100
    );
    const stopPrice = useDynamicStop
      ? dynamicStopPrice
      : price * (1 - directionFactor * (stopMovePct / 100));
    const takePrice = useDynamicStop
      ? dynamicTakePrice
      : price * (1 + directionFactor * (takeMovePct / 100));
    const liquidationPrice =
      price * (1 - directionFactor * (liquidationDistancePct / 100));
    const riskRatio = stopMovePct / liquidationDistancePct;
    const stopLossAmount = notional * (stopMovePct / 100);
    const takeProfitAmount = notional * (takeMovePct / 100);
    const accountRiskPct = (stopLossAmount / accountEquity) * 100;
    const marginUsagePct = (capital / accountEquity) * 100;

    return {
      direction,
      price,
      leverage,
      accountEquity,
      capital,
      notional,
      stopMovePct,
      takeMovePct,
      liquidationDistancePct,
      maintenanceMargin,
      estimatedRoundTripFees,
      stopLossAmount,
      takeProfitAmount,
      accountRiskPct,
      marginUsagePct,
      stopPrice,
      takePrice,
      liquidationPrice,
      riskRatio,
      gate:
        riskRatio >= 0.95 || marginUsagePct >= 100
          ? "critical"
          : riskRatio >= 0.7 || accountRiskPct > 5
            ? "warning"
            : "safe"
    };
  }

  function updateRiskPanel() {
    const risk = calculateRisk();
    const modeText = state.settings.marginMode === "cross" ? "全仓" : "逐仓";
    el.modeBadge.textContent =
      `${modeText} · ${formatCompact(state.settings.capital)}/${formatCompact(
        state.settings.accountEquity
      )}U`;

    if (!risk) {
      el.riskGateTitle.textContent = "等待行情";
      el.riskGateBrief.textContent = "暂时无法计算强平边界";
      el.riskGateMessage.textContent = "行情载入后会按当前策略方向换算止损与止盈价格。";
      return;
    }

    const directionText = risk.direction === "long" ? "多单" : "空单";
    el.positionSummary.textContent =
      `账户 ${formatCompact(risk.accountEquity)}U，单笔保证金 ${formatCompact(
        risk.capital
      )}U（占 ${risk.marginUsagePct.toFixed(1)}%）。${
        state.settings.stopMode === "dynamic" ? "止损采用引擎 ATR 结构位" : "止损采用固定 ROI"
      }；${modeText}强平按单仓位、无其他持仓估算。`;
    el.riskGate.className = `risk-gate ${risk.gate}`;
    el.riskRatio.textContent = `${risk.riskRatio.toFixed(1)}× 强平距离`;
    el.notionalValue.textContent = `${formatCompact(risk.notional)} USDT`;
    el.marginUsage.textContent =
      `${formatCompact(risk.capital)}U · ${risk.marginUsagePct.toFixed(1)}%`;
    el.maxLossValue.textContent =
      `${formatCompact(risk.stopLossAmount)}U · ${risk.accountRiskPct.toFixed(1)}%`;
    el.maxTakeValue.textContent =
      `${formatCompact(risk.takeProfitAmount)}U · ${(
        (risk.takeProfitAmount / risk.accountEquity) *
        100
      ).toFixed(1)}%`;
    el.liquidationPrice.textContent = formatPrice(risk.liquidationPrice);
    el.parameterStopPrice.textContent = formatPrice(risk.stopPrice);
    el.parameterTakePrice.textContent = formatPrice(risk.takePrice);
    el.liquidationPrice.title =
      "按维持保证金率 0.4%、双边手续费 0.1% 和单仓位近似估算";
    el.riskRatio.title = "参数止损距离 ÷ 估算强平距离";

    const stopPosition = clamp(
      8 + (risk.stopMovePct / Math.max(risk.takeMovePct, 0.001)) * 25,
      8,
      42
    );
    const liquidationPosition = clamp(
      8 + (risk.liquidationDistancePct / Math.max(risk.takeMovePct, 0.001)) * 25,
      7,
      38
    );
    el.rulerStop.style.left = `${stopPosition}%`;
    el.rulerLiquidation.style.left = `${liquidationPosition}%`;
    el.rulerEntry.style.left = "55%";
    el.rulerTake.style.right = "8%";

    if (risk.gate === "critical") {
      el.riskGateTitle.textContent = "参数无法执行";
      el.riskGateBrief.textContent =
        `${directionText}止损需 ${risk.stopMovePct.toFixed(2)}% 价格波动`;
      el.riskGateMessage.textContent =
        `${risk.leverage}× 下估算强平距离约 ${risk.liquidationDistancePct.toFixed(2)}%，而止损需要 ${risk.stopMovePct.toFixed(2)}% 的逆向波动。请降低杠杆、减少仓位或缩小止损 ROI。`;
      el.strategyVerdict.innerHTML = `
        <span><i class="verdict-dot" style="background:var(--red)"></i>策略建议</span>
        <p>技术方向仅供参考。当前杠杆与止损参数不可执行，不应据此建立实盘仓位。</p>
      `;
    } else if (risk.gate === "warning") {
      const liquidationPressure = risk.riskRatio >= 0.7;
      const stopRuleText =
        state.settings.stopMode === "dynamic"
          ? "引擎动态止损"
          : `${state.settings.stopRoi}% ROI 止损`;
      el.riskGateTitle.textContent = liquidationPressure
        ? "正逼近强平区"
        : "账户风险过高";
      el.riskGateBrief.textContent = liquidationPressure
        ? "止损缓冲不足，滑点可能触发强平"
        : `单笔亏损约 ${formatCompact(risk.stopLossAmount)}U，占账户 ${risk.accountRiskPct.toFixed(1)}%`;
      el.riskGateMessage.textContent = liquidationPressure
        ? `止损距强平仅剩约 ${Math.max(0, 1 - risk.riskRatio).toFixed(2)} 倍价格窗口。建议降低杠杆，或把止损收紧到强平距离的 60% 以内。`
        : `止损理论上能在强平前触发，但一次触发会损失账户的 ${risk.accountRiskPct.toFixed(1)}%。常见单笔风险预算为账户的 1%–5%，当前参数明显超标。`;
      el.strategyVerdict.innerHTML = `
        <span><i class="verdict-dot" style="background:var(--amber)"></i>策略建议</span>
        <p>${state.strategy.direction === "wait" ? "方向尚未确认。" : `${state.strategy.direction === "long" ? "技术结构偏多" : "技术结构偏空"}。`}${formatCompact(risk.accountEquity)}U 账户使用 ${formatCompact(risk.capital)}U 保证金时，${stopRuleText}对应亏损 ${formatCompact(risk.stopLossAmount)}U；可在强平前触发，但不适合按此风险实时执行。</p>
      `;
    } else {
      el.riskGateTitle.textContent = "止损早于强平";
      el.riskGateBrief.textContent = "价格触发线通过基础校验";
      el.riskGateMessage.textContent =
        `参数止损约为强平距离的 ${(risk.riskRatio * 100).toFixed(0)}%。仍需考虑资金费率、维持保证金变化与极端行情滑点。`;
      el.strategyVerdict.innerHTML = `
        <span><i class="verdict-dot"></i>策略建议</span>
        <p>${state.strategy.direction === "wait" ? "暂时不主动开仓，等待方向确认。" : `若价格进入参考入场区，可按结构止损与目标分批管理；这不是下单指令。`}</p>
      `;
    }

    updateChartLevels();
  }

  function getChartView() {
    const total = state.candles.length;
    if (!total) {
      return { start: 0, end: 0, count: 0, total: 0, data: [] };
    }
    const minimum = Math.min(24, total);
    const count = Math.round(
      clamp(state.chartCount || total, minimum, total)
    );
    const start = Math.round(
      clamp(state.chartStart || 0, 0, total - count)
    );
    state.chartCount = count;
    state.chartStart = start;
    return {
      start,
      end: start + count,
      count,
      total,
      data: state.candles.slice(start, start + count)
    };
  }

  function updateChartZoomUI() {
    if (!el.chartZoomLabel) return;
    const view = getChartView();
    if (!view.total) {
      el.chartZoomLabel.textContent = "--";
      el.chartZoomIn.disabled = true;
      el.chartZoomOut.disabled = true;
      el.chartZoomReset.disabled = true;
      return;
    }
    const isFull = view.count >= view.total;
    el.chartZoomLabel.textContent = isFull ? "全览" : `${view.count}根`;
    el.chartZoomLabel.title = `当前显示 ${view.count} / ${view.total} 根K线`;
    el.chartZoomIn.disabled = view.count <= Math.min(24, view.total);
    el.chartZoomOut.disabled = isFull;
    el.chartZoomReset.disabled = isFull && view.start === 0;
  }

  function enabledChartSubpanes() {
    const config = getChartWorkspace().config;
    const panes = [];
    if (config.macd.enabled) panes.push("macd");
    if (config.kdj.enabled) panes.push("kdj");
    return panes.slice(0, 2);
  }

  function getChartLayout(width, height, subpaneCount = 0) {
    const plotTop = width < 600 ? 72 : 43;
    const timeAxisHeight = 24;
    const contentBottom = height - timeAxisHeight;
    const volumeHeight = width < 600 ? 48 : 58;
    const subHeight = width < 600 ? 82 : 96;
    const subGap = 8;
    const subTotal =
      subpaneCount > 0
        ? subpaneCount * subHeight + Math.max(0, subpaneCount - 1) * subGap
        : 0;
    const volumeBottom =
      contentBottom - subTotal - (subpaneCount > 0 ? subGap : 0);
    const volumeTop = volumeBottom - volumeHeight;
    const plotBottom = Math.max(plotTop + 150, volumeTop - 12);
    const panes = [];
    let paneTop = volumeBottom + subGap;
    (subpaneCount ? enabledChartSubpanes() : []).forEach((kind) => {
      panes.push({ kind, top: paneTop, bottom: paneTop + subHeight });
      paneTop += subHeight + subGap;
    });
    return {
      plot: {
        left: 10,
        right: width - 62,
        top: plotTop,
        bottom: plotBottom
      },
      volume: {
        top: volumeTop,
        bottom: volumeBottom
      },
      panes,
      timeAxisY: height - 8
    };
  }

  function renderIndicatorSettings() {
    const config = getChartWorkspace().config;
    const checkboxes = {
      chartEmaEnabled: config.ema.enabled,
      chartSarEnabled: config.sar.enabled,
      chartSrEnabled: config.supportResistance.enabled,
      chartSuperEnabled: config.supertrend.enabled,
      chartDonchianEnabled: config.donchian.enabled,
      chartMacdEnabled: config.macd.enabled,
      chartKdjEnabled: config.kdj.enabled
    };
    Object.entries(checkboxes).forEach(([id, checked]) => {
      if (el[id]) el[id].checked = checked;
    });
    const enabledCount = Object.values(checkboxes).filter(Boolean).length;
    document.querySelectorAll("[data-chart-indicator-toggle]").forEach((button) => {
      const key = button.dataset.chartIndicatorToggle;
      button.classList.toggle("active", Boolean(config[key]?.enabled));
      button.setAttribute(
        "aria-pressed",
        String(Boolean(config[key]?.enabled))
      );
    });
    if (el.indicatorManagerButton) {
      el.indicatorManagerButton.textContent = `参数 ${enabledCount}/7`;
      el.indicatorManagerButton.title = `当前开启 ${enabledCount} 类图表指标`;
    }
    const values = {
      chartEmaPeriod1: config.ema.periods[0],
      chartEmaPeriod2: config.ema.periods[1],
      chartEmaPeriod3: config.ema.periods[2],
      chartSarStart: config.sar.start,
      chartSarStep: config.sar.step,
      chartSarMax: config.sar.max,
      chartSrPivot: config.supportResistance.pivotWindow,
      chartSrCluster: config.supportResistance.clusterAtr,
      chartSrMax: config.supportResistance.maxLevels,
      chartSuperPeriod: config.supertrend.period,
      chartSuperMultiplier: config.supertrend.multiplier,
      chartDonchianPeriod: config.donchian.period,
      chartMacdFast: config.macd.fast,
      chartMacdSlow: config.macd.slow,
      chartMacdSignal: config.macd.signal,
      chartKdjPeriod: config.kdj.period,
      chartKdjK: config.kdj.kPeriod,
      chartKdjD: config.kdj.dPeriod
    };
    Object.entries(values).forEach(([id, value]) => {
      if (el[id]) el[id].value = String(value);
    });
    state.showIndicators = config.ema.enabled;
    if (el.legendEma) {
      el.legendEma.textContent = `EMA ${config.ema.periods.join(" · ")}`;
    }
    el.legendSarWrap?.classList.toggle("hidden", !config.sar.enabled);
    el.legendSuperTrendWrap?.classList.toggle(
      "hidden",
      !config.supertrend.enabled
    );
    el.legendDonchianWrap?.classList.toggle(
      "hidden",
      !config.donchian.enabled
    );
    el.legendSupportWrap?.classList.toggle(
      "hidden",
      !config.supportResistance.enabled
    );
    el.legendMacdWrap?.classList.toggle("hidden", !config.macd.enabled);
    el.legendKdjWrap?.classList.toggle("hidden", !config.kdj.enabled);
    const subCount = enabledChartSubpanes().length;
    if (el.chartStage) el.chartStage.dataset.subpanes = String(subCount);
  }

  function readIndicatorSettingsFromUI() {
    const workspace = getChartWorkspace();
    const config = workspace.config;
    config.ema = {
      ...config.ema,
      enabled: Boolean(el.chartEmaEnabled?.checked),
      periods: [
        Number(el.chartEmaPeriod1?.value),
        Number(el.chartEmaPeriod2?.value),
        Number(el.chartEmaPeriod3?.value)
      ]
    };
    config.sar = {
      ...config.sar,
      enabled: Boolean(el.chartSarEnabled?.checked),
      start: Number(el.chartSarStart?.value),
      step: Number(el.chartSarStep?.value),
      max: Number(el.chartSarMax?.value)
    };
    config.supportResistance = {
      ...config.supportResistance,
      enabled: Boolean(el.chartSrEnabled?.checked),
      pivotWindow: Number(el.chartSrPivot?.value),
      clusterAtr: Number(el.chartSrCluster?.value),
      maxLevels: Number(el.chartSrMax?.value)
    };
    config.supertrend = {
      ...config.supertrend,
      enabled: Boolean(el.chartSuperEnabled?.checked),
      period: Number(el.chartSuperPeriod?.value),
      multiplier: Number(el.chartSuperMultiplier?.value)
    };
    config.donchian = {
      ...config.donchian,
      enabled: Boolean(el.chartDonchianEnabled?.checked),
      period: Number(el.chartDonchianPeriod?.value)
    };
    config.macd = {
      ...config.macd,
      enabled: Boolean(el.chartMacdEnabled?.checked),
      fast: Number(el.chartMacdFast?.value),
      slow: Number(el.chartMacdSlow?.value),
      signal: Number(el.chartMacdSignal?.value)
    };
    config.kdj = {
      ...config.kdj,
      enabled: Boolean(el.chartKdjEnabled?.checked),
      period: Number(el.chartKdjPeriod?.value),
      kPeriod: Number(el.chartKdjK?.value),
      dPeriod: Number(el.chartKdjD?.value)
    };
    workspace.config = normalizeChartConfig(config);
    if (workspace.config.macd.slow <= workspace.config.macd.fast) {
      workspace.config.macd.slow = workspace.config.macd.fast + 1;
    }
    persistChartWorkspace();
    renderIndicatorSettings();
    drawChart();
    updateChartLevels();
  }

  function renderDrawingToolbar() {
    document.querySelectorAll("[data-chart-tool]").forEach((button) => {
      const active = button.dataset.chartTool === state.chartUi.tool;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-chart-color]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.chartColor === state.chartUi.style.color
      );
    });
    document.querySelectorAll("[data-chart-width]").forEach((button) => {
      button.classList.toggle(
        "active",
        Number(button.dataset.chartWidth) === state.chartUi.style.lineWidth
      );
    });
    if (el.deleteChartDrawing) {
      el.deleteChartDrawing.disabled = !state.chartUi.selectedDrawingId;
    }
    if (el.undoChartDrawing) {
      el.undoChartDrawing.disabled = state.chartUi.undo.length === 0;
    }
    if (el.redoChartDrawing) {
      el.redoChartDrawing.disabled = state.chartUi.redo.length === 0;
    }
    el.priceChart?.classList.toggle(
      "drawing-mode",
      state.chartUi.tool !== "cursor"
    );
  }

  function setChartTool(tool) {
    state.chartUi.tool = tool;
    state.chartUi.draft = null;
    state.chartUi.interaction = null;
    if (tool !== "cursor") state.chartUi.selectedDrawingId = null;
    renderDrawingToolbar();
    drawChart();
  }

  function chartDrawingSnapshot() {
    return JSON.stringify(getChartWorkspace().drawings);
  }

  function pushChartUndo() {
    state.chartUi.undo.push(chartDrawingSnapshot());
    state.chartUi.undo = state.chartUi.undo.slice(-50);
    state.chartUi.redo = [];
    renderDrawingToolbar();
  }

  function undoChartDrawing() {
    if (!state.chartUi.undo.length) return;
    state.chartUi.redo.push(chartDrawingSnapshot());
    const snapshot = state.chartUi.undo.pop();
    getChartWorkspace().drawings = JSON.parse(snapshot);
    state.chartUi.selectedDrawingId = null;
    persistChartWorkspace();
    renderDrawingToolbar();
    drawChart();
  }

  function redoChartDrawing() {
    if (!state.chartUi.redo.length) return;
    state.chartUi.undo.push(chartDrawingSnapshot());
    const snapshot = state.chartUi.redo.pop();
    getChartWorkspace().drawings = JSON.parse(snapshot);
    state.chartUi.selectedDrawingId = null;
    persistChartWorkspace();
    renderDrawingToolbar();
    drawChart();
  }

  function deleteSelectedChartDrawing() {
    const id = state.chartUi.selectedDrawingId;
    if (!id) return;
    pushChartUndo();
    const workspace = getChartWorkspace();
    workspace.drawings = workspace.drawings.filter((item) => item.id !== id);
    state.chartUi.selectedDrawingId = null;
    persistChartWorkspace();
    renderDrawingToolbar();
    drawChart();
  }

  function clearAllChartDrawings() {
    const workspace = getChartWorkspace();
    if (!workspace.drawings.length) return;
    pushChartUndo();
    workspace.drawings = [];
    state.chartUi.selectedDrawingId = null;
    persistChartWorkspace();
    renderDrawingToolbar();
    drawChart();
  }

  function chartTimeIndex(timestamp) {
    let low = 0;
    let high = state.candles.length - 1;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const current = state.candles[middle].time;
      if (current === timestamp) return middle;
      if (current < timestamp) low = middle + 1;
      else high = middle - 1;
    }
    return high >= 0 ? high : 0;
  }

  function getMainChartGeometry() {
    const rect = el.priceChart.getBoundingClientRect();
    const cached = state.chartUi.geometry;
    if (
      cached &&
      Math.abs(cached.rect.width - rect.width) < 0.5 &&
      Math.abs(cached.rect.height - rect.height) < 0.5 &&
      cached.view.total === state.candles.length &&
      cached.selected === state.selected &&
      cached.interval === state.interval
    ) {
      return cached;
    }
    const view = getChartView();
    const subpaneCount = enabledChartSubpanes().length;
    const layout = getChartLayout(rect.width, rect.height, subpaneCount);
    const data = view.data;
    if (!data.length) return null;
    const lows = data.map((item) => item.low);
    const highs = data.map((item) => item.high);
    const rawMin = Math.min(...lows);
    const rawMax = Math.max(...highs);
    const padding = (rawMax - rawMin) * 0.08 || rawMax * 0.004;
    const minPrice = rawMin - padding;
    const maxPrice = rawMax + padding;
    const priceRange = maxPrice - minPrice || 1;
    const plotWidth = layout.plot.right - layout.plot.left;
    const candleSpace = plotWidth / data.length;
    const priceY = (price) =>
      layout.plot.top +
      ((maxPrice - price) / priceRange) *
        (layout.plot.bottom - layout.plot.top);
    const timeX = (timestamp) => {
      const index = chartTimeIndex(timestamp);
      return (
        layout.plot.left +
        (index - view.start + 0.5) * candleSpace
      );
    };
    return {
      selected: state.selected,
      interval: state.interval,
      rect,
      view,
      data,
      layout,
      minPrice,
      maxPrice,
      priceRange,
      candleSpace,
      priceY,
      timeX
    };
  }

  function chartPointFromEvent(event) {
    const geometry = getMainChartGeometry();
    if (!geometry) return null;
    const x = clamp(
      event.clientX - geometry.rect.left,
      geometry.layout.plot.left,
      geometry.layout.plot.right
    );
    const y = clamp(
      event.clientY - geometry.rect.top,
      geometry.layout.plot.top,
      geometry.layout.plot.bottom
    );
    const indexInView = Math.floor(
      (x - geometry.layout.plot.left) / geometry.candleSpace
    );
    const candleIndex = clamp(
      geometry.view.start + indexInView,
      geometry.view.start,
      geometry.view.end - 1
    );
    const price =
      geometry.maxPrice -
      ((y - geometry.layout.plot.top) /
        Math.max(1, geometry.layout.plot.bottom - geometry.layout.plot.top)) *
        geometry.priceRange;
    return {
      x,
      y,
      time: state.candles[candleIndex]?.time || Date.now(),
      price,
      candleIndex
    };
  }

  function distanceToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (!dx && !dy) return Math.hypot(point.x - start.x, point.y - start.y);
    const ratio = clamp(
      ((point.x - start.x) * dx + (point.y - start.y) * dy) /
        (dx * dx + dy * dy),
      0,
      1
    );
    return Math.hypot(
      point.x - (start.x + ratio * dx),
      point.y - (start.y + ratio * dy)
    );
  }

  function drawingScreenPoints(drawing, geometry) {
    return (drawing.anchors || []).map((anchor) => ({
      x: geometry.timeX(anchor.time),
      y: geometry.priceY(anchor.price)
    }));
  }

  function hitChartDrawing(event) {
    const geometry = getMainChartGeometry();
    if (!geometry) return null;
    const point = chartPointFromEvent(event);
    if (!point) return null;
    const tolerance = geometry.rect.width < 600 ? 14 : 8;
    const drawings = getChartWorkspace().drawings;
    for (let index = drawings.length - 1; index >= 0; index -= 1) {
      const drawing = drawings[index];
      const points = drawingScreenPoints(drawing, geometry);
      if (!points.length) continue;
      for (let handleIndex = 0; handleIndex < points.length; handleIndex += 1) {
        if (
          Math.hypot(
            point.x - points[handleIndex].x,
            point.y - points[handleIndex].y
          ) <= tolerance * 1.4
        ) {
          return { drawing, handleIndex };
        }
      }
      let hit = false;
      if (drawing.type === "horizontalLine") {
        hit = Math.abs(point.y - points[0].y) <= tolerance;
      } else if (drawing.type === "text") {
        hit =
          Math.abs(point.x - points[0].x) <= 80 &&
          Math.abs(point.y - points[0].y) <= 14;
      } else if (drawing.type === "rectangle" && points.length >= 2) {
        const left = Math.min(points[0].x, points[1].x);
        const right = Math.max(points[0].x, points[1].x);
        const top = Math.min(points[0].y, points[1].y);
        const bottom = Math.max(points[0].y, points[1].y);
        hit =
          (point.x >= left - tolerance &&
            point.x <= right + tolerance &&
            point.y >= top - tolerance &&
            point.y <= bottom + tolerance) &&
          (Math.abs(point.x - left) <= tolerance ||
            Math.abs(point.x - right) <= tolerance ||
            Math.abs(point.y - top) <= tolerance ||
            Math.abs(point.y - bottom) <= tolerance);
      } else if (drawing.type === "fibonacci" && points.length >= 2) {
        const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        hit = ratios.some((ratio) => {
          const y = points[0].y + (points[1].y - points[0].y) * ratio;
          return Math.abs(point.y - y) <= tolerance;
        });
      } else if (points.length >= 2) {
        const start = points[0];
        const end =
          drawing.type === "ray"
            ? {
                x:
                  points[1].x >= points[0].x
                    ? geometry.layout.plot.right
                    : geometry.layout.plot.left,
                y:
                  points[0].y +
                  ((points[1].y - points[0].y) /
                    Math.max(1, Math.abs(points[1].x - points[0].x))) *
                    ((points[1].x >= points[0].x
                      ? geometry.layout.plot.right
                      : geometry.layout.plot.left) -
                      points[0].x)
              }
            : points[1];
        hit = distanceToSegment(point, start, end) <= tolerance;
      }
      if (hit) return { drawing, handleIndex: null };
    }
    return null;
  }

  function beginChartDrawing(event) {
    const point = chartPointFromEvent(event);
    if (!point) return false;
    const tool = state.chartUi.tool;
    if (tool === "cursor" || !tool) return false;
    if (tool === "text") {
      state.chartUi.textPoint = point;
      if (el.chartTextEditor) {
        el.chartTextEditor.style.left = `${clamp(
          point.x + 8,
          8,
          el.priceChart.clientWidth - 270
        )}px`;
        el.chartTextEditor.style.top = `${clamp(
          point.y - 20,
          8,
          el.priceChart.clientHeight - 50
        )}px`;
        el.chartTextEditor.classList.remove("hidden");
        el.chartTextInput.value = "";
        el.chartTextInput.focus();
      }
      return true;
    }
    const style = state.chartUi.style;
    const anchor = { time: point.time, price: point.price };
    if (tool === "horizontalLine") {
      pushChartUndo();
      const drawing = {
        id: `drawing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: tool,
        anchors: [anchor],
        color: style.color,
        lineWidth: style.lineWidth,
        visible: true,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      getChartWorkspace().drawings.push(drawing);
      state.chartUi.selectedDrawingId = drawing.id;
      state.chartUi.tool = "cursor";
      persistChartWorkspace();
      renderDrawingToolbar();
      drawChart();
      return true;
    }
    state.chartUi.draft = {
      id: `draft-${Date.now()}`,
      type: tool,
      anchors: [anchor, { ...anchor }],
      color: style.color,
      lineWidth: style.lineWidth,
      visible: true
    };
    state.chartUi.interaction = {
      mode: "create",
      pointerId: event.pointerId
    };
    el.priceChart.setPointerCapture?.(event.pointerId);
    drawChart();
    return true;
  }

  function updateChartDrawingInteraction(event) {
    const point = chartPointFromEvent(event);
    const interaction = state.chartUi.interaction;
    if (!point || !interaction) return false;
    const anchor = { time: point.time, price: point.price };
    if (interaction.mode === "create" && state.chartUi.draft) {
      state.chartUi.draft.anchors[1] = anchor;
    } else if (interaction.mode === "handle") {
      const drawing = getChartWorkspace().drawings.find(
        (item) => item.id === interaction.drawingId
      );
      if (drawing) drawing.anchors[interaction.handleIndex] = anchor;
    } else if (interaction.mode === "move") {
      const drawing = getChartWorkspace().drawings.find(
        (item) => item.id === interaction.drawingId
      );
      if (drawing) {
        const timeDelta = point.time - interaction.startPoint.time;
        const priceDelta = point.price - interaction.startPoint.price;
        drawing.anchors = interaction.originalAnchors.map((item) => ({
          time: item.time + timeDelta,
          price: item.price + priceDelta
        }));
      }
    }
    drawChart();
    return true;
  }

  function finishChartDrawingInteraction(event) {
    const interaction = state.chartUi.interaction;
    if (!interaction) return false;
    try {
      el.priceChart.releasePointerCapture?.(event.pointerId);
    } catch {
      // 浏览器可能已经自动释放指针。
    }
    if (interaction.mode === "create" && state.chartUi.draft) {
      const draft = state.chartUi.draft;
      const start = draft.anchors[0];
      const end = draft.anchors[1];
      const geometry = getMainChartGeometry();
      const visibleDistance =
        geometry &&
        Math.hypot(
          geometry.timeX(end.time) - geometry.timeX(start.time),
          geometry.priceY(end.price) - geometry.priceY(start.price)
        );
      if (draft.type === "measure") {
        state.chartUi.draft = draft;
      } else if (visibleDistance > 4) {
        pushChartUndo();
        const drawing = {
          ...draft,
          id: `drawing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        getChartWorkspace().drawings.push(drawing);
        state.chartUi.selectedDrawingId = drawing.id;
        state.chartUi.draft = null;
        state.chartUi.tool = "cursor";
        persistChartWorkspace();
      } else {
        state.chartUi.draft = null;
      }
    } else if (
      interaction.mode === "handle" ||
      interaction.mode === "move"
    ) {
      const drawing = getChartWorkspace().drawings.find(
        (item) => item.id === interaction.drawingId
      );
      if (drawing) drawing.updatedAt = Date.now();
      persistChartWorkspace();
    }
    state.chartUi.interaction = null;
    state.chartUi.undo.length && renderDrawingToolbar();
    drawChart();
    return true;
  }

  function saveChartTextDrawing() {
    const text = String(el.chartTextInput?.value || "").trim();
    const point = state.chartUi.textPoint;
    if (!text || !point) {
      cancelChartTextDrawing();
      return;
    }
    pushChartUndo();
    const drawing = {
      id: `drawing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: "text",
      anchors: [{ time: point.time, price: point.price }],
      color: state.chartUi.style.color,
      lineWidth: state.chartUi.style.lineWidth,
      text,
      visible: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    getChartWorkspace().drawings.push(drawing);
    state.chartUi.selectedDrawingId = drawing.id;
    state.chartUi.textPoint = null;
    state.chartUi.tool = "cursor";
    el.chartTextEditor?.classList.add("hidden");
    persistChartWorkspace();
    renderDrawingToolbar();
    drawChart();
  }

  function cancelChartTextDrawing() {
    state.chartUi.textPoint = null;
    el.chartTextEditor?.classList.add("hidden");
    if (state.chartUi.tool === "text") state.chartUi.tool = "cursor";
    renderDrawingToolbar();
  }

  function resetChartView() {
    state.chartStart = 0;
    state.chartCount = state.candles.length;
    state.hoverIndex = null;
    state.chartDrag = null;
    el.chartStage?.classList.remove("is-dragging");
    el.chartHoverData?.classList.add("hidden");
    updateChartZoomUI();
    if (state.candles.length) {
      drawChart();
      updateChartLevels();
    }
  }

  function zoomChart(scale, anchorRatio = 0.5) {
    const view = getChartView();
    if (!view.total) return;
    const minimum = Math.min(24, view.total);
    const nextCount = Math.round(
      clamp(view.count * scale, minimum, view.total)
    );
    if (nextCount === view.count) return;
    const ratio = clamp(anchorRatio, 0, 1);
    const anchorIndex = view.start + ratio * view.count;
    const nextStart = Math.round(
      clamp(anchorIndex - ratio * nextCount, 0, view.total - nextCount)
    );
    state.chartCount = nextCount;
    state.chartStart = nextStart;
    state.hoverIndex = null;
    el.chartHoverData.classList.add("hidden");
    drawChart();
    updateChartLevels();
    updateChartZoomUI();
  }

  function resizeCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return {
      rect,
      dpr,
      width,
      height,
      scaleX: width / Math.max(1, rect.width),
      scaleY: height / Math.max(1, rect.height)
    };
  }

  function drawChartDrawing(context, drawing, geometry, selected = false) {
    const points = drawingScreenPoints(drawing, geometry);
    if (!points.length) return;
    const color = drawing.color || DEFAULT_CHART_STYLE.color;
    const lineWidth = Number(drawing.lineWidth) || 1.5;
    context.save();
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = selected ? lineWidth + 1 : lineWidth;
    context.lineJoin = "round";
    context.lineCap = "round";
    context.shadowColor = selected ? "rgba(255,255,255,.2)" : "transparent";
    context.shadowBlur = selected ? 5 : 0;
    if (drawing.type === "horizontalLine") {
      const y = points[0].y;
      context.setLineDash([6, 4]);
      context.beginPath();
      context.moveTo(geometry.layout.plot.left, y);
      context.lineTo(geometry.layout.plot.right, y);
      context.stroke();
      context.setLineDash([]);
      context.font = '9px "Bahnschrift", sans-serif';
      const label = formatPrice(drawing.anchors[0].price);
      const labelWidth = context.measureText(label).width + 10;
      context.fillStyle = color;
      context.fillRect(
        geometry.layout.plot.right - labelWidth - 3,
        y - 9,
        labelWidth,
        18
      );
      context.fillStyle = "#071015";
      context.textAlign = "right";
      context.fillText(label, geometry.layout.plot.right - 8, y + 3);
    } else if (drawing.type === "rectangle" && points.length >= 2) {
      const x = Math.min(points[0].x, points[1].x);
      const y = Math.min(points[0].y, points[1].y);
      const width = Math.abs(points[1].x - points[0].x);
      const height = Math.abs(points[1].y - points[0].y);
      context.globalAlpha = 0.12;
      context.fillRect(x, y, width, height);
      context.globalAlpha = 1;
      context.strokeRect(x, y, width, height);
    } else if (drawing.type === "fibonacci" && points.length >= 2) {
      const start = points[0];
      const end = points[1];
      const left = Math.min(start.x, end.x);
      const right = Math.max(start.x, end.x);
      const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      context.font = '8px "Bahnschrift", sans-serif';
      ratios.forEach((ratio) => {
        const y = start.y + (end.y - start.y) * ratio;
        context.globalAlpha = ratio === 0 || ratio === 1 ? 0.9 : 0.65;
        context.setLineDash([4, 4]);
        context.beginPath();
        context.moveTo(left, y);
        context.lineTo(right, y);
        context.stroke();
        context.setLineDash([]);
        context.fillText(
          `${ratio.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")} · ${formatPrice(
            drawing.anchors[0].price +
              (drawing.anchors[1].price - drawing.anchors[0].price) * ratio
          )}`,
          left + 5,
          y - 4
        );
      });
      context.globalAlpha = 1;
    } else if (drawing.type === "text") {
      const point = points[0];
      const text = String(drawing.text || "");
      context.font = '11px "Microsoft YaHei UI", sans-serif';
      const width = Math.min(260, context.measureText(text).width + 14);
      context.fillStyle = "rgba(8, 14, 17, 0.88)";
      context.fillRect(point.x, point.y - 14, width, 22);
      context.strokeStyle = color;
      context.strokeRect(point.x, point.y - 14, width, 22);
      context.fillStyle = color;
      context.textAlign = "left";
      context.fillText(text, point.x + 7, point.y + 1);
    } else if (drawing.type === "measure" && points.length >= 2) {
      const start = points[0];
      const end = points[1];
      const priceDelta =
        drawing.anchors[1].price - drawing.anchors[0].price;
      const percent =
        (priceDelta / Math.max(Math.abs(drawing.anchors[0].price), 1e-9)) *
        100;
      const bars = Math.abs(
        drawing.anchors[1].time - drawing.anchors[0].time
      ) / INTERVALS[state.interval];
      context.setLineDash([5, 4]);
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = "rgba(8, 14, 17, 0.9)";
      context.fillRect(
        Math.min(start.x, end.x) + 6,
        Math.min(start.y, end.y) - 34,
        185,
        28
      );
      context.fillStyle = priceDelta >= 0 ? "#64d4ac" : "#ff6969";
      context.font = '9px "Bahnschrift", sans-serif';
      context.textAlign = "left";
      context.fillText(
        `${priceDelta >= 0 ? "+" : ""}${formatPrice(priceDelta)}  ${percent >= 0 ? "+" : ""}${percent.toFixed(2)}%  ${bars.toFixed(1)} 根`,
        Math.min(start.x, end.x) + 12,
        Math.min(start.y, end.y) - 16
      );
    } else if (points.length >= 2) {
      const start = points[0];
      let end = points[1];
      context.beginPath();
      context.moveTo(start.x, start.y);
      if (drawing.type === "ray") {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const targetX =
          dx >= 0 ? geometry.layout.plot.right : geometry.layout.plot.left;
        const ratio = (targetX - start.x) / (Math.abs(dx) < 0.001 ? 0.001 : dx);
        end = { x: targetX, y: start.y + dy * ratio };
      }
      context.lineTo(end.x, end.y);
      context.stroke();
    }
    if (selected) {
      context.shadowBlur = 0;
      points.forEach((point) => {
        context.beginPath();
        context.arc(point.x, point.y, 4, 0, Math.PI * 2);
        context.fillStyle = "#071015";
        context.fill();
        context.strokeStyle = "#f0eee8";
        context.lineWidth = 1.5;
        context.stroke();
      });
    }
    context.restore();
  }

  function drawChartDrawings(context, geometry) {
    context.save();
    context.beginPath();
    context.rect(
      geometry.layout.plot.left,
      geometry.layout.plot.top,
      geometry.layout.plot.right - geometry.layout.plot.left,
      geometry.layout.plot.bottom - geometry.layout.plot.top
    );
    context.clip();
    getChartWorkspace().drawings.forEach((drawing) => {
      if (drawing.visible === false) return;
      drawChartDrawing(
        context,
        drawing,
        geometry,
        drawing.id === state.chartUi.selectedDrawingId
      );
    });
    if (state.chartUi.draft) {
      drawChartDrawing(context, state.chartUi.draft, geometry, false);
    }
    context.restore();
  }

  function drawChart() {
    const canvas = el.priceChart;
    const { rect, scaleX, scaleY } = resizeCanvas(canvas);
    const context = canvas.getContext("2d");
    if (!context || !state.candles.length) return;
    context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    const width = rect.width;
    const height = rect.height;
    context.clearRect(0, 0, width, height);

    const view = getChartView();
    const data = view.data;
    const workspace = getChartWorkspace();
    const config = workspace.config;
    const subpanes = enabledChartSubpanes();
    const layout = getChartLayout(width, height, subpanes.length);
    const plot = layout.plot;
    const allCandles = state.candles;
    const allCloses = allCandles.map((item) => item.close);
    const emaValues = config.ema.enabled
      ? config.ema.periods.map((period) => emaSeries(allCloses, period))
      : [];
    const sarValues = config.sar.enabled
      ? parabolicSarSeries(
          allCandles,
          config.sar.start,
          config.sar.step,
          config.sar.max
        )
      : [];
    const supertrendValues = config.supertrend.enabled
      ? supertrendSeries(
          allCandles,
          config.supertrend.period,
          config.supertrend.multiplier
        )
      : [];
    const donchianValues = config.donchian.enabled
      ? donchianSeries(allCandles, config.donchian.period)
      : [];
    const macdValues = config.macd.enabled
      ? macdSeriesWithParams(
          allCloses,
          config.macd.fast,
          config.macd.slow,
          config.macd.signal
        )
      : null;
    const kdjValues = config.kdj.enabled
      ? kdjSeries(
          allCandles,
          config.kdj.period,
          config.kdj.kPeriod,
          config.kdj.dPeriod
        )
      : [];
    const supportResistance = config.supportResistance.enabled
      ? automaticSupportResistance(allCandles, config.supportResistance)
      : { supports: [], resistances: [] };
    const plotWidth = plot.right - plot.left;
    const plotHeight = plot.bottom - plot.top;
    const lows = data.map((item) => item.low);
    const highs = data.map((item) => item.high);
    const overlayValues = [
      ...emaValues.flatMap((values) => values.slice(view.start, view.end)),
      ...sarValues.slice(view.start, view.end).map((item) => item?.value),
      ...supertrendValues.slice(view.start, view.end).map((item) => item?.value),
      ...donchianValues
        .slice(view.start, view.end)
        .flatMap((item) => (item ? [item.upper, item.lower] : [])),
      ...supportResistance.supports.map((item) => item.price),
      ...supportResistance.resistances.map((item) => item.price)
    ].filter((value) => Number.isFinite(value));
    const rawMin = Math.min(...lows, ...overlayValues);
    const rawMax = Math.max(...highs, ...overlayValues);
    const padding = (rawMax - rawMin) * 0.08 || rawMax * 0.004;
    const minPrice = rawMin - padding;
    const maxPrice = rawMax + padding;
    const priceRange = maxPrice - minPrice || 1;
    const priceY = (value) =>
      plot.top + ((maxPrice - value) / priceRange) * plotHeight;
    const candleSpace = plotWidth / data.length;
    const candleWidth = Math.max(1.5, Math.min(16, candleSpace * 0.62));
    const timeX = (timestamp) => {
      const index = chartTimeIndex(timestamp);
      return plot.left + (index - view.start + 0.5) * candleSpace;
    };
    state.chartUi.geometry = {
      selected: state.selected,
      interval: state.interval,
      rect,
      view,
      data,
      layout,
      minPrice,
      maxPrice,
      priceRange,
      candleSpace,
      priceY,
      timeX
    };

    context.fillStyle = "#0b0e11";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#0e1215";
    context.fillRect(plot.right, 0, width - plot.right, height);
    context.strokeStyle = "rgba(232, 237, 239, 0.07)";
    context.beginPath();
    context.moveTo(plot.right, 0);
    context.lineTo(plot.right, height);
    context.stroke();

    context.lineWidth = 1;
    context.strokeStyle = "rgba(232, 237, 239, 0.052)";
    context.fillStyle = "#5e6871";
    context.font = '9px "Bahnschrift", sans-serif';
    context.textAlign = "left";
    const gridLines = 6;
    for (let index = 0; index <= gridLines; index += 1) {
      const y = plot.top + (plotHeight / gridLines) * index;
      context.beginPath();
      context.moveTo(plot.left, y);
      context.lineTo(plot.right, y);
      context.stroke();
      const value = maxPrice - (priceRange / gridLines) * index;
      context.fillText(formatPrice(value), plot.right + 8, y + 3);
    }

    const timeTicks = Math.min(6, Math.max(3, Math.floor(width / 105)));
    for (let index = 0; index < timeTicks; index += 1) {
      const ratio = timeTicks === 1 ? 0 : index / (timeTicks - 1);
      const x = plot.left + plotWidth * ratio;
      context.strokeStyle = "rgba(232, 237, 239, 0.035)";
      context.beginPath();
      context.moveTo(x, plot.top);
      context.lineTo(x, plot.bottom);
      context.stroke();
    }

    if (state.chartMode === "line") {
      context.beginPath();
      data.forEach((item, index) => {
        const x = plot.left + candleSpace * (index + 0.5);
        const y = priceY(item.close);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.lineTo(
        plot.left + candleSpace * (data.length - 0.5),
        plot.bottom
      );
      context.lineTo(plot.left + candleSpace * 0.5, plot.bottom);
      context.closePath();
      const fill = context.createLinearGradient(0, plot.top, 0, plot.bottom);
      fill.addColorStop(0, "rgba(94, 156, 255, 0.24)");
      fill.addColorStop(1, "rgba(94, 156, 255, 0)");
      context.fillStyle = fill;
      context.fill();

      context.beginPath();
      data.forEach((item, index) => {
        const x = plot.left + candleSpace * (index + 0.5);
        const y = priceY(item.close);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = "#6ea8ff";
      context.lineWidth = 1.5;
      context.lineJoin = "round";
      context.stroke();
    } else {
      for (let index = 0; index < data.length; index += 1) {
        const item = data[index];
        const x = plot.left + candleSpace * (index + 0.5);
        const yOpen = priceY(item.open);
        const yClose = priceY(item.close);
        const yHigh = priceY(item.high);
        const yLow = priceY(item.low);
        const rising = item.close >= item.open;
        context.strokeStyle = rising
          ? "rgba(100, 212, 172, 0.9)"
          : "rgba(255, 105, 105, 0.9)";
        context.fillStyle = rising
          ? "rgba(100, 212, 172, 0.82)"
          : "rgba(255, 105, 105, 0.82)";
        context.beginPath();
        context.moveTo(x, yHigh);
        context.lineTo(x, yLow);
        context.stroke();
        const bodyTop = Math.min(yOpen, yClose);
        const bodyHeight = Math.max(1, Math.abs(yOpen - yClose));
        context.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
      }
    }

    if (config.donchian.enabled) {
      const visible = donchianValues.slice(view.start, view.end);
      const upper = visible.map((item) => item?.upper);
      const lower = visible.map((item) => item?.lower);
      const middle = visible.map((item) => item?.middle);
      context.save();
      context.beginPath();
      let started = false;
      visible.forEach((item, index) => {
        if (!item) return;
        const x = plot.left + candleSpace * (index + 0.5);
        const y = priceY(item.upper);
        if (!started) {
          context.moveTo(x, y);
          started = true;
        } else context.lineTo(x, y);
      });
      for (let index = visible.length - 1; index >= 0; index -= 1) {
        if (!visible[index]) continue;
        context.lineTo(
          plot.left + candleSpace * (index + 0.5),
          priceY(visible[index].lower)
        );
      }
      context.closePath();
      context.fillStyle = "rgba(107, 133, 165, 0.08)";
      context.fill();
      context.restore();
      drawSeries(context, upper, plot, priceY, candleSpace, "#6b85a5", 1);
      drawSeries(context, middle, plot, priceY, candleSpace, "rgba(107, 133, 165, 0.55)", 0.9);
      drawSeries(context, lower, plot, priceY, candleSpace, "#6b85a5", 1);
    }
    if (config.supertrend.enabled) {
      const visible = supertrendValues.slice(view.start, view.end);
      context.save();
      context.lineWidth = 1.35;
      for (let index = 1; index < visible.length; index += 1) {
        if (!visible[index - 1] || !visible[index]) continue;
        context.strokeStyle = visible[index].rising ? "#64d4ac" : "#ff6969";
        context.beginPath();
        context.moveTo(
          plot.left + candleSpace * (index - 0.5),
          priceY(visible[index - 1].value)
        );
        context.lineTo(
          plot.left + candleSpace * (index + 0.5),
          priceY(visible[index].value)
        );
        context.stroke();
      }
      context.restore();
    }
    if (config.ema.enabled) {
      emaValues.forEach((values, index) => {
        drawSeries(
          context,
          values.slice(view.start, view.end),
          plot,
          priceY,
          candleSpace,
          config.ema.colors[index],
          index === 2 ? 1 : 1.15
        );
      });
    }
    if (config.sar.enabled) {
      const visible = sarValues.slice(view.start, view.end);
      context.save();
      visible.forEach((item, index) => {
        if (!item) return;
        context.beginPath();
        context.fillStyle = item.rising ? "#64d4ac" : "#ff6969";
        context.arc(
          plot.left + candleSpace * (index + 0.5),
          priceY(item.value),
          1.7,
          0,
          Math.PI * 2
        );
        context.fill();
      });
      context.restore();
    }
    if (config.supportResistance.enabled) {
      context.save();
      context.font = '8px "Bahnschrift", sans-serif';
      context.textAlign = "left";
      [...supportResistance.supports, ...supportResistance.resistances].forEach(
        (level, index) => {
          const y = priceY(level.price);
          if (y < plot.top || y > plot.bottom) return;
          const support = level.price < data.at(-1).close;
          context.strokeStyle = support
            ? "rgba(100, 212, 172, 0.48)"
            : "rgba(255, 105, 105, 0.48)";
          context.setLineDash([3, 5]);
          context.beginPath();
          context.moveTo(plot.left, y);
          context.lineTo(plot.right, y);
          context.stroke();
          context.setLineDash([]);
          context.fillStyle = support
            ? "rgba(100, 212, 172, 0.8)"
            : "rgba(255, 105, 105, 0.8)";
          context.fillText(
            `${support ? "S" : "R"} ${formatPrice(level.price)} · ${level.touches}`,
            plot.left + 5,
            y - 4
          );
        }
      );
      context.restore();
    }

    const latestPrice = allCloses.at(-1);
    const latestY = priceY(latestPrice);
    if (latestY >= plot.top && latestY <= plot.bottom) {
      context.save();
      context.setLineDash([3, 4]);
      context.strokeStyle = "rgba(127, 176, 255, 0.52)";
      context.beginPath();
      context.moveTo(plot.left, latestY);
      context.lineTo(plot.right, latestY);
      context.stroke();
      context.restore();
      context.fillStyle = "#7fb0ff";
      context.fillRect(plot.right + 3, latestY - 9, width - plot.right - 3, 18);
      context.fillStyle = "#0e141c";
      context.font = '9px "Bahnschrift", sans-serif';
      context.fillText(formatPrice(latestPrice), plot.right + 7, latestY + 3);
    }

    const volumeTop = layout.volume.top;
    const volumeBottom = layout.volume.bottom;
    const maxVolume = Math.max(...data.map((item) => item.volume)) || 1;
    context.fillStyle = "#4f5962";
    context.font = '8px "Bahnschrift", sans-serif';
    context.textAlign = "left";
    context.fillText("VOL", plot.left + 3, volumeTop - 3);
    data.forEach((item, index) => {
      const x = plot.left + candleSpace * (index + 0.5);
      const barHeight = (item.volume / maxVolume) * (volumeBottom - volumeTop);
      context.fillStyle =
        item.close >= item.open
          ? "rgba(100, 212, 172, 0.18)"
          : "rgba(255, 105, 105, 0.18)";
      context.fillRect(
        x - candleWidth / 2,
        volumeBottom - barHeight,
        candleWidth,
        barHeight
      );
    });

    context.fillStyle = "#5e6871";
    context.textAlign = "center";
    for (let index = 0; index < timeTicks; index += 1) {
      const dataIndex = Math.round(
        (data.length - 1) * (index / (timeTicks - 1))
      );
      const x = plot.left + candleSpace * (dataIndex + 0.5);
      context.fillText(
        formatChartTime(data[dataIndex].time),
        clamp(x, 24, width - 56),
        layout.timeAxisY
      );
    }

    drawChartSubpanes(
      context,
      layout.panes,
      view,
      macdValues,
      kdjValues,
      plot,
      candleSpace,
      priceY
    );
    drawChartDrawings(context, state.chartUi.geometry);

    const hoverLocalIndex =
      state.hoverIndex === null ? -1 : state.hoverIndex - view.start;
    if (hoverLocalIndex >= 0 && hoverLocalIndex < data.length) {
      const item = data[hoverLocalIndex];
      const x = plot.left + candleSpace * (hoverLocalIndex + 0.5);
      const y = priceY(item.close);
      context.save();
      context.setLineDash([2, 3]);
      context.strokeStyle = "rgba(232, 237, 239, 0.22)";
      context.beginPath();
      context.moveTo(x, plot.top);
      context.lineTo(layout.panes.at(-1)?.bottom || volumeBottom);
      context.moveTo(plot.left, y);
      context.lineTo(plot.right, y);
      context.stroke();
      context.restore();

      context.fillStyle = "#272d33";
      context.fillRect(plot.right + 3, y - 9, width - plot.right - 3, 18);
      context.fillStyle = "#f0eee8";
      context.font = '9px "Bahnschrift", sans-serif';
      context.textAlign = "left";
      context.fillText(formatPrice(item.close), plot.right + 7, y + 3);

      const timeText = formatChartTime(item.time);
      context.font = '8px "Bahnschrift", sans-serif';
      const timeWidth = context.measureText(timeText).width + 12;
      context.fillStyle = "#272d33";
      context.fillRect(
        clamp(x - timeWidth / 2, plot.left, width - 64 - timeWidth),
        height - 21,
        timeWidth,
        18
      );
      context.fillStyle = "#d8dde1";
      context.textAlign = "center";
      context.fillText(
        timeText,
        clamp(x, plot.left + timeWidth / 2, width - 64 - timeWidth / 2),
        height - 9
      );
      updateChartOhlc(item);
    } else {
      updateChartOhlc(data.at(-1));
    }
  }

  function drawChartSubpanes(
    context,
    panes,
    view,
    macdValues,
    kdjValues,
    plot,
    candleSpace
  ) {
    const drawPanePath = (values, mapY, color, width = 1) => {
      context.save();
      context.beginPath();
      let started = false;
      values.forEach((value, index) => {
        if (!Number.isFinite(value)) return;
        const x = plot.left + candleSpace * (index + 0.5);
        const y = mapY(value);
        if (!started) {
          context.moveTo(x, y);
          started = true;
        } else context.lineTo(x, y);
      });
      context.strokeStyle = color;
      context.lineWidth = width;
      context.lineJoin = "round";
      context.stroke();
      context.restore();
    };
    panes.forEach((pane) => {
      const paneHeight = pane.bottom - pane.top;
      context.fillStyle = "rgba(7, 10, 12, 0.92)";
      context.fillRect(plot.left, pane.top, plot.right - plot.left, paneHeight);
      context.strokeStyle = "rgba(232, 237, 239, 0.07)";
      context.beginPath();
      context.moveTo(plot.left, pane.top);
      context.lineTo(plot.right, pane.top);
      context.moveTo(plot.left, pane.bottom);
      context.lineTo(plot.right, pane.bottom);
      context.stroke();
      context.font = '8px "Bahnschrift", sans-serif';
      context.textAlign = "left";
      if (pane.kind === "macd" && macdValues) {
        const visible = {
          line: macdValues.line.slice(view.start, view.end),
          signal: macdValues.signal.slice(view.start, view.end),
          histogram: macdValues.histogram.slice(view.start, view.end)
        };
        const minimum = Math.min(
          0,
          ...visible.line.filter(Number.isFinite),
          ...visible.signal.filter(Number.isFinite),
          ...visible.histogram.filter(Number.isFinite)
        );
        const maximum = Math.max(
          0,
          ...visible.line.filter(Number.isFinite),
          ...visible.signal.filter(Number.isFinite),
          ...visible.histogram.filter(Number.isFinite)
        );
        const range = maximum - minimum || 1;
        const mapY = (value) =>
          pane.top + 8 + ((maximum - value) / range) * (paneHeight - 16);
        const zeroY = mapY(0);
        context.strokeStyle = "rgba(232, 237, 239, 0.12)";
        context.beginPath();
        context.moveTo(plot.left, zeroY);
        context.lineTo(plot.right, zeroY);
        context.stroke();
        visible.histogram.forEach((value, index) => {
          if (!Number.isFinite(value)) return;
          const x = plot.left + candleSpace * (index + 0.5);
          const y = mapY(value);
          context.fillStyle =
            value >= 0
              ? "rgba(100, 212, 172, 0.45)"
              : "rgba(255, 105, 105, 0.45)";
          context.fillRect(
            x - 1,
            Math.min(y, zeroY),
            2,
            Math.max(1, Math.abs(y - zeroY))
          );
        });
        drawPanePath(visible.line, mapY, "#6eb5ff", 1.15);
        drawPanePath(visible.signal, mapY, "#e8b464", 1);
        context.fillStyle = "#72818b";
        context.fillText("MACD", plot.left + 4, pane.top + 11);
        context.textAlign = "right";
        context.fillText(formatPrice(maximum), plot.right + 54, pane.top + 11);
        context.fillText(formatPrice(minimum), plot.right + 54, pane.bottom - 4);
      } else if (pane.kind === "kdj") {
        const visible = kdjValues.slice(view.start, view.end);
        const minValue = Math.min(
          -10,
          ...visible.flatMap((item) =>
            item ? [item.k, item.d, item.j] : []
          )
        );
        const maxValue = Math.max(
          110,
          ...visible.flatMap((item) =>
            item ? [item.k, item.d, item.j] : []
          )
        );
        const range = maxValue - minValue || 1;
        const mapY = (value) =>
          pane.top + 8 + ((maxValue - value) / range) * (paneHeight - 16);
        [20, 80].forEach((level) => {
          context.strokeStyle = "rgba(232, 237, 239, 0.1)";
          context.setLineDash([3, 4]);
          context.beginPath();
          context.moveTo(plot.left, mapY(level));
          context.lineTo(plot.right, mapY(level));
          context.stroke();
          context.setLineDash([]);
          context.fillStyle = "#5e6871";
          context.textAlign = "right";
          context.fillText(String(level), plot.right + 54, mapY(level) + 3);
        });
        drawPanePath(
          visible.map((item) => item?.k),
          mapY,
          "#6eb5ff",
          1
        );
        drawPanePath(
          visible.map((item) => item?.d),
          mapY,
          "#e8b464",
          1
        );
        drawPanePath(
          visible.map((item) => item?.j),
          mapY,
          "#d58cff",
          1
        );
        context.fillStyle = "#72818b";
        context.textAlign = "left";
        context.fillText("KDJ  K / D / J", plot.left + 4, pane.top + 11);
      }
    });
  }

  function updateChartOhlc(candle) {
    if (!candle) return;
    const changeAmount = candle.close - candle.open;
    const change = (changeAmount / candle.open) * 100;
    el.ohlcTime.textContent = formatChartTime(candle.time);
    el.ohlcOpen.textContent = formatPrice(candle.open);
    el.ohlcHigh.textContent = formatPrice(candle.high);
    el.ohlcLow.textContent = formatPrice(candle.low);
    el.ohlcClose.textContent = formatPrice(candle.close);
    el.ohlcChangeAmount.textContent =
      `${changeAmount >= 0 ? "+" : "-"}${formatPrice(Math.abs(changeAmount))}`;
    el.ohlcChangeAmount.className = toneClass(changeAmount);
    el.ohlcChange.textContent = formatSigned(change);
    el.ohlcChange.className = toneClass(change);
    el.ohlcVolume.textContent = formatCompact(candle.volume);
    el.ohlcVolume.title = `${candle.volume.toFixed(4)}`;
    el.ohlcQuoteVolume.textContent = `${formatCompact(candle.quoteVolume)} USDT`;
    el.ohlcQuoteVolume.title = `${candle.quoteVolume.toFixed(2)} USDT`;
  }

  function drawSeries(context, values, plot, priceY, candleSpace, color, width) {
    context.save();
    context.beginPath();
    values.forEach((value, index) => {
      const x = plot.left + candleSpace * (index + 0.5);
      const y = priceY(value);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineJoin = "round";
    context.stroke();
    context.restore();
  }

  function formatChartTime(timestamp, interval = state.interval) {
    const detailed = !["1d", "1w", "1M"].includes(interval);
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      ...(interval === "1M" ? { year: "numeric" } : {}),
      month: "2-digit",
      day: "2-digit",
      ...(detailed
        ? { hour: "2-digit", minute: "2-digit" }
        : {}),
      hour12: false
    })
      .format(new Date(timestamp))
      .replaceAll("/", "-");
  }

  function updateChartLevels() {
    if (!state.candles.length) {
      el.rangeHighLine.style.display = "none";
      el.rangeLowLine.style.display = "none";
      el.takeLine.style.display = "none";
      el.stopLine.style.display = "none";
      return;
    }
    const geometry = getMainChartGeometry();
    if (!geometry) return;
    const plotTop = geometry.layout.plot.top;
    const plotBottom = geometry.layout.plot.bottom;
    const plotHeight = plotBottom - plotTop;
    const visibleCandles = getChartView().data;
    const rawMin = Math.min(...visibleCandles.map((item) => item.low));
    const rawMax = Math.max(...visibleCandles.map((item) => item.high));
    const minPrice = geometry.minPrice;
    const maxPrice = geometry.maxPrice;
    const range = geometry.priceRange;
    const highY = plotTop + ((maxPrice - rawMax) / range) * plotHeight;
    const lowY = plotTop + ((maxPrice - rawMin) / range) * plotHeight;
    el.rangeHighLine.style.display = "block";
    el.rangeLowLine.style.display = "block";
    el.rangeHighLine.style.top = `${highY}px`;
    el.rangeLowLine.style.top = `${lowY}px`;
    el.rangeHighPrice.textContent = formatPrice(rawMax);
    el.rangeLowPrice.textContent = formatPrice(rawMin);
    el.rangeHighText.textContent = formatPrice(rawMax);
    el.rangeLowText.textContent = formatPrice(rawMin);
    const activeRisk = calculateRisk();
    if (!activeRisk) {
      el.takeLine.style.display = "none";
      el.stopLine.style.display = "none";
      return;
    }
    const takeY = plotTop + ((maxPrice - activeRisk.takePrice) / range) * plotHeight;
    const stopY = plotTop + ((maxPrice - activeRisk.stopPrice) / range) * plotHeight;
    const takeVisible = takeY >= plotTop && takeY <= plotBottom;
    const stopVisible = stopY >= plotTop && stopY <= plotBottom;
    el.takeLine.style.display = takeVisible ? "block" : "none";
    el.stopLine.style.display = stopVisible ? "block" : "none";
    el.takeLine.style.top = `${takeY}px`;
    el.stopLine.style.top = `${stopY}px`;
  }

  function handleChartPointer(event) {
    if (!state.candles.length) return;
    if (updateChartDrawingInteraction(event)) return;
    const rect = el.priceChart.getBoundingClientRect();
    const plotLeft = 10;
    const plotWidth = rect.width - 72;
    if (state.chartDrag) {
      const view = getChartView();
      const candleSpace = plotWidth / Math.max(1, view.count);
      const step = Math.round(
        (state.chartDrag.startX - event.clientX) / candleSpace
      );
      state.chartStart = clamp(
        state.chartDrag.initialStart + step,
        0,
        view.total - view.count
      );
      state.hoverIndex = null;
      el.chartHoverData.classList.add("hidden");
      drawChart();
      updateChartLevels();
      updateChartZoomUI();
      return;
    }

    const view = getChartView();
    const x = clamp(event.clientX - rect.left, plotLeft, plotLeft + plotWidth);
    const localIndex = Math.floor(
      ((x - plotLeft) / plotWidth) * view.count
    );
    state.hoverIndex = clamp(
      view.start + localIndex,
      view.start,
      view.end - 1
    );
    el.chartHoverData.classList.add("hidden");
    drawChart();
  }

  function handleChartPointerDown(event) {
    if (event.button !== 0 || !state.candles.length) return;
    if (state.chartUi.tool !== "cursor" && beginChartDrawing(event)) return;
    const hit = hitChartDrawing(event);
    if (hit) {
      state.chartUi.selectedDrawingId = hit.drawing.id;
      state.chartUi.style = {
        color: hit.drawing.color || DEFAULT_CHART_STYLE.color,
        lineWidth: Number(hit.drawing.lineWidth) || DEFAULT_CHART_STYLE.lineWidth
      };
      pushChartUndo();
      const point = chartPointFromEvent(event);
      state.chartUi.interaction = {
        mode: hit.handleIndex === null ? "move" : "handle",
        pointerId: event.pointerId,
        drawingId: hit.drawing.id,
        handleIndex: hit.handleIndex,
        startPoint: point,
        originalAnchors: hit.drawing.anchors.map((anchor) => ({ ...anchor }))
      };
      el.priceChart.setPointerCapture?.(event.pointerId);
      renderDrawingToolbar();
      drawChart();
      return;
    }
    state.chartUi.selectedDrawingId = null;
    renderDrawingToolbar();
    const view = getChartView();
    if (view.count >= view.total) return;
    state.chartDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      initialStart: view.start
    };
    el.chartHoverData.classList.add("hidden");
    el.chartStage.classList.add("is-dragging");
    try {
      el.priceChart.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can be unavailable in embedded browsers.
    }
  }

  function handleChartPointerUp(event) {
    if (finishChartDrawingInteraction(event)) {
      updateChartZoomUI();
      return;
    }
    if (!state.chartDrag) return;
    try {
      el.priceChart.releasePointerCapture(event.pointerId);
    } catch {
      // The browser may already have released the pointer.
    }
    state.chartDrag = null;
    el.chartStage.classList.remove("is-dragging");
    state.hoverIndex = null;
    el.chartHoverData.classList.add("hidden");
    drawChart();
    updateChartLevels();
    updateChartZoomUI();
  }

  function handleChartWheel(event) {
    if (!state.candles.length) return;
    event.preventDefault();
    const rect = el.priceChart.getBoundingClientRect();
    const plotWidth = rect.width - 61;
    const anchorRatio = clamp(
      (event.clientX - rect.left - 9) / Math.max(1, plotWidth),
      0,
      1
    );
    zoomChart(event.deltaY < 0 ? 0.8 : 1.25, anchorRatio);
  }

  function handleChartKeydown(event) {
    const commandKey = event.ctrlKey || event.metaKey;
    if (commandKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redoChartDrawing();
      else undoChartDrawing();
    } else if (commandKey && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redoChartDrawing();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      if (state.chartUi.selectedDrawingId) {
        event.preventDefault();
        deleteSelectedChartDrawing();
      }
    } else if (event.key === "Escape") {
      state.chartUi.draft = null;
      state.chartUi.interaction = null;
      state.chartUi.selectedDrawingId = null;
      state.chartUi.tool = "cursor";
      cancelChartTextDrawing();
      renderDrawingToolbar();
      drawChart();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomChart(0.8);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomChart(1.25);
    } else if (event.key === "0" || event.key === "Home") {
      event.preventDefault();
      resetChartView();
    }
  }

  function clearChartPointer() {
    if (state.chartDrag || state.chartUi.interaction) return;
    state.hoverIndex = null;
    el.chartHoverData.classList.add("hidden");
    drawChart();
  }

  async function selectMarket(symbol) {
    if (!/^[A-Z0-9]{4,24}$/.test(symbol)) return;
    state.selected = symbol;
    state.liveTest =
      state.liveTests[`${state.selected}:${state.interval}`] || null;
    activateChartWorkspace();
    state.depth.loadToken += 1;
    state.depth.asks = [];
    state.depth.bids = [];
    state.depth.trades = [];
    state.depth.provider = null;
    state.depth.updatedAt = null;
    state.depth.error = null;
    resetChartView();
    persistState();
    renderMarketHeader();
    renderWatchlist();
    renderDepthPanel();
    setChartLoading(true);
    await Promise.all([
      loadCandles(),
      refreshTickers(),
      refreshMarketDepth()
    ]);
  }

  function addWatchlistSymbol(symbol) {
    if (state.watchlist.includes(symbol)) {
      selectMarket(symbol);
      return;
    }
    if (state.watchlist.length >= 30) {
      showToast("最多添加 30 个自选合约", "error");
      return;
    }
    state.watchlist.push(symbol);
    persistState();
    renderWatchlist();
    showToast(`${baseAsset(symbol)} 已加入自选`);
    selectMarket(symbol);
  }

  function removeWatchlistSymbol(symbol) {
    if (state.watchlist.length <= 1) {
      showToast("至少保留一个自选合约", "error");
      return;
    }
    state.watchlist = state.watchlist.filter((item) => item !== symbol);
    if (state.selected === symbol) {
      state.selected = state.watchlist[0];
    }
    persistState();
    renderWatchlist();
    renderMarketHeader();
    showToast(`${baseAsset(symbol)} 已从自选移除`);
    if (state.selected !== symbol) {
      selectMarket(state.selected);
    }
  }

  function restoreDefaults() {
    state.watchlist = [...DEFAULT_WATCHLIST];
    state.selected = "BTCUSDT";
    state.priceHistory.clear();
    persistState();
    renderWatchlist();
    renderMarketHeader();
    refreshTickers({ manual: true });
    loadCandles();
    showToast("已恢复默认自选");
  }

  function openMarketDialog() {
    state.selectedInstrument = null;
    state.instrumentQuery = "";
    el.marketSearchInput.value = "";
    el.addSelectedMarket.disabled = true;
    el.instrumentList.innerHTML = `
      <div class="instrument-loading">
        <div class="instrument-loading-line"></div>
        <div class="instrument-loading-line"></div>
        <div class="instrument-loading-line"></div>
      </div>
    `;
    el.marketDialog.showModal();
    window.setTimeout(() => el.marketSearchInput.focus(), 30);
    loadInstruments();
  }

  async function loadInstruments() {
    if (state.instruments.length) {
      renderInstrumentList();
      return;
    }
    try {
      const result = await apiFetch("/api/instruments");
      state.instruments = result.instruments;
      renderInstrumentList();
    } catch (error) {
      el.instrumentCount.textContent = "实时目录不可用";
      el.instrumentList.innerHTML = `
        <div class="empty-instruments">
          实时合约目录加载失败。<br />
          ${escapeHtml(error.message)}<br />
          请检查网络后重新打开添加合约窗口。
        </div>
      `;
      showToast("实时合约目录加载失败", "error");
    }
  }

  function renderInstrumentList() {
    const query = state.instrumentQuery.trim().toUpperCase();
    const markets = state.instruments
      .filter(
        (item) =>
          !query ||
          item.symbol.includes(query) ||
          item.base.toUpperCase().includes(query)
      )
      .slice(0, 100);
    el.instrumentCount.textContent = `${state.instruments.length} 个合约`;

    if (!markets.length) {
      el.instrumentList.innerHTML = `
        <div class="empty-instruments">
          没有找到“${escapeHtml(state.instrumentQuery)}”。<br />
          请尝试输入合约代号，例如 BTC 或 ETH。
        </div>
      `;
      return;
    }

    el.instrumentList.innerHTML = markets
      .map((item) => {
        const added = state.watchlist.includes(item.symbol);
        const selected = state.selectedInstrument === item.symbol;
        return `
          <button
            class="instrument-item ${selected ? "selected" : ""}"
            type="button"
            data-instrument="${escapeHtml(item.symbol)}"
            ${added ? 'aria-label="该合约已在自选"' : ""}
          >
            <span class="instrument-icon">${coinIconMarkup(item.base, "instrument-coin")}</span>
            <span class="instrument-name">
              <strong>${escapeHtml(item.symbol)}</strong>
              <small>USDT 本位永续${added ? " · 已在自选" : ""}</small>
            </span>
            <span class="instrument-market">
              <strong>${formatPrice(item.price)}</strong>
              <small class="${changeClass(item.change24h)}">${formatSigned(item.change24h)}</small>
            </span>
          </button>
        `;
      })
      .join("");
  }

  function selectInstrument(symbol) {
    const item = state.instruments.find((market) => market.symbol === symbol);
    if (!item) return;
    state.selectedInstrument = symbol;
    el.addSelectedMarket.disabled = false;
    renderInstrumentList();
  }

  function confirmAddInstrument() {
    const symbol = state.selectedInstrument;
    if (!symbol) return;
    el.marketDialog.close();
    addWatchlistSymbol(symbol);
  }

  function updateSettingsFromInputs() {
    state.settings = {
      marginMode:
        document.querySelector("#marginModeControl .active")?.dataset.mode ||
        "cross",
      stopMode:
        document.querySelector("#stopModeControl .active")?.dataset.stopMode ||
        "dynamic",
      leverage: clampNumber(el.leverageInput.value, 1, 500, 200),
      accountEquity: clampNumber(
        el.accountEquityInput.value,
        10,
        10000000,
        300
      ),
      capital: clampNumber(el.capitalInput.value, 10, 10000000, 30),
      stopRoi: clampNumber(el.stopRoiInput.value, 1, 1000, 200),
      takeRoi: clampNumber(el.takeRoiInput.value, 1, 2000, 300),
      syncLiveEquity: el.syncLiveEquity.checked,
      theme: state.settings.theme || "deep-sea",
      themeUpdatedAt: Number(state.settings.themeUpdatedAt) || 0
    };
    persistState();
    updateRiskPanel();
  }

  function syncSettingsUI() {
    el.leverageInput.value = state.settings.leverage;
    el.leverageRange.value = state.settings.leverage;
    el.accountEquityInput.value = state.settings.accountEquity;
    el.capitalInput.value = state.settings.capital;
    el.syncLiveEquity.checked = state.settings.syncLiveEquity;
    el.stopRoiInput.value = state.settings.stopRoi;
    el.takeRoiInput.value = state.settings.takeRoi;
    document.querySelectorAll("#marginModeControl button").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.mode === state.settings.marginMode
      );
    });
    document.querySelectorAll("#stopModeControl button").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.stopMode === state.settings.stopMode
      );
    });
    el.stopRoiGroup.classList.toggle(
      "hidden",
      state.settings.stopMode === "dynamic"
    );
    applyTheme(state.settings.theme);
  }

  function applyProtectionPreset() {
    state.settings.leverage = 5;
    state.settings.stopRoi = 20;
    state.settings.takeRoi = 50;
    syncSettingsUI();
    persistState();
    updateRiskPanel();
    showToast("已切换到 5×、止损 20% ROI、止盈 50% ROI 的参考参数");
  }

  function setAppView(view) {
    state.view = ["terminal", "research", "review"].includes(view)
      ? view
      : "terminal";
    el.workspace.classList.toggle("research-mode", state.view === "research");
    el.workspace.classList.toggle("review-mode", state.view === "review");
    el.researchMain.classList.toggle("hidden", state.view !== "research");
    el.reviewMain.classList.toggle("hidden", state.view !== "review");
    document.querySelectorAll("[data-view]").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === state.view);
    });
    el.riskNav?.classList.remove("active");

    if (state.view === "research") {
      renderResearchHeader();
      updateResearchModelNote();
      setResearchPanel(state.researchPanel);
      if (state.researchPanel === "backtest" && state.candles.length) {
        runResearchBacktest({ quiet: true });
      }
    } else if (state.view === "review") {
      renderReviewModule();
    } else {
      window.requestAnimationFrame(() => {
        drawChart();
        updateChartLevels();
        runMarketScan();
      });
    }
  }

  function scanCacheKey(symbol, interval) {
    return `${symbol}:${interval}`;
  }

  async function getScanCandles(
    symbol,
    interval = state.interval,
    { force = false } = {}
  ) {
    if (
      !force &&
      symbol === state.selected &&
      interval === state.interval &&
      state.candles.length >= 60
    ) {
      return state.candles;
    }
    const key = scanCacheKey(symbol, interval);
    const cached = state.scan.cache.get(key);
    if (!force && cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    if (navigator.onLine === false) {
      throw new Error("网络未连接，无法获取实时K线");
    }
    const result = await apiFetch(
      `/api/candles?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=180`
    );
    const data = result.data;
    state.scan.cache.set(key, {
      data,
      expiresAt: Date.now() + 30000
    });
    return data;
  }

  async function runMarketScan({ manual = false } = {}) {
    if (state.scan.running) return;
    if (
      !manual &&
      state.scan.interval === state.interval &&
      state.scan.updatedAt &&
      Date.now() - state.scan.updatedAt < 25000
    ) {
      renderMarketScan();
      return;
    }
    state.scan.running = true;
    state.scan.interval = state.interval;
    const runToken = Date.now();
    state.scan.runToken = runToken;
    const symbols = [...state.watchlist];
    const results = new Map();
    symbols.forEach((symbol) => {
      const existing = state.scan.results.get(symbol);
      results.set(
        symbol,
        existing && existing.interval === state.interval
          ? { ...existing, loading: true }
          : {
              loading: true,
              interval: state.interval,
              direction: "loading",
              score: null,
              confidence: null,
              entry: null,
              stop: null,
              take: null,
              updatedAt: null,
              error: null
            }
      );
    });
    state.scan.results = results;
    renderMarketScan();

    let cursor = 0;
    const worker = async () => {
      while (cursor < symbols.length) {
        const symbol = symbols[cursor++];
        try {
          const candles = await getScanCandles(symbol);
          const snapshot = calculateStrategySnapshot(candles);
          if (!snapshot) throw new Error("有效K线不足");
          if (runToken !== state.scan.runToken) return;
          state.scan.results.set(symbol, {
            loading: false,
            interval: state.interval,
            direction: snapshot.direction,
            score: snapshot.score,
            confidence: snapshot.confidence,
            entry: snapshot.entry,
            stop: snapshot.stop,
            take: snapshot.take,
            price: candles.at(-1)?.close,
            updatedAt: Date.now(),
            error: null
          });
          processOpeningSignal({
            symbol,
            interval: state.interval,
            direction: snapshot.direction,
            score: snapshot.score,
            confidence: snapshot.confidence,
            entry: snapshot.entry,
            stop: snapshot.stop,
            take: snapshot.take,
            price: candles.at(-1)?.close,
            candleTime: candles.at(-1)?.time
          });
        } catch (error) {
          if (runToken !== state.scan.runToken) return;
          state.scan.results.set(symbol, {
            loading: false,
            interval: state.interval,
            direction: "error",
            score: null,
            confidence: null,
            entry: null,
            stop: null,
            take: null,
            updatedAt: null,
            error: error.message
          });
        }
        renderMarketScan();
      }
    };

    try {
      await Promise.all(
        Array.from(
          { length: Math.min(3, symbols.length) },
          () => worker()
        )
      );
      if (runToken === state.scan.runToken) {
        state.scan.updatedAt = Date.now();
        renderMarketScan();
        markDataSynced("多币种扫描");
        if (manual) showToast("多币种交易引擎扫描已刷新");
      }
    } finally {
      if (runToken === state.scan.runToken) {
        state.scan.running = false;
        renderMarketScan();
      }
    }
  }

  function renderMarketScan() {
    if (!el.marketScanRows) return;
    const symbols = [...state.watchlist];
    const directionText = {
      long: "偏多",
      short: "偏空",
      wait: "等待",
      loading: "分析中",
      error: "失败"
    };
    el.marketScanRows.innerHTML = symbols
      .map((symbol) => {
        const result = state.scan.results.get(symbol);
        const ready = result && !result.loading && !result.error;
        const direction = result?.direction || "loading";
        return `
          <tr data-scan-symbol="${escapeHtml(symbol)}">
            <td>
              <span class="scan-symbol">
                ${coinIconMarkup(baseAsset(symbol), "scan-coin")}
                ${escapeHtml(symbol)}
              </span>
            </td>
            <td>
              <span class="scan-direction ${direction}" title="${escapeHtml(result?.error || "")}">
                ${directionText[direction] || "等待"}
              </span>
            </td>
            <td>${ready && Number.isFinite(result.score) ? `${result.score >= 0 ? "+" : ""}${result.score}` : "--"}</td>
            <td>${ready && Number.isFinite(result.confidence) ? `${result.confidence}%` : "--"}</td>
            <td>${ready && result.entry ? formatPrice(result.entry) : "--"}</td>
            <td class="${ready ? "trade-loss" : ""}">${ready && result.stop ? formatPrice(result.stop) : "--"}</td>
            <td class="${ready ? "trade-profit" : ""}">${ready && result.take ? formatPrice(result.take) : "--"}</td>
            <td>${ready && result.updatedAt ? formatReviewDate(result.updatedAt) : result?.error ? "请求失败" : "分析中"}</td>
          </tr>
        `;
      })
      .join("");
    const readyCount = [...state.scan.results.values()].filter(
      (result) => !result.loading && !result.error
    ).length;
    el.marketScanMeta.textContent = state.scan.running
      ? `扫描中 · ${readyCount}/${symbols.length}`
      : state.scan.updatedAt
        ? `${readyCount}/${symbols.length} 成功 · ${formatReviewDate(
            state.scan.updatedAt
          )}`
        : "等待扫描";
  }

  function setResearchPanel(panel) {
    state.researchPanel = ["backtest", "live", "learning"].includes(panel)
      ? panel
      : "backtest";
    el.backtestResearchPanel.classList.toggle(
      "hidden",
      state.researchPanel !== "backtest"
    );
    el.liveResearchPanel.classList.toggle(
      "hidden",
      state.researchPanel !== "live"
    );
    el.learningPanel.classList.toggle(
      "hidden",
      state.researchPanel !== "learning"
    );
    document.querySelectorAll("[data-research-panel]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.researchPanel === state.researchPanel
      );
    });
    el.runResearchButton.classList.toggle(
      "hidden",
      state.researchPanel !== "backtest"
    );
    el.researchPageDescription.textContent =
      state.researchPanel === "live"
        ? "直接使用交易引擎给出的方向、信号分、结构止损和目标位做纸面交易，记录权益、回撤与复利可持续性。"
        : state.researchPanel === "learning"
          ? "使用时间隔离的历史样本训练自适应方向模型，并在新 K 线上持续记录预测、验证质量和权重变化。"
          : "在历史 K 线上验证进场、ATR 风控与手续费影响。结果为研究样本，不包含滑点和资金费率。";
    el.researchPageTitle.textContent =
      state.researchPanel === "live"
        ? "交易引擎 · 多因子"
        : state.researchPanel === "learning"
          ? "自适应学习模型"
          : el.researchStrategy.value === "breakout"
            ? "区间通道突破"
            : "EMA 趋势跟随";
    if (state.researchPanel === "live") {
      renderLiveTest();
    } else if (state.researchPanel === "learning") {
      ensureLearningModel();
    }
  }

  function renderResearchHeader() {
    el.researchSymbolBadge.textContent = state.selected;
    el.researchPageTitle.textContent =
      state.researchPanel === "live"
        ? "交易引擎 · 多因子"
        : state.researchPanel === "learning"
          ? "自适应学习模型"
          : el.researchStrategy.value === "breakout"
            ? "区间通道突破"
            : "EMA 趋势跟随";
    el.researchDataMeta.textContent = state.candles.length
      ? `${state.candles.length} 根 · ${state.interval}`
      : "等待K线";
  }

  function updateResearchModelNote() {
    el.researchPageTitle.textContent =
      el.researchStrategy.value === "breakout"
        ? "区间通道突破"
        : "EMA 趋势跟随";
    el.researchModelNote.textContent =
      el.researchStrategy.value === "breakout"
        ? "价格突破前 N 根K线高点时做多，跌破低点时做空；ATR 决定止损和止盈距离。"
        : "EMA 金叉/死叉触发方向，ATR 决定结构止损，达到设定盈亏比后止盈。";
  }

  function readResearchParams() {
    const fast = clampNumber(el.researchFastEma.value, 3, 100, 9);
    const slow = clampNumber(el.researchSlowEma.value, 5, 200, 21);
    if (fast >= slow) {
      throw new Error("快速 EMA 必须小于慢速 EMA");
    }
    return {
      strategy: el.researchStrategy.value,
      fast,
      slow,
      atrStop: clampNumber(el.researchAtrStop.value, 0.3, 8, 1.5),
      rewardRatio: clampNumber(
        el.researchRewardRatio.value,
        0.5,
        8,
        1.8
      ),
      lookback: clampNumber(el.researchLookback.value, 5, 120, 20),
      directionMode: el.researchDirectionMode.value,
      margin: clampNumber(el.researchMargin.value, 10, 100000, 30),
      leverage: clampNumber(el.researchLeverage.value, 1, 500, 200),
      initialEquity: clampNumber(
        el.researchEquity.value,
        10,
        10000000,
        300
      ),
      feeBps: clampNumber(el.researchFeeBps.value, 0, 100, 5)
    };
  }

  function runResearchBacktest({ quiet = false } = {}) {
    try {
      if (state.candles.length < 50) {
        throw new Error("K线数量不足，至少需要 50 根");
      }
      const params = readResearchParams();
      const candles = state.candles;
      const closes = candles.map((item) => item.close);
      const highs = candles.map((item) => item.high);
      const lows = candles.map((item) => item.low);
      const fastEma = emaSeries(closes, params.fast);
      const slowEma = emaSeries(closes, params.slow);
      const atr = atrSeries(candles, 14);
      const warmup = Math.min(
        candles.length - 10,
        Math.max(params.slow + 2, params.lookback + 2, 20)
      );
      const notional = params.margin * params.leverage;
      const roundTripFee = notional * (params.feeBps / 10000) * 2;
      let equity = params.initialEquity;
      let position = null;
      const trades = [];
      const curve = [{ time: candles[warmup].time, equity }];

      const closePosition = (index, exitPrice, reason) => {
        if (!position) return;
        const direction = position.side === "long" ? 1 : -1;
        const grossPnl =
          direction *
          notional *
          ((exitPrice - position.entry) / position.entry);
        const rawPnl = grossPnl - position.fee;
        const pnl = Math.max(rawPnl, -equity);
        equity += pnl;
        const trade = {
          side: position.side,
          entryTime: position.entryTime,
          exitTime: candles[index].time,
          entry: position.entry,
          exit: exitPrice,
          reason: rawPnl < pnl ? `${reason} · 账户归零` : reason,
          pnl,
          equityAfter: equity,
          returnPct: (pnl / params.margin) * 100,
          rMultiple: pnl / Math.max(position.riskAmount, 0.000001)
        };
        trades.push(trade);
        curve.push({ time: candles[index].time, equity });
        position = null;
      };

      for (let index = warmup; index < candles.length; index += 1) {
        const candle = candles[index];
        const hadPosition = Boolean(position);

        if (position) {
          let exitPrice = null;
          let reason = "";
          if (position.side === "long") {
            if (candle.low <= position.stop) {
              exitPrice = position.stop;
              reason = "ATR 止损";
            } else if (candle.high >= position.take) {
              exitPrice = position.take;
              reason = "目标止盈";
            }
          } else if (candle.high >= position.stop) {
            exitPrice = position.stop;
            reason = "ATR 止损";
          } else if (candle.low <= position.take) {
            exitPrice = position.take;
            reason = "目标止盈";
          }

          const emaExit =
            params.strategy === "ema" &&
            ((position.side === "long" &&
              fastEma[index] < slowEma[index] &&
              fastEma[index - 1] >= slowEma[index - 1]) ||
              (position.side === "short" &&
                fastEma[index] > slowEma[index] &&
                fastEma[index - 1] <= slowEma[index - 1]));
          if (!exitPrice && emaExit) {
            exitPrice = candle.close;
            reason = "反向信号";
          }
          if (exitPrice !== null) {
            closePosition(index, exitPrice, reason);
          }
        }

        if (!hadPosition && !position && equity > 0) {
          let signal = "";
          if (params.strategy === "ema") {
            if (
              fastEma[index - 1] <= slowEma[index - 1] &&
              fastEma[index] > slowEma[index]
            ) {
              signal = "long";
            } else if (
              fastEma[index - 1] >= slowEma[index - 1] &&
              fastEma[index] < slowEma[index]
            ) {
              signal = "short";
            }
          } else {
            const previousHigh = Math.max(
              ...highs.slice(index - params.lookback, index)
            );
            const previousLow = Math.min(
              ...lows.slice(index - params.lookback, index)
            );
            if (candle.close > previousHigh) signal = "long";
            else if (candle.close < previousLow) signal = "short";
          }
          if (params.directionMode === "long-only" && signal === "short") {
            signal = "";
          }

          if (signal) {
            const stopDistance = Math.max(
              atr[index] * params.atrStop,
              candle.close * 0.001
            );
            const takeDistance = stopDistance * params.rewardRatio;
            const direction = signal === "long" ? 1 : -1;
            position = {
              side: signal,
              entry: candle.close,
              entryTime: candle.time,
              stop: candle.close - direction * stopDistance,
              take: candle.close + direction * takeDistance,
              fee: roundTripFee,
              riskAmount: notional * (stopDistance / candle.close) + roundTripFee
            };
          }
        }

        if (equity <= 0) break;
      }

      if (position) {
        closePosition(
          candles.length - 1,
          candles.at(-1).close,
          "样本结束"
        );
      }

      const peakInfo = curve.reduce(
        (result, point) => {
          result.peak = Math.max(result.peak, point.equity);
          const drawdown = result.peak
            ? ((result.peak - point.equity) / result.peak) * 100
            : 0;
          result.maxDrawdown = Math.max(result.maxDrawdown, drawdown);
          return result;
        },
        { peak: params.initialEquity, maxDrawdown: 0 }
      );
      const wins = trades.filter((trade) => trade.pnl > 0);
      const losses = trades.filter((trade) => trade.pnl <= 0);
      const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl, 0);
      const grossLoss = Math.abs(
        losses.reduce((sum, trade) => sum + trade.pnl, 0)
      );
      const finalEquity = curve.at(-1)?.equity ?? params.initialEquity;
      const result = {
        params,
        trades,
        curve,
        finalEquity,
        netPnl: finalEquity - params.initialEquity,
        returnPct: ((finalEquity / params.initialEquity) - 1) * 100,
        maxDrawdown: peakInfo.maxDrawdown,
        winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
        wins: wins.length,
        losses: losses.length,
        profitFactor: grossLoss ? grossProfit / grossLoss : grossProfit ? null : 0,
        averageTrade: trades.length
          ? trades.reduce((sum, trade) => sum + trade.pnl, 0) / trades.length
          : 0,
        startTime: candles[warmup].time,
        endTime: candles.at(-1).time
      };
      state.research = { result, error: null };
      renderResearchResult(result);
      renderResearchHeader();
      if (!quiet) showToast("回测已按当前参数完成");
    } catch (error) {
      state.research = { result: null, error: error.message };
      renderResearchError(error.message);
      if (!quiet) showToast(error.message, "error");
    }
  }

  function renderResearchError(message) {
    el.researchEmpty.classList.remove("hidden");
    el.researchEmpty.querySelector("strong").textContent = "回测未运行";
    el.researchEmpty.querySelector("p").textContent = message;
    el.researchNetReturn.textContent = "--";
    el.researchMaxDrawdown.textContent = "--";
    el.researchWinRate.textContent = "--";
    el.researchProfitFactor.textContent = "--";
    el.researchTradeCount.textContent = "--";
    el.researchTradeRows.innerHTML = `
      <tr class="table-empty-row"><td colspan="7">${escapeHtml(message)}</td></tr>
    `;
  }

  function renderResearchResult(result) {
    const netPositive = result.netPnl >= 0;
    el.researchNetReturn.textContent = formatSigned(result.returnPct);
    el.researchNetReturn.className = netPositive ? "positive" : "negative";
    el.researchNetPnl.textContent = `${netPositive ? "+" : ""}${formatCompact(
      result.netPnl
    )} U`;
    el.researchMaxDrawdown.textContent = `-${result.maxDrawdown.toFixed(2)}%`;
    el.researchMaxDrawdown.className = result.maxDrawdown > 20 ? "negative" : "";
    el.researchWinRate.textContent = `${result.winRate.toFixed(1)}%`;
    el.researchWinLoss.textContent = `${result.wins} 胜 / ${result.losses} 负`;
    el.researchProfitFactor.textContent =
      result.profitFactor === null
        ? "∞"
        : result.profitFactor.toFixed(2);
    el.researchTradeCount.textContent = result.trades.length;
    el.researchAverageTrade.textContent = `平均每笔 ${formatCompact(
      result.averageTrade
    )} U`;
    el.researchTradeMeta.textContent = `${result.trades.length} 笔 · ${state.interval}`;
    el.researchPeriod.textContent = `${formatModuleDate(
      result.startTime
    )} → ${formatModuleDate(result.endTime)}`;
    el.researchChartSummary.textContent = `初始 ${formatCompact(
      result.params.initialEquity
    )} U · 期末 ${formatCompact(result.finalEquity)} U`;
    el.researchDataMeta.textContent = `${state.candles.length} 根 · ${state.interval}`;

    if (!result.trades.length) {
      el.researchEmpty.classList.remove("hidden");
      el.researchEmpty.querySelector("strong").textContent = "样本中没有交易信号";
      el.researchEmpty.querySelector("p").textContent =
        "尝试缩短均线周期、切换通道突破模型，或选择更长的时间周期。";
    } else {
      el.researchEmpty.classList.add("hidden");
      drawModuleEquityChart(el.researchEquityChart, result.curve);
    }

    el.researchTradeRows.innerHTML = result.trades.length
      ? [...result.trades]
          .reverse()
          .slice(0, 20)
          .map(
            (trade) => `
              <tr>
                <td class="${trade.side === "long" ? "side-long" : "side-short"}">
                  ${trade.side === "long" ? "做多" : "做空"}
                </td>
                <td>${formatModuleDate(trade.entryTime)}</td>
                <td>${formatPrice(trade.entry)}</td>
                <td>${formatModuleDate(trade.exitTime)}</td>
                <td>${formatPrice(trade.exit)}</td>
                <td>${escapeHtml(trade.reason)}</td>
                <td class="${trade.pnl >= 0 ? "trade-profit" : "trade-loss"}">
                  ${trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)} U
                </td>
              </tr>
            `
          )
          .join("")
      : `<tr class="table-empty-row"><td colspan="7">当前参数没有产生交易</td></tr>`;
  }

  function formatModuleDate(timestamp) {
    if (!Number.isFinite(Number(timestamp))) return "--";
    const detailed = !["1d", "1w", "1M"].includes(state.interval);
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "2-digit",
      day: "2-digit",
      ...(detailed
        ? { hour: "2-digit", minute: "2-digit" }
        : { year: "numeric" }),
      hour12: false
    })
      .format(new Date(timestamp))
      .replaceAll("/", "-");
  }

  function getEquityView(points, key) {
    if (!key || !state.equityViews[key] || points.length < 2) {
      return { start: 0, count: points.length, end: points.length };
    }
    const view = state.equityViews[key];
    const minimum = Math.min(3, points.length);
    const count = Math.round(
      clamp(view.count || points.length, minimum, points.length)
    );
    const start = Math.round(
      clamp(view.start || 0, 0, points.length - count)
    );
    view.count = count;
    view.start = start;
    return { start, count, end: start + count };
  }

  function updateEquityZoomUI(key, points) {
    if (!key || !state.equityViews[key]) return;
    const prefix = key === "live" ? "live" : "review";
    const label = el[`${prefix}ZoomLabel`];
    const zoomIn = el[`${prefix}ZoomIn`];
    const zoomOut = el[`${prefix}ZoomOut`];
    const reset = el[`${prefix}ZoomReset`];
    if (!label) return;
    const view = getEquityView(points, key);
    const full = view.count >= points.length;
    label.textContent = full ? "全览" : `${view.count}点`;
    zoomIn.disabled = view.count <= Math.min(3, points.length);
    zoomOut.disabled = full;
    reset.disabled = full && view.start === 0;
  }

  function resetEquityView(key) {
    const view = state.equityViews[key];
    if (!view) return;
    view.start = 0;
    view.count = 0;
    view.drag = null;
    view.hoverIndex = null;
    el[`${key}EquityTooltip`]?.classList.add("hidden");
  }

  function drawModuleEquityChart(canvas, points, options = {}) {
    if (!points || points.length < 2) return;
    const key = options.key || null;
    const view = getEquityView(points, key);
    const visible = points.slice(view.start, view.end);
    const { rect, scaleX, scaleY } = resizeCanvas(canvas);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    const width = rect.width;
    const height = rect.height;
    context.clearRect(0, 0, width, height);
    const plot = { left: 10, right: width - 48, top: 15, bottom: height - 24 };
    const values = visible.map((point) => point.equity);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = (max - min) * 0.14 || max * 0.01 || 1;
    const minValue = min - padding;
    const maxValue = max + padding;
    const range = maxValue - minValue || 1;
    const lineColor = options.color || "#7fb0ff";
    const fillColor = options.fillColor || "rgba(127, 176, 255, 0.13)";
    const x = (index) =>
      plot.left +
      (index / Math.max(1, visible.length - 1)) * (plot.right - plot.left);
    const y = (value) =>
      plot.top +
      ((maxValue - value) / range) * (plot.bottom - plot.top);

    context.font = '8px "Bahnschrift", sans-serif';
    context.textAlign = "left";
    for (let index = 0; index <= 4; index += 1) {
      const lineY = plot.top + ((plot.bottom - plot.top) / 4) * index;
      context.strokeStyle = "rgba(232, 237, 239, 0.06)";
      context.beginPath();
      context.moveTo(plot.left, lineY);
      context.lineTo(plot.right, lineY);
      context.stroke();
      context.fillStyle = "#5e6871";
      context.fillText(
        formatCompact(maxValue - (range / 4) * index),
        plot.right + 7,
        lineY + 3
      );
    }

    context.save();
    context.setLineDash([3, 4]);
    context.strokeStyle = "rgba(232, 237, 239, 0.16)";
    context.beginPath();
    context.moveTo(plot.left, y(points[0].equity));
    context.lineTo(plot.right, y(points[0].equity));
    context.stroke();
    context.restore();

    context.beginPath();
    visible.forEach((point, index) => {
      if (index === 0) context.moveTo(x(index), y(point.equity));
      else context.lineTo(x(index), y(point.equity));
    });
    context.lineWidth = 1.7;
    context.lineJoin = "round";
    context.strokeStyle = lineColor;
    context.stroke();

    context.lineTo(x(visible.length - 1), plot.bottom);
    context.lineTo(x(0), plot.bottom);
    context.closePath();
    const fill = context.createLinearGradient(0, plot.top, 0, plot.bottom);
    fill.addColorStop(0, fillColor);
    fill.addColorStop(1, "rgba(127, 176, 255, 0)");
    context.fillStyle = fill;
    context.fill();

    const hoverIndex = state.equityViews[key]?.hoverIndex;
    if (
      Number.isInteger(hoverIndex) &&
      hoverIndex >= view.start &&
      hoverIndex < view.end
    ) {
      const localIndex = hoverIndex - view.start;
      const hoverX = x(localIndex);
      const hoverY = y(visible[localIndex].equity);
      context.save();
      context.setLineDash([2, 3]);
      context.strokeStyle = "rgba(232, 237, 239, 0.32)";
      context.beginPath();
      context.moveTo(hoverX, plot.top);
      context.lineTo(hoverX, plot.bottom);
      context.moveTo(plot.left, hoverY);
      context.lineTo(plot.right, hoverY);
      context.stroke();
      context.restore();
      context.fillStyle = lineColor;
      context.beginPath();
      context.arc(hoverX, hoverY, 3.5, 0, Math.PI * 2);
      context.fill();
    }

    context.fillStyle = "#5e6871";
    context.textAlign = "center";
    [0, Math.floor(visible.length / 2), visible.length - 1].forEach((index) => {
      context.fillText(
        formatModuleDate(visible[index].time),
        clamp(x(index), 28, width - 55),
        height - 7
      );
    });
    updateEquityZoomUI(key, points);
  }

  function getEquityChartPoints(key) {
    return key === "live" ? state.liveCurve || [] : state.reviewCurve || [];
  }

  function enrichLiveCurve(session) {
    const candleByTime = new Map(
      state.candles.map((candle) => [candle.time, candle])
    );
    return (session?.curve || []).map((point) => ({
      ...point,
      price:
        point.price ??
        candleByTime.get(point.time)?.close ??
        session.lastSignal?.price
    }));
  }

  function showEquityTooltipAtPosition(key, clientX, clientY) {
    const canvas =
      key === "live" ? el.liveEquityChart : el.reviewEquityChart;
    const tooltip =
      key === "live" ? el.liveEquityTooltip : el.reviewEquityTooltip;
    const points = getEquityChartPoints(key);
    if (points.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const view = getEquityView(points, key);
    const plotLeft = 10;
    const plotWidth = Math.max(1, rect.width - 58);
    const ratio = clamp(
      (clientX - rect.left - plotLeft) / plotWidth,
      0,
      1
    );
    const localIndex = clamp(
      Math.round(ratio * Math.max(0, view.count - 1)),
      0,
      view.count - 1
    );
    const globalIndex = view.start + localIndex;
    const point = points[globalIndex];
    if (!point) return;
    state.equityViews[key].hoverIndex = globalIndex;

    const x = plotLeft + (localIndex / Math.max(1, view.count - 1)) * plotWidth;
    const visible = points.slice(view.start, view.end);
    const values = visible.map((item) => item.equity);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = (max - min) * 0.14 || max * 0.01 || 1;
    const minValue = min - padding;
    const maxValue = max + padding;
    const y =
      15 +
      ((maxValue - point.equity) / Math.max(1e-9, maxValue - minValue)) *
        (rect.height - 39);

    if (key === "live") {
      const session = state.liveTest;
      const previous = points[globalIndex - 1]?.equity;
      const change = previous ? point.equity - previous : 0;
      const returnPct = session
        ? ((point.equity / session.initialEquity) - 1) * 100
        : 0;
      const trade = session?.trades.find(
        (item) => Number(item.exitTime) === Number(point.time)
      );
      tooltip.innerHTML = `
        <div class="equity-tooltip-head">
          <time>${formatModuleDate(point.time)}</time>
          <strong>${formatCompact(point.equity)} U</strong>
        </div>
        <div class="equity-tooltip-row"><span>对应币价</span><b>${Number.isFinite(point.price) ? formatPrice(point.price) : "--"}</b></div>
        <div class="equity-tooltip-row"><span>累计收益</span><b class="${returnPct >= 0 ? "up" : "down"}">${formatSigned(returnPct)}</b></div>
        <div class="equity-tooltip-row"><span>权益变化</span><b class="${change >= 0 ? "up" : "down"}">${change >= 0 ? "+" : ""}${formatCompact(change)} U</b></div>
        ${
          trade
            ? `<div class="equity-tooltip-row"><span>${trade.side === "long" ? "做多" : "做空"} ${escapeHtml(session.symbol)}</span><b class="${trade.pnl >= 0 ? "up" : "down"}">${trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)} U</b></div>`
            : ""
        }
      `;
    } else {
      const trade = point.trade;
      const initial = state.settings.accountEquity;
      const returnPct = ((point.equity / initial) - 1) * 100;
      tooltip.innerHTML = `
        <div class="equity-tooltip-head">
          <time>${formatModuleDate(point.time)}</time>
          <strong>${formatCompact(point.equity)} U</strong>
        </div>
        <div class="equity-tooltip-row"><span>累计收益</span><b class="${returnPct >= 0 ? "up" : "down"}">${formatSigned(returnPct)}</b></div>
        ${
          trade
            ? `
              <div class="equity-tooltip-row"><span>${escapeHtml(trade.symbol)} · ${trade.side === "long" ? "做多" : "做空"}</span><b class="${trade.pnl >= 0 ? "up" : "down"}">${trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)} U</b></div>
              <div class="equity-tooltip-row"><span>入场 → 出场</span><b>${formatPrice(trade.entry)} → ${formatPrice(trade.exit)}</b></div>
              <div class="equity-tooltip-row"><span>${escapeHtml(trade.tag || "交易")}</span><b class="${trade.rMultiple >= 0 ? "up" : "down"}">${trade.rMultiple >= 0 ? "+" : ""}${trade.rMultiple.toFixed(2)} R</b></div>
            `
            : '<div class="equity-tooltip-row"><span>时点</span><b>初始权益</b></div>'
        }
      `;
    }

    const tooltipWidth = 205;
    const left =
      x > rect.width / 2 ? Math.max(5, x - tooltipWidth - 10) : x + 12;
    const top = clamp(clientY - rect.top - 34, 8, rect.height - 112);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.classList.remove("hidden");
    redrawEquityChart(key);
  }

  function hideEquityTooltip(key) {
    state.equityViews[key].hoverIndex = null;
    const tooltip =
      key === "live" ? el.liveEquityTooltip : el.reviewEquityTooltip;
    tooltip.classList.add("hidden");
    redrawEquityChart(key);
  }

  function redrawEquityChart(key) {
    const points = getEquityChartPoints(key);
    if (points.length < 2) return;
    const canvas =
      key === "live" ? el.liveEquityChart : el.reviewEquityChart;
    const options =
      key === "review"
        ? {
            key,
            color:
              state.reviewFilter === "win"
                ? "#64d4ac"
                : state.reviewFilter === "loss"
                  ? "#ff6969"
                  : "#7fb0ff",
            fillColor:
              state.reviewFilter === "win"
                ? "rgba(100, 212, 172, 0.13)"
                : state.reviewFilter === "loss"
                  ? "rgba(255, 105, 105, 0.12)"
                  : "rgba(127, 176, 255, 0.13)"
          }
        : { key };
    drawModuleEquityChart(canvas, points, options);
  }

  function zoomEquityChart(key, scale, anchorRatio = 0.5) {
    const points = getEquityChartPoints(key);
    if (points.length < 2) return;
    const view = getEquityView(points, key);
    const minimum = Math.min(3, points.length);
    const nextCount = Math.round(
      clamp(view.count * scale, minimum, points.length)
    );
    if (nextCount === view.count) return;
    const ratio = clamp(anchorRatio, 0, 1);
    const anchorIndex = view.start + ratio * view.count;
    state.equityViews[key].count = nextCount;
    state.equityViews[key].start = Math.round(
      clamp(anchorIndex - ratio * nextCount, 0, points.length - nextCount)
    );
    state.equityViews[key].hoverIndex = null;
    el[`${key}EquityTooltip`]?.classList.add("hidden");
    redrawEquityChart(key);
  }

  function handleEquityWheel(event, key) {
    event.preventDefault();
    const canvas =
      key === "live" ? el.liveEquityChart : el.reviewEquityChart;
    const rect = canvas.getBoundingClientRect();
    const ratio = clamp(
      (event.clientX - rect.left - 10) / Math.max(1, rect.width - 58),
      0,
      1
    );
    zoomEquityChart(key, event.deltaY < 0 ? 0.8 : 1.25, ratio);
  }

  function bindEquityChartInteraction(key) {
    const canvas =
      key === "live" ? el.liveEquityChart : el.reviewEquityChart;
    const stage =
      key === "live" ? el.liveEquityChart.closest(".live-chart-stage") : el.reviewEquityChart.closest(".review-chart-stage");
    canvas.addEventListener(
      "wheel",
      (event) => handleEquityWheel(event, key),
      { passive: false }
    );
    canvas.addEventListener("dblclick", () => {
      resetEquityView(key);
      redrawEquityChart(key);
    });
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      showEquityTooltipAtPosition(key, event.clientX, event.clientY);
      const points = getEquityChartPoints(key);
      const view = getEquityView(points, key);
      if (view.count >= points.length) return;
      state.equityViews[key].drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        initialStart: view.start
      };
      stage?.classList.add("is-dragging");
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Embedded browsers may not expose pointer capture.
      }
    });
    canvas.addEventListener("pointermove", (event) => {
      const points = getEquityChartPoints(key);
      const viewState = state.equityViews[key];
      if (!points.length) return;
      if (!viewState.drag) {
        showEquityTooltipAtPosition(key, event.clientX, event.clientY);
        return;
      }
      const view = getEquityView(points, key);
      const rect = canvas.getBoundingClientRect();
      const stepWidth = Math.max(1, (rect.width - 58) / view.count);
      const delta = Math.round(
        (viewState.drag.startX - event.clientX) / stepWidth
      );
      viewState.start = Math.round(
        clamp(
          viewState.drag.initialStart + delta,
          0,
          Math.max(0, points.length - view.count)
        )
      );
      redrawEquityChart(key);
    });
    const endDrag = () => {
      state.equityViews[key].drag = null;
      stage?.classList.remove("is-dragging");
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("pointerleave", () => {
      if (!state.equityViews[key].drag) hideEquityTooltip(key);
    });
  }

  function saveLiveTest(session = state.liveTest) {
    if (session) {
      const key = `${session.symbol}:${session.interval}`;
      if (state.liveTests[key] === session) {
        state.liveTests[key] = session;
      }
    }
    writeBusinessItem(
      STORAGE_KEYS.liveTests,
      JSON.stringify(state.liveTests)
    );
    if (state.liveTest) {
      writeBusinessItem(
        STORAGE_KEYS.liveTest,
        JSON.stringify(state.liveTest)
      );
    } else {
      removeBusinessItem(STORAGE_KEYS.liveTest);
    }
    broadcastSync("live");
    window.AxiomCloud?.queueSave("live");
  }

  function liveSessionKey(session) {
    return session ? `${session.symbol}:${session.interval}` : "";
  }

  function ensureLivePositionHistory(session) {
    if (!Array.isArray(session.positionHistory)) {
      session.positionHistory = [];
    }
    if (!session.positionHistory.length && session.trades?.length) {
      session.positionHistory = session.trades.map((trade, index) => ({
        id: `migrated-${index}-${trade.entryTime}`,
        side: trade.side,
        status: "closed",
        symbol: session.symbol,
        interval: session.interval,
        openedAt: trade.entryTime,
        closedAt: trade.exitTime,
        entry: trade.entry,
        initialStop: null,
        stop: null,
        take: null,
        exit: trade.exit,
        leverage: session.params?.leverage || 20,
        margin: trade.margin,
        notional: trade.notional,
        pnl: trade.pnl,
        returnPct: trade.returnPct,
        rMultiple: trade.rMultiple,
        exitReason: trade.reason,
        score: null,
        confidence: null,
        events: [
          {
            time: trade.entryTime,
            type: "open",
            text: "历史开仓记录迁移"
          },
          {
            time: trade.exitTime,
            type: "close",
            text: `平仓：${trade.reason}`
          }
        ]
      }));
    }
    if (
      session.position &&
      !session.position.historyId
    ) {
      const historyId = `position-${session.position.entryTime}`;
      session.position.historyId = historyId;
      session.positionHistory.unshift({
        id: historyId,
        side: session.position.side,
        status: "open",
        symbol: session.symbol,
        interval: session.interval,
        openedAt: session.position.entryTime,
        closedAt: null,
        entry: session.position.entry,
        initialStop: session.position.stop,
        stop: session.position.stop,
        take: session.position.take,
        exit: null,
        leverage: session.params?.leverage || 20,
        margin: session.position.margin,
        notional: session.position.notional,
        pnl: 0,
        returnPct: 0,
        rMultiple: 0,
        exitReason: "",
        score: null,
        confidence: null,
        events: [
          {
            time: session.position.entryTime,
            type: "open",
            text: "当前持仓迁移"
          }
        ]
      });
    }
    return session.positionHistory;
  }

  function liveStrategyName(params) {
    if (params.source === "engine") return "交易引擎 · 多因子";
    return params.strategy === "breakout"
      ? "区间通道突破"
      : "EMA 趋势跟随";
  }

  function getLiveDraftParams() {
    return {
      source: "engine",
      strategy: "engine",
      fast: 9,
      slow: 21,
      atrStop: 1.35,
      rewardRatio: 2.35 / 1.35,
      lookback: 20,
      directionMode: "long-short",
      leverage: clampNumber(el.liveLeverage.value, 1, 500, 200),
      riskPct: clampNumber(el.liveRiskPct.value, 0.1, 10, 1),
      marginMode:
        document.querySelector("#liveMarginModeControl .active")?.dataset
          .liveMarginMode || "fixed",
      marginPct: clampNumber(el.liveMarginPct.value, 1, 100, 10),
      fixedMargin: clampNumber(el.liveFixedMargin.value, 1, 100000, 30),
      compounding:
        document.querySelector("#liveCompoundModeControl .active")?.dataset
          .liveCompound !== "false",
      initialEquity: clampNumber(
        el.researchEquity.value,
        10,
        10000000,
        300
      ),
      feeBps: clampNumber(el.researchFeeBps.value, 0, 100, 5)
    };
  }

  function createLiveSession(symbol, interval, candles, params) {
    const closedCandles = candles.slice(0, -1);
    if (closedCandles.length < 60) {
      throw new Error(`${symbol} 已收盘K线不足 60 根`);
    }
    const startTime = Date.now();
    const session = {
      id: `live-${symbol}-${startTime}`,
      status: "running",
      symbol,
      interval,
      startedAt: startTime,
      engineActivatedAt: startTime,
      engineBaselineEvaluated: false,
      lastProcessedTime: closedCandles.at(-2).time,
      lastFetchedAt: startTime,
      lastFetchError: null,
      params: { ...params },
      initialEquity: params.initialEquity,
      equity: params.initialEquity,
      peakEquity: params.initialEquity,
      maxDrawdown: 0,
      position: null,
      positionHistory: [],
      trades: [],
      curve: [
        {
          time: closedCandles.at(-1).time,
          equity: params.initialEquity,
          price: closedCandles.at(-1).close
        }
      ],
      assessmentHistory: [],
      lastSignal: null,
      lastAssessmentKey: ""
    };
    state.liveTests[liveSessionKey(session)] = session;
    return session;
  }

  function liveSessionViewState(session) {
    if (session.status !== "running") return "paused";
    if (session.position) return "position";
    return "waiting";
  }

  function liveSessionMarkedEquity(session) {
    return Number(session.curve.at(-1)?.equity ?? session.equity ?? 0);
  }

  function renderLiveMonitor() {
    if (!el.liveSessionList) return;
    const order = new Map(
      state.watchlist.map((symbol, index) => [symbol, index])
    );
    const sessions = Object.values(state.liveTests).sort((a, b) => {
      const symbolDiff =
        (order.get(a.symbol) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.symbol) ?? Number.MAX_SAFE_INTEGER);
      if (symbolDiff) return symbolDiff;
      return String(a.symbol).localeCompare(String(b.symbol));
    });
    const filtered = sessions.filter((session) => {
      if (state.liveSessionFilter === "all") return true;
      return liveSessionViewState(session) === state.liveSessionFilter;
    });
    const runningCount = sessions.filter(
      (session) => session.status === "running"
    ).length;
    const positionCount = sessions.filter(
      (session) => session.position
    ).length;
    const tradeCount = sessions.reduce(
      (sum, session) => sum + (session.trades?.length || 0),
      0
    );
    const errorCount = sessions.filter(
      (session) => session.lastFetchError
    ).length;

    if (el.liveFleetTotal) el.liveFleetTotal.textContent = sessions.length;
    if (el.liveFleetActive) el.liveFleetActive.textContent = runningCount;
    if (el.liveFleetPositions) {
      el.liveFleetPositions.textContent = positionCount;
    }
    if (el.liveFleetTrades) el.liveFleetTrades.textContent = tradeCount;
    if (el.liveFleetMeta) {
      el.liveFleetMeta.textContent =
        `${sessions.length} 条线路 · ${filtered.length} 条显示` +
        (errorCount ? ` · ${errorCount} 条更新异常` : "");
    }
    if (el.liveFleetRefreshMeta) {
      el.liveFleetRefreshMeta.textContent = state.liveMonitor.running
        ? "后台线路同步中"
        : state.liveMonitor.lastRefreshAt
          ? `最近同步 ${formatModuleDate(state.liveMonitor.lastRefreshAt)}`
          : "等待首次同步";
    }
    document.querySelectorAll("[data-live-session-filter]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.liveSessionFilter === state.liveSessionFilter
      );
    });
    if (el.pauseAllLiveTestsButton) {
      el.pauseAllLiveTestsButton.disabled = runningCount === 0;
    }
    if (el.refreshAllLiveTestsButton) {
      el.refreshAllLiveTestsButton.disabled =
        state.liveMonitor.running || !sessions.length;
    }

    if (!filtered.length) {
      el.liveSessionList.innerHTML = `
        <div class="live-session-empty">
          <strong>${sessions.length ? "当前分类暂无线路" : "尚未建立多币种监控"}</strong>
          <span>${sessions.length ? "切换分类查看其他运行线路。" : "点击“绑定并启动全部”为当前周期下的自选币建立独立纸面会话。"}</span>
        </div>
      `;
      return;
    }

    const stateText = {
      waiting: "等待信号",
      position: "持仓中",
      paused: "已暂停"
    };
    el.liveSessionList.innerHTML = filtered
      .map((session) => {
        const sessionState = liveSessionViewState(session);
        const key = liveSessionKey(session);
        const selected = state.liveTest === session;
        const markedEquity = liveSessionMarkedEquity(session);
        const returnPct =
          session.initialEquity > 0
            ? ((markedEquity / session.initialEquity) - 1) * 100
            : 0;
        const side = session.position?.side || session.lastSignal?.side;
        const model =
          state.learning.models[learningKey(session.symbol, session.interval)];
        const learningDirection = model
          ? model.latestProbability >= state.learning.threshold
            ? "偏多"
            : model.latestProbability <= 1 - state.learning.threshold
              ? "偏空"
              : "等待"
          : "未训练";
        return `
          <article class="live-session-item ${selected ? "selected" : ""}" data-live-session-key="${escapeHtml(key)}">
            <button
              class="live-session-main"
              type="button"
              data-live-session-action="activate"
              data-session-key="${escapeHtml(key)}"
              aria-label="查看 ${escapeHtml(session.symbol)} ${escapeHtml(session.interval)} 线路"
            >
              <span class="live-session-symbol">
                ${coinIconMarkup(baseAsset(session.symbol), "live-coin")}
                <span>
                  <strong>${escapeHtml(session.symbol)}</strong>
                  <small>${escapeHtml(session.interval)} · ${liveStrategyName(session.params)}</small>
                </span>
              </span>
              <span class="live-session-state ${sessionState}">
                ${stateText[sessionState]}
              </span>
              <span>
                <small>实时权益</small>
                <strong class="${returnPct >= 0 ? "positive" : "negative"}">${formatCompact(markedEquity)} U</strong>
              </span>
              <span>
                <small>方向 / 模型</small>
                <strong class="${side === "long" ? "positive" : side === "short" ? "negative" : ""}">
                  ${side === "long" ? "多" : side === "short" ? "空" : "等待"} · ${learningDirection}
                </strong>
              </span>
              <span>
                <small>保证金 / 杠杆</small>
                <strong>${formatCompact(session.position?.margin ?? session.params.fixedMargin ?? 30)}U / ${session.params.leverage}×</strong>
              </span>
              <span>
                <small>交易 / 更新时间</small>
                <strong>${session.trades.length} 笔 · ${session.lastFetchedAt ? formatModuleDate(session.lastFetchedAt) : "--"}</strong>
              </span>
            </button>
            <div class="live-session-actions">
              <button
                type="button"
                data-live-session-action="toggle"
                data-session-key="${escapeHtml(key)}"
              >
                ${session.status === "running" ? "暂停" : "继续"}
              </button>
              <button
                type="button"
                data-live-session-action="market"
                data-session-key="${escapeHtml(key)}"
              >
                查看行情
              </button>
            </div>
            ${
              session.lastFetchError
                ? `<p class="live-session-error">${escapeHtml(session.lastFetchError)}</p>`
                : ""
            }
          </article>
        `;
      })
      .join("");
  }

  async function refreshLiveSessionData(session, { force = false } = {}) {
    const candles = await getScanCandles(session.symbol, session.interval, {
      force
    });
    if (state.learning.enabled) {
      ensureLearningModel({
        symbol: session.symbol,
        interval: session.interval,
        candles,
        render: false
      });
    }
    session.lastFetchedAt = Date.now();
    session.lastFetchError = null;
    updateLiveTestFromCandles(session, candles, { render: false });
    return candles;
  }

  async function refreshLiveSessions({ manual = false, force = false } = {}) {
    if (state.liveMonitor.running) return false;
    const sessions = Object.values(state.liveTests).filter(
      (session) => session.status === "running"
    );
    if (!sessions.length) {
      renderLiveMonitor();
      if (manual) showToast("当前没有运行中的实时线路", "error");
      return false;
    }
    sessions.sort(
      (a, b) =>
        Number(a.lastFetchedAt || a.startedAt || 0) -
        Number(b.lastFetchedAt || b.startedAt || 0)
    );
    state.liveMonitor.running = true;
    state.liveMonitor.error = null;
    renderLiveMonitor();
    let cursor = 0;
    let succeeded = 0;
    const failures = [];
    const worker = async () => {
      while (cursor < sessions.length) {
        const session = sessions[cursor++];
        try {
          await refreshLiveSessionData(session, { force });
          succeeded += 1;
        } catch (error) {
          session.lastFetchError = error.message;
          failures.push(`${session.symbol} ${session.interval}`);
        }
      }
    };
    try {
      await Promise.all(
        Array.from(
          { length: Math.min(3, sessions.length) },
          () => worker()
        )
      );
      state.liveMonitor.lastRefreshAt = Date.now();
      state.liveMonitor.error = failures.length ? failures.join("、") : null;
      saveLiveTest();
      renderLiveTest();
      renderLiveMonitor();
      markDataSynced("实时验证线路");
      if (manual) {
        showToast(
          failures.length
            ? `已刷新 ${succeeded} 条线路，${failures.length} 条稍后自动重试`
            : `${succeeded} 条实时线路已刷新`,
          failures.length ? "error" : "info"
        );
      }
      return true;
    } finally {
      state.liveMonitor.running = false;
      renderLiveMonitor();
    }
  }

  function startLiveTest() {
    try {
      const params = getLiveDraftParams();
      const session = createLiveSession(
        state.selected,
        state.interval,
        state.candles,
        params
      );
      state.liveTest = session;
      saveLiveTest(session);
      refreshLiveSessionData(session).catch(() => {
        updateLiveTestFromCandles(session, state.candles);
      });
      renderLiveTest();
      showToast("交易引擎实时验证已启动，将按新收盘K线持续记录");
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function toggleLiveTest() {
    if (!state.liveTest) {
      startLiveTest();
      return;
    }
    if (state.liveTest.status === "running") {
      state.liveTest.status = "paused";
      saveLiveTest();
      renderLiveTest();
      showToast("实时验证已暂停，记录已保留");
      return;
    }
    if (state.liveTest.equity <= 0) {
      showToast("当前线路权益已归零，请清除记录后重新启动", "error");
      return;
    }
    state.liveTest.status = "running";
    saveLiveTest();
    renderLiveTest();
    try {
      await refreshLiveSessionData(state.liveTest);
    } catch (error) {
      state.liveTest.lastFetchError = error.message;
      saveLiveTest();
      renderLiveTest();
    }
    showToast("实时验证已继续");
  }

  async function startAllLiveTests() {
    const button = el.startAllLiveTestsButton;
    if (!button || button.disabled) return;
    button.disabled = true;
    const params = getLiveDraftParams();
    const symbols = [...state.watchlist];
    const keys = symbols.map((symbol) => `${symbol}:${state.interval}`);
    const missing = symbols.filter(
      (symbol) => !state.liveTests[`${symbol}:${state.interval}`]
    );
    let cursor = 0;
    let started = 0;
    let firstCreatedSession = null;
    const failures = [];
    const worker = async () => {
      while (cursor < missing.length) {
        const symbol = missing[cursor++];
        try {
          const candles = await getScanCandles(symbol, state.interval);
          const session = createLiveSession(
            symbol,
            state.interval,
            candles,
            params
          );
          if (!firstCreatedSession) firstCreatedSession = session;
          started += 1;
        } catch (error) {
          failures.push(`${symbol}: ${error.message}`);
        }
      }
    };
    try {
      symbols.forEach((symbol, index) => {
        const session = state.liveTests[keys[index]];
        if (session && session.status !== "running" && session.equity > 0) {
          session.status = "running";
        }
      });
      await Promise.all(
        Array.from(
          { length: Math.min(3, missing.length) },
          () => worker()
        )
      );
      if (
        firstCreatedSession &&
        (!state.liveTest ||
          !Object.values(state.liveTests).includes(state.liveTest))
      ) {
        state.liveTest = firstCreatedSession;
      }
      saveLiveTest();
      renderLiveTest();
      await refreshLiveSessions({ force: false });
      showToast(
        failures.length
          ? `新增 ${started} 条线路，${failures.length} 条建立失败`
          : `已绑定并启动 ${symbols.length} 个币种监控会话`,
        failures.length ? "error" : "info"
      );
    } finally {
      button.disabled = false;
      renderLiveMonitor();
    }
  }

  function pauseAllLiveTests() {
    Object.values(state.liveTests).forEach((session) => {
      if (session.status === "running") session.status = "paused";
    });
    saveLiveTest();
    renderLiveTest();
    showToast("全部实时线路已暂停，权益和持仓记录已保留");
  }

  async function activateLiveSession(key, { openMarket = false } = {}) {
    const session = state.liveTests[key];
    if (!session) return;
    state.liveTest = session;
    if (openMarket) {
      state.interval = session.interval;
      document.querySelectorAll("[data-interval]").forEach((button) => {
        button.classList.toggle(
          "active",
          button.dataset.interval === session.interval
        );
      });
      await selectMarket(session.symbol);
      state.liveTest = state.liveTests[key] || session;
    }
    renderLiveTest();
    renderLiveMonitor();
  }

  async function toggleLiveSession(key) {
    const session = state.liveTests[key];
    if (!session) return;
    if (session.status === "running") {
      session.status = "paused";
      saveLiveTest();
      renderLiveTest();
      return;
    }
    if (session.equity <= 0) {
      showToast("该线路权益已归零，请清除记录后重新启动", "error");
      return;
    }
    session.status = "running";
    saveLiveTest();
    state.liveTest = session;
    renderLiveTest();
    try {
      await refreshLiveSessionData(session);
    } catch (error) {
      session.lastFetchError = error.message;
      saveLiveTest();
    }
    renderLiveTest();
  }

  function resetLiveTest() {
    if (
      state.liveTest &&
      !window.confirm("清除当前实时验证记录？此操作无法撤销。")
    ) {
      return;
    }
    const key = liveSessionKey(state.liveTest);
    if (key) {
      state.liveTest.status = "paused";
      delete state.liveTests[key];
    }
    state.liveTest =
      Object.values(state.liveTests).sort(
        (a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0)
      )[0] || null;
    saveLiveTest();
    renderLiveTest();
    showToast("实时验证记录已清除");
  }

  async function refreshLiveTestData() {
    const button = el.refreshLiveTestButton;
    if (button.disabled) return;
    button.disabled = true;
    button.classList.add("is-refreshing");
    try {
      await Promise.allSettled([
        refreshTickers({ manual: true }),
        loadCandles({ silent: true })
      ]);
      await refreshLiveSessions({ manual: true, force: true });
      renderLiveTest();
    } finally {
      button.disabled = false;
      button.classList.remove("is-refreshing");
    }
  }

  function updateLiveMarginModeUI(mode) {
    const normalized = mode === "percent" ? "percent" : "fixed";
    document.querySelectorAll("[data-live-margin-mode]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.liveMarginMode === normalized
      );
    });
    el.liveMarginPctGroup.classList.toggle(
      "hidden",
      normalized !== "percent"
    );
    el.liveFixedMarginGroup.classList.toggle(
      "hidden",
      normalized !== "fixed"
    );
  }

  function updateLiveCompoundingUI(enabled) {
    document.querySelectorAll("[data-live-compound]").forEach((button) => {
      button.classList.toggle(
        "active",
        (button.dataset.liveCompound === "true") === Boolean(enabled)
      );
    });
  }

  function applyLiveParametersToSession() {
    const session = state.liveTest;
    if (!session) return;
    const marginMode =
      document.querySelector("#liveMarginModeControl .active")?.dataset
        .liveMarginMode || "fixed";
    const compounding =
      document.querySelector("#liveCompoundModeControl .active")?.dataset
        .liveCompound !== "false";
    session.params = {
      ...session.params,
      leverage: clampNumber(el.liveLeverage.value, 1, 500, 200),
      riskPct: clampNumber(el.liveRiskPct.value, 0.1, 10, 1),
      marginMode,
      marginPct: clampNumber(el.liveMarginPct.value, 1, 100, 10),
      fixedMargin: clampNumber(
        el.liveFixedMargin.value,
        1,
        100000,
        30
      ),
      compounding
    };
    saveLiveTest();
    renderLiveTest();
  }

  function getLiveEquityForSync() {
    const session = state.liveTest;
    if (!session) return null;
    const price =
      state.tickers.get(session.symbol)?.price ||
      (session.symbol === state.selected &&
      session.interval === state.interval
        ? state.candles.at(-1)?.close
        : null) ||
      session.lastSignal?.price ||
      session.curve.at(-1)?.price;
    const unrealized =
      session.position && Number.isFinite(Number(price))
        ? (session.position.side === "long" ? 1 : -1) *
            session.position.notional *
            ((Number(price) - session.position.entry) / session.position.entry) -
          session.position.fee
        : 0;
    return Math.max(10, Number(session.equity) + unrealized);
  }

  function syncRiskEquityFromLive({ force = false } = {}) {
    if (!state.liveTest || (!force && !state.settings.syncLiveEquity)) return;
    const equity = getLiveEquityForSync();
    if (!Number.isFinite(equity)) return;
    const value = Math.round(equity * 100) / 100;
    if (
      !force &&
      Math.abs(Number(state.settings.accountEquity) - value) < 0.01
    ) {
      return;
    }
    state.settings.accountEquity = value;
    el.accountEquityInput.value = value;
    el.researchEquity.value = value;
    persistState();
    updateRiskPanel();
  }

  function assessLiveTest(session) {
    const trades = session.trades || [];
    const wins = trades.filter((trade) => trade.pnl > 0);
    const losses = trades.filter((trade) => trade.pnl <= 0);
    const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl, 0);
    const grossLoss = Math.abs(
      losses.reduce((sum, trade) => sum + trade.pnl, 0)
    );
    const profitFactor = grossLoss
      ? grossProfit / grossLoss
      : grossProfit
        ? Infinity
        : 0;
    let lossStreak = 0;
    for (let index = trades.length - 1; index >= 0; index -= 1) {
      if (trades[index].pnl <= 0) lossStreak += 1;
      else break;
    }
    const checks = [
      {
        label: "样本数量 ≥ 5",
        pass: trades.length >= 5,
        value: `${trades.length} 笔`
      },
      {
        label: "最大回撤 ≤ 15%",
        pass: session.maxDrawdown <= 15,
        value: `${session.maxDrawdown.toFixed(1)}%`
      },
      {
        label: "盈亏因子 ≥ 1.2",
        pass: profitFactor >= 1.2,
        value: Number.isFinite(profitFactor)
          ? profitFactor.toFixed(2)
          : "∞"
      },
      {
        label: "连续亏损 ≤ 2",
        pass: lossStreak <= 2,
        value: `${lossStreak} 笔`
      }
    ];

    let status = "observing";
    let label = "样本收集中";
    let text = `已记录 ${trades.length} 笔交易。至少 5 笔后才会判断持续复利条件。`;
    if (session.equity <= 0 || session.maxDrawdown >= 35) {
      status = "unstable";
      label = "当前不可持续";
      text =
        "账户权益或最大回撤已经越过风险边界，当前仓位和参数不适合继续复利。";
    } else if (trades.length >= 5 && checks.every((check) => check.pass)) {
      status = "sustainable";
      label = "具备继续验证条件";
      text =
        "当前样本满足回撤、盈亏因子和连续亏损约束，可继续纸面验证；这不代表未来收益保证。";
    } else if (trades.length >= 5) {
      label = "暂不稳定";
      text =
        "样本已经形成，但仍有一项或多项复利约束未通过，建议继续观察或降低风险预算。";
    }
    return { status, label, text, checks, profitFactor, lossStreak };
  }

  function learningKey(symbol = state.selected, interval = state.interval) {
    return `${symbol}:${interval}`;
  }

  function persistLearning() {
    const modelEntries = Object.entries(state.learning.models)
      .sort(
        (a, b) =>
          Number(b[1]?.trainedAt || 0) - Number(a[1]?.trainedAt || 0)
      )
      .slice(0, 36);
    state.learning.models = Object.fromEntries(modelEntries);
    for (const key of Object.keys(state.learning.logs)) {
      state.learning.logs[key] = (
        Array.isArray(state.learning.logs[key])
          ? state.learning.logs[key]
          : []
      ).slice(0, 80);
    }
    writeBusinessItem(
      STORAGE_KEYS.learning,
      JSON.stringify(state.learning)
    );
    broadcastSync("learning");
    window.AxiomCloud?.queueSave("learning");
  }

  function sigmoid(value) {
    const bounded = clamp(value, -20, 20);
    return 1 / (1 + Math.exp(-bounded));
  }

  function learningFeatureContext(candles) {
    const closes = candles.map((item) => item.close);
    const volumes = candles.map((item) => item.volume);
    return {
      candles,
      closes,
      volumes,
      ema9: emaSeries(closes, 9),
      ema21: emaSeries(closes, 21),
      ema55: emaSeries(closes, 55),
      rsi: rsiSeries(closes, 14),
      atr: atrSeries(candles, 14),
      macd: macdSeries(closes).histogram
    };
  }

  function learningFeatureAt(context, index) {
    const atr = Math.max(context.atr[index] || context.closes[index] * 0.004, 1e-9);
    const volumeBase =
      context.volumes
        .slice(Math.max(0, index - 20), index)
        .reduce((sum, value) => sum + value, 0) / Math.max(1, Math.min(20, index));
    return [
      clamp((context.ema9[index] - context.ema21[index]) / atr, -1.8, 1.8) / 1.8,
      clamp((context.closes[index] - context.ema55[index]) / atr, -2, 2) / 2,
      clamp((context.macd[index] || 0) / atr, -1.8, 1.8) / 1.8,
      clamp(((context.rsi[index] || 50) - 50) / 50, -1, 1),
      volumeBase
        ? clamp(context.volumes[index] / volumeBase - 1, -1.5, 1.5) / 1.5
        : 0,
      clamp(
        (context.candles[index].close - context.candles[index].open) / atr,
        -1.5,
        1.5
      ) / 1.5,
      clamp(
        (context.closes[index] -
          context.closes[Math.max(0, index - 3)]) /
          atr,
        -2,
        2
      ) / 2
    ];
  }

  function buildLearningSamples(candles, horizon = 3) {
    const context = learningFeatureContext(candles);
    const samples = [];
    const start = Math.min(55, candles.length - horizon - 2);
    for (let index = Math.max(20, start); index < candles.length - horizon; index += 1) {
      const futureReturn =
        context.closes[index + horizon] / context.closes[index] - 1;
      samples.push({
        index,
        time: candles[index].time,
        features: learningFeatureAt(context, index),
        label: futureReturn > 0.0002 ? 1 : 0
      });
    }
    return {
      samples,
      latestFeatures: learningFeatureAt(context, candles.length - 1),
      latestTime: candles.at(-1).time
    };
  }

  function predictLogistic(model, features) {
    const normalized = features.map(
      (value, index) =>
        (value - model.means[index]) / Math.max(model.stds[index], 1e-6)
    );
    return sigmoid(
      model.bias +
        normalized.reduce(
          (sum, value, index) => sum + value * model.weights[index],
          0
        )
    );
  }

  function trainLearningModel(
    candles,
    symbol = state.selected,
    interval = state.interval
  ) {
    const { samples, latestFeatures, latestTime } =
      buildLearningSamples(candles);
    if (samples.length < 40) {
      throw new Error("有效训练样本不足");
    }
    const split = Math.max(25, Math.floor(samples.length * 0.8));
    const train = samples.slice(0, split);
    const validation = samples.slice(split);
    const means = LEARNING_FEATURES.map(
      (_, featureIndex) =>
        train.reduce((sum, row) => sum + row.features[featureIndex], 0) /
        train.length
    );
    const stds = LEARNING_FEATURES.map((_, featureIndex) => {
      const variance =
        train.reduce(
          (sum, row) =>
            sum +
            (row.features[featureIndex] - means[featureIndex]) ** 2,
          0
        ) / Math.max(1, train.length - 1);
      return Math.sqrt(variance) || 1;
    });
    let bias = 0;
    const weights = LEARNING_FEATURES.map(() => 0);
    const learningRate = 0.08;
    for (let epoch = 0; epoch < 110; epoch += 1) {
      let biasGradient = 0;
      const weightGradients = LEARNING_FEATURES.map(() => 0);
      for (const row of train) {
        const normalized = row.features.map(
          (value, index) =>
            (value - means[index]) / Math.max(stds[index], 1e-6)
        );
        const prediction = sigmoid(
          bias +
            normalized.reduce(
              (sum, value, index) => sum + value * weights[index],
              0
            )
        );
        const error = prediction - row.label;
        biasGradient += error;
        normalized.forEach((value, index) => {
          weightGradients[index] += error * value;
        });
      }
      bias -= (learningRate * biasGradient) / train.length;
      weights.forEach((weight, index) => {
        weights[index] -=
          learningRate *
          (weightGradients[index] / train.length + 0.01 * weight);
      });
    }

    const model = {
      key: learningKey(symbol, interval),
      symbol,
      interval,
      weights,
      bias,
      means,
      stds,
      featureNames: LEARNING_FEATURES,
      trainCount: train.length,
      validationCount: validation.length,
      trainedAt: Date.now(),
      trainedBarCount: candles.length,
      lastPredictionTime: null,
      latestTime,
      latestFeatures,
      latestProbability: predictLogistic(
        { weights, bias, means, stds },
        latestFeatures
      ),
      validation: (() => {
        if (!validation.length) {
          return { accuracy: 0, logLoss: 1, brier: 1, upRate: 0 };
        }
        let correct = 0;
        let logLoss = 0;
        let brier = 0;
        let up = 0;
        validation.forEach((row) => {
          const probability = predictLogistic(
            { weights, bias, means, stds },
            row.features
          );
          const predictedUp = probability >= 0.5;
          if (Number(predictedUp) === row.label) correct += 1;
          if (row.label === 1) up += 1;
          const clipped = clamp(probability, 1e-6, 1 - 1e-6);
          logLoss -=
            row.label * Math.log(clipped) +
            (1 - row.label) * Math.log(1 - clipped);
          brier += (probability - row.label) ** 2;
        });
        return {
          accuracy: (correct / validation.length) * 100,
          logLoss: logLoss / validation.length,
          brier: brier / validation.length,
          upRate: (up / validation.length) * 100
        };
      })()
    };
    return model;
  }

  function ensureLearningModel({
    force = false,
    symbol = state.selected,
    interval = state.interval,
    candles = state.candles,
    render = true
  } = {}) {
    const closedCandles = candles.slice(0, -1);
    const key = learningKey(symbol, interval);
    const isCurrent = key === learningKey();
    if (closedCandles.length < 80) {
      if (isCurrent) {
        state.learningModel = null;
        if (render) {
          renderLearningModel("K线数量不足，至少需要 80 根已收盘K线");
        }
      }
      return null;
    }
    let model = state.learning.models[key] || null;
    const intervalMs = INTERVALS[interval] || INTERVALS["15m"];
    const latestClosedTime = closedCandles.at(-1).time;
    const barsSinceTraining = model
      ? Math.max(
          0,
          Math.round(
            (latestClosedTime - Number(model.latestTime || latestClosedTime)) /
              intervalMs
          )
        )
      : 0;
    const shouldTrain =
      force ||
      !model ||
      barsSinceTraining >= 8;
    if (shouldTrain) {
      try {
        model = trainLearningModel(closedCandles, symbol, interval);
        model.logs = state.learning.logs[key] || [];
        state.learning.models[key] = model;
      } catch (error) {
        if (isCurrent && render) renderLearningModel(error.message);
        return null;
      }
    } else if (model.latestTime !== latestClosedTime) {
      const latestSample = buildLearningSamples(closedCandles);
      model.latestTime = latestSample.latestTime;
      model.latestFeatures = latestSample.latestFeatures;
    }
    const probability = predictLogistic(model, model.latestFeatures);
    model.latestProbability = probability;
    const latestProbabilityEntry = model.latestProbability;
    if (state.learning.enabled && model.lastPredictionTime !== closedCandles.at(-1).time) {
      const threshold = state.learning.threshold;
      const direction =
        latestProbabilityEntry >= threshold
          ? "long"
          : latestProbabilityEntry <= 1 - threshold
            ? "short"
            : "wait";
      const logs = state.learning.logs[key] || [];
      logs.unshift({
        id: `prediction-${closedCandles.at(-1).time}`,
        time: closedCandles.at(-1).time,
        price: closedCandles.at(-1).close,
        probability: latestProbabilityEntry,
        direction,
        threshold,
        resolved: false
      });
      state.learning.logs[key] = logs.slice(0, 120);
      model.logs = state.learning.logs[key];
      model.lastPredictionTime = closedCandles.at(-1).time;
      if (isCurrent) state.learningPrediction = logs[0];
    }
    persistLearning();
    if (isCurrent) {
      state.learningModel = model;
      if (render) renderLearningModel();
    }
    return model;
  }

  function renderLearningModel(errorMessage = "") {
    if (!el.learningPanel) return;
    const model = state.learningModel;
    el.learningThreshold.value = state.learning.threshold;
    el.learningFilterLive.checked = state.learning.filterLive;
    el.learningToggleButton.textContent = state.learning.enabled
      ? "暂停实时监测"
      : "开启实时监测";
    el.learningStatusDot.className =
      `live-status-dot ${state.learning.enabled ? "running" : ""}`;
    el.learningStatusTitle.textContent = errorMessage
      ? "学习模型不可用"
      : state.learning.enabled
        ? "自适应模型实时监测中"
        : "学习模型已暂停";
    el.learningStatusText.textContent =
      errorMessage ||
      `使用 ${state.selected} · ${state.interval} 实时已收盘K线持续预测与滚动训练`;
    if (!model || errorMessage) {
      el.learningEmpty.classList.remove("hidden");
      el.learningEmpty.querySelector("strong").textContent = "模型尚未就绪";
      el.learningEmpty.querySelector("p").textContent =
        errorMessage || "等待足够K线后自动训练。";
      el.learningProbability.textContent = "--";
      el.learningDirection.textContent = "--";
      el.learningAccuracy.textContent = "--";
      el.learningLogLoss.textContent = "--";
      el.learningSamples.textContent = "--";
      el.learningLogList.innerHTML =
        '<div class="table-empty-row">暂无实时预测记录</div>';
      return;
    }
    const probability = model.latestProbability;
    const threshold = state.learning.threshold;
    const direction =
      probability >= threshold
        ? "long"
        : probability <= 1 - threshold
          ? "short"
          : "wait";
    el.learningProbability.textContent = `${(probability * 100).toFixed(1)}%`;
    el.learningProbability.className =
      probability >= 0.5 ? "positive" : "negative";
    el.learningDirection.textContent =
      direction === "long" ? "偏多" : direction === "short" ? "偏空" : "等待";
    el.learningDirection.className =
      direction === "long" ? "positive" : direction === "short" ? "negative" : "";
    el.learningDirectionHint.textContent =
      direction === "wait"
        ? "概率未超过确认阈值"
        : `模型概率 ${(Math.max(probability, 1 - probability) * 100).toFixed(1)}%`;
    el.learningAccuracy.textContent =
      `${model.validation.accuracy.toFixed(1)}%`;
    el.learningLogLoss.textContent = model.validation.logLoss.toFixed(3);
    el.learningSamples.textContent =
      `${model.trainCount + model.validationCount}`;
    el.learningTrainTime.textContent = formatReviewDate(model.trainedAt);
    el.learningModelMeta.textContent =
      `${model.symbol} · ${model.interval} · ${model.validationCount} 验证样本`;

    const stable =
      model.validation.accuracy >= 55 && model.validation.logLoss <= 0.7;
    const observing =
      model.validation.accuracy >= 50 && model.validation.logLoss <= 0.78;
    el.learningHealthBadge.className =
      `live-verdict-badge ${stable ? "sustainable" : observing ? "observing" : "unstable"}`;
    el.learningHealthBadge.textContent = stable
      ? "稳定"
      : observing
        ? "观察"
        : "需降权";
    el.learningHealthList.innerHTML = `
      <div><span>数据完整性</span><strong class="pass">${closedCandleCount()} 根</strong></div>
      <div><span>验证样本</span><strong class="${model.validationCount >= 20 ? "pass" : "fail"}">${model.validationCount} 个</strong></div>
      <div><span>模型稳定性</span><strong class="${stable ? "pass" : observing ? "" : "fail"}">${stable ? "通过" : observing ? "观察" : "不稳定"}</strong></div>
      <div><span>方向偏置</span><strong>上涨 ${model.validation.upRate.toFixed(1)}%</strong></div>
    `;

    el.learningWeights.innerHTML = model.weights
      .map((weight, index) => {
        const width = clamp(Math.abs(weight) * 55, 2, 100);
        return `
          <div class="learning-weight-row">
            <span>${escapeHtml(model.featureNames[index])}</span>
            <div><i class="${weight >= 0 ? "positive" : "negative"}" style="width:${width}%"></i></div>
            <b class="${weight >= 0 ? "positive" : "negative"}">${weight >= 0 ? "+" : ""}${weight.toFixed(2)}</b>
          </div>
        `;
      })
      .join("");

    const logs = state.learning.logs[learningKey()] || [];
    el.learningLogMeta.textContent =
      `${logs.length} 条预测 · 阈值 ${(threshold * 100).toFixed(0)}%`;
    el.learningLogList.innerHTML = logs.length
      ? logs
          .slice(0, 20)
          .map(
            (log) => `
              <div class="learning-log-row">
                <time>${formatReviewDate(log.time)}</time>
                <span class="${log.direction === "long" ? "positive" : log.direction === "short" ? "negative" : ""}">
                  ${log.direction === "long" ? "偏多" : log.direction === "short" ? "偏空" : "等待"}
                </span>
                <b>${(log.probability * 100).toFixed(1)}%</b>
                <span>${formatPrice(log.price)}</span>
              </div>
            `
          )
          .join("")
      : '<div class="table-empty-row">等待下一根新收盘K线生成预测</div>';

    const probabilityPoints = logs
      .slice()
      .reverse()
      .map((log) => ({ time: log.time, value: log.probability }));
    if (probabilityPoints.length < 2) {
      el.learningProbabilityMeta.textContent =
        `${probabilityPoints.length} 个预测点`;
    } else {
      el.learningProbabilityMeta.textContent =
        `${probabilityPoints.length} 个预测点 · 阈值 ${(threshold * 100).toFixed(0)}%`;
    }
    drawLearningProbabilityChart(probabilityPoints, threshold);
  }

  function closedCandleCount() {
    return Math.max(0, state.candles.length - 1);
  }

  function drawLearningProbabilityChart(points, threshold) {
    const canvas = el.learningProbabilityChart;
    const { rect, scaleX, scaleY } = resizeCanvas(canvas);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    if (points.length < 2) {
      el.learningEmpty.classList.remove("hidden");
      return;
    }
    el.learningEmpty.classList.add("hidden");
    const plot = {
      left: 12,
      right: rect.width - 38,
      top: 18,
      bottom: rect.height - 24
    };
    const x = (index) =>
      plot.left +
      (index / Math.max(1, points.length - 1)) *
        (plot.right - plot.left);
    const y = (value) =>
      plot.bottom - (value / 1) * (plot.bottom - plot.top);
    context.strokeStyle = "rgba(232,237,239,.06)";
    [0.3, 0.5, 0.7].forEach((value) => {
      context.beginPath();
      context.moveTo(plot.left, y(value));
      context.lineTo(plot.right, y(value));
      context.stroke();
    });
    context.save();
    context.setLineDash([4, 4]);
    context.strokeStyle = "rgba(232,180,100,.55)";
    context.beginPath();
    context.moveTo(plot.left, y(threshold));
    context.lineTo(plot.right, y(threshold));
    context.stroke();
    context.beginPath();
    context.moveTo(plot.left, y(1 - threshold));
    context.lineTo(plot.right, y(1 - threshold));
    context.stroke();
    context.restore();
    context.beginPath();
    points.forEach((point, index) => {
      if (index === 0) context.moveTo(x(index), y(point.value));
      else context.lineTo(x(index), y(point.value));
    });
    context.strokeStyle = "#7fb0ff";
    context.lineWidth = 1.6;
    context.stroke();
    context.fillStyle = "#5e6871";
    context.font = '8px "Bahnschrift", sans-serif';
    context.fillText("100%", plot.right + 5, plot.top + 3);
    context.fillText("50%", plot.right + 5, y(0.5) + 3);
    context.fillText("0%", plot.right + 5, plot.bottom + 3);
  }

  function learningConfirmation(engineDirection, session = state.liveTest) {
    if (!state.learning.enabled) {
      return { allowed: true, reason: "学习监测已暂停" };
    }
    if (!state.learning.filterLive) {
      return { allowed: true, reason: "学习过滤已关闭" };
    }
    const model = session
      ? state.learning.models[learningKey(session.symbol, session.interval)]
      : state.learningModel;
    if (!model) {
      return { allowed: true, reason: "学习模型尚未就绪" };
    }
    const probability = model.latestProbability;
    const threshold = state.learning.threshold;
    const modelDirection =
      probability >= threshold
        ? "long"
        : probability <= 1 - threshold
          ? "short"
          : "wait";
    const healthy =
      model.validation.accuracy >= 50 &&
      model.validation.logLoss <= 0.78;
    if (!healthy) {
      return {
        allowed: true,
        reason: "模型质量不足，本次不使用学习过滤"
      };
    }
    return {
      allowed: modelDirection === engineDirection,
      reason:
        modelDirection === engineDirection
          ? `学习模型确认 ${engineDirection === "long" ? "偏多" : "偏空"}`
          : `学习模型未确认引擎方向`
    };
  }

  function updateLearningMonitor() {
    if (!state.learning.enabled) {
      renderLearningModel();
      return;
    }
    ensureLearningModel();
  }

  function updateLiveTestFromCandles(
    session = state.liveTest,
    allCandles = state.candles,
    { render = true } = {}
  ) {
    if (
      !session ||
      session.status !== "running" ||
      !allCandles.length
    ) {
      if (render && state.liveTest === session) renderLiveTest();
      return;
    }
    const closedCandles = allCandles.slice(0, -1);
    if (closedCandles.length < 60) {
      if (render && state.liveTest === session) renderLiveTest();
      return;
    }
    if (state.learning.enabled) {
      ensureLearningModel({
        symbol: session.symbol,
        interval: session.interval,
        candles: allCandles,
        render: false
      });
    }
    const positionHistory = ensureLivePositionHistory(session);

    let pending = closedCandles.filter(
      (candle) => candle.time > session.lastProcessedTime
    );
    if (
      !pending.length &&
      !session.engineBaselineEvaluated &&
      !session.position &&
      session.trades.length === 0 &&
      session.params.source === "engine"
    ) {
      session.lastProcessedTime = closedCandles.at(-2).time;
      pending = [closedCandles.at(-1)];
    }
    if (!pending.length) {
      if (render && state.liveTest === session) renderLiveTest();
      return;
    }

    const params = session.params;
    const timeToIndex = new Map(
      allCandles.map((candle, index) => [candle.time, index])
    );

    const closeLivePosition = (index, exitPrice, reason) => {
      const position = session.position;
      if (!position) return;
      const direction = position.side === "long" ? 1 : -1;
      const rawPnl =
        direction *
        position.notional *
        ((exitPrice - position.entry) / position.entry) -
        position.fee;
      const pnl = Math.max(rawPnl, -session.equity);
      session.equity += pnl;
      session.peakEquity = Math.max(session.peakEquity, session.equity);
      session.maxDrawdown = Math.max(
        session.maxDrawdown,
        session.peakEquity
          ? ((session.peakEquity - session.equity) / session.peakEquity) * 100
          : 0
      );
      session.trades.push({
        side: position.side,
        entryTime: position.entryTime,
        exitTime: allCandles[index].time,
        entry: position.entry,
        exit: exitPrice,
        notional: position.notional,
        margin: position.margin,
        pnl,
        returnPct: (pnl / Math.max(position.margin, 0.0001)) * 100,
        rMultiple: pnl / Math.max(position.riskAmount, 0.0001),
        reason: rawPnl < pnl ? `${reason} · 账户归零` : reason
      });
      const historyRecord = positionHistory.find(
        (record) => record.id === position.historyId
      );
      if (historyRecord) {
        historyRecord.status = "closed";
        historyRecord.closedAt = allCandles[index].time;
        historyRecord.exit = exitPrice;
        historyRecord.pnl = pnl;
        historyRecord.returnPct = (pnl / Math.max(position.margin, 0.0001)) * 100;
        historyRecord.rMultiple =
          pnl / Math.max(position.riskAmount, 0.0001);
        historyRecord.exitReason = reason;
        historyRecord.events.push({
          time: allCandles[index].time,
          type: "close",
          text: `平仓：${reason} @ ${formatPrice(exitPrice)}`
        });
      }
      session.curve.push({
        time: allCandles[index].time,
        equity: session.equity,
        price: exitPrice
      });
      session.lastSignal = {
        time: allCandles[index].time,
        side: position.side,
        price: exitPrice,
        reason: `平仓：${reason}`
      };
      session.position = null;
      if (session.equity <= 0) session.status = "paused";
    };

    pending.forEach((candle) => {
      if (session.status !== "running") return;
      const index = timeToIndex.get(candle.time);
      if (index === undefined || index < 30) return;
      const engine = calculateStrategySnapshot(allCandles.slice(0, index + 1));
      if (!engine) return;
      const hadPosition = Boolean(session.position);

      if (session.position) {
        let exitPrice = null;
        let reason = "";
        if (session.position.side === "long") {
          if (candle.low <= session.position.stop) {
            exitPrice = session.position.stop;
            reason = "ATR 止损";
          } else if (candle.high >= session.position.take) {
            exitPrice = session.position.take;
            reason = "目标止盈";
          }
        } else if (candle.high >= session.position.stop) {
          exitPrice = session.position.stop;
          reason = "ATR 止损";
        } else if (candle.low <= session.position.take) {
          exitPrice = session.position.take;
          reason = "目标止盈";
        }
        const engineOpposite =
          (session.position.side === "long" && engine.direction === "short") ||
          (session.position.side === "short" && engine.direction === "long");
        if (!exitPrice && engineOpposite) {
          exitPrice = candle.close;
          reason = "引擎方向反转";
        }
        if (exitPrice !== null) {
          closeLivePosition(index, exitPrice, reason);
        }
      }

      if (!hadPosition && !session.position && session.equity > 0) {
        let blockedByLearning = false;
        let signal =
          engine.direction === "long" || engine.direction === "short"
            ? engine.direction
            : "";
        const learningCheck = signal
          ? learningConfirmation(signal, session)
          : { allowed: false, reason: "" };
        const learningProbability =
          state.learning.models[
            learningKey(session.symbol, session.interval)
          ]?.latestProbability;
        if (signal && !learningCheck.allowed) {
          blockedByLearning = true;
          session.lastSignal = {
            time: candle.time,
            side: "wait",
            price: candle.close,
            score: engine.score,
            confidence: engine.confidence,
            thesis: engine.thesis,
            learningProbability,
            reason: `${learningCheck.reason} · 信号分 ${engine.score >= 0 ? "+" : ""}${engine.score}`
          };
          signal = "";
        }
        if (params.directionMode === "long-only" && signal === "short") {
          signal = "";
        }

        if (signal) {
          const stopDistance = Math.max(
            Math.abs(candle.close - engine.stop),
            candle.close * 0.001
          );
          const sizingEquity =
            params.compounding === false
              ? session.initialEquity
              : Math.max(0, session.equity);
          const equityScale =
            session.initialEquity > 0
              ? sizingEquity / session.initialEquity
              : 0;
          let margin;
          let notional;
          if (params.marginMode === "fixed") {
            margin = params.fixedMargin * equityScale;
            notional = margin * params.leverage;
          } else {
            const riskBudget = sizingEquity * (params.riskPct / 100);
            const riskNotional =
              riskBudget / Math.max(stopDistance / candle.close, 0.000001);
            const maxMargin = sizingEquity * (params.marginPct / 100);
            notional = Math.min(riskNotional, maxMargin * params.leverage);
            margin = notional / params.leverage;
          }
          const fee = notional * (params.feeBps / 10000) * 2;
          const historyId = `position-${candle.time}-${signal}`;
          session.position = {
            historyId,
            side: signal,
            entry: candle.close,
            entryTime: candle.time,
            stop: engine.stop,
            take: engine.take,
            notional,
            margin,
            fee,
            riskAmount:
              notional * (stopDistance / candle.close) + fee
          };
          positionHistory.unshift({
            id: historyId,
            side: signal,
            status: "open",
            symbol: session.symbol,
            interval: session.interval,
            openedAt: candle.time,
            closedAt: null,
            entry: candle.close,
            initialStop: engine.stop,
            stop: engine.stop,
            take: engine.take,
            exit: null,
            leverage: params.leverage,
            margin,
            notional,
            pnl: 0,
            returnPct: 0,
            rMultiple: 0,
            exitReason: "",
            score: engine.score,
            confidence: engine.confidence,
            events: [
              {
                time: candle.time,
                type: "open",
                text: `开仓：${signal === "long" ? "做多" : "做空"} @ ${formatPrice(candle.close)}，信号分 ${engine.score}`
              }
            ]
          });
          session.lastSignal = {
            time: candle.time,
            side: signal,
            price: candle.close,
            score: engine.score,
            confidence: engine.confidence,
            thesis: engine.thesis,
            learningProbability,
            reason: `交易引擎：${signal === "long" ? "偏多" : "偏空"} · ${learningCheck.reason} · 信号分 ${engine.score >= 0 ? "+" : ""}${engine.score}`
          };
        } else if (!blockedByLearning) {
          session.lastSignal = {
            time: candle.time,
            side: "wait",
            price: candle.close,
            score: engine.score,
            confidence: engine.confidence,
            thesis: engine.thesis,
            reason: `交易引擎：等待确认 · 信号分 ${engine.score >= 0 ? "+" : ""}${engine.score}`
          };
        }
      }

      if (session.position) {
        const previousStop = session.position.stop;
        const nextStop =
          engine.direction !== session.position.side
            ? previousStop
            : session.position.side === "long"
              ? Math.max(previousStop, engine.stop)
              : Math.min(previousStop, engine.stop);
        const improved =
          Math.abs(nextStop - previousStop) >
          Math.max(candle.close * 0.000001, 0.0000001);
        if (improved) {
          session.position.stop = nextStop;
          const historyRecord = positionHistory.find(
            (record) => record.id === session.position.historyId
          );
          if (historyRecord) {
            historyRecord.stop = nextStop;
            historyRecord.events.push({
              time: candle.time,
              type: "stop_trail",
              text: `动态止损${session.position.side === "long" ? "上移" : "下移"}至 ${formatPrice(nextStop)}，引擎信号分 ${engine.score}`
            });
          }
        }
      }

      const unrealized = session.position
        ? (session.position.side === "long" ? 1 : -1) *
            session.position.notional *
            ((candle.close - session.position.entry) /
              session.position.entry) -
          session.position.fee
        : 0;
      const markedEquity = session.equity + unrealized;
      session.peakEquity = Math.max(session.peakEquity, markedEquity);
      session.maxDrawdown = Math.max(
        session.maxDrawdown,
        session.peakEquity
          ? ((session.peakEquity - markedEquity) / session.peakEquity) * 100
          : 0
      );
      if (!session.curve.length || session.curve.at(-1).time !== candle.time) {
        session.curve.push({
          time: candle.time,
          equity: markedEquity,
          price: candle.close
        });
      }
      session.lastProcessedTime = candle.time;
    });
    session.engineBaselineEvaluated = true;

    const assessment = assessLiveTest(session);
    const key = `${assessment.status}:${session.trades.length}:${session.status}`;
    if (key !== session.lastAssessmentKey) {
      session.assessmentHistory.unshift({
        time: Date.now(),
        status: assessment.status,
        label: assessment.label,
        text: assessment.text,
        equity: session.equity,
        maxDrawdown: session.maxDrawdown,
        trades: session.trades.length
      });
      session.assessmentHistory = session.assessmentHistory.slice(0, 30);
      session.lastAssessmentKey = key;
    }
    saveLiveTest(session);
    if (state.liveTest === session && render) {
      renderLiveTest();
    }
  }

  function renderLiveTest() {
    if (!el.liveResearchPanel) return;
    renderLiveMonitor();
    const session = state.liveTest;
    const draftParams = getLiveDraftParams();
    if (session && !session.params.marginMode) {
      session.params.marginMode = draftParams.marginMode;
      session.params.fixedMargin = draftParams.fixedMargin;
      saveLiveTest();
    }
    if (
      session &&
      session.trades.length === 0 &&
      !session.position
    ) {
      const needsEngineMigration = session.params.source !== "engine";
      const needsLeverageMigration =
        session.params.leverage !== draftParams.leverage;
      const needsEngineActivation = !session.engineActivatedAt;
      if (needsEngineMigration || needsLeverageMigration) {
        session.params = {
          ...session.params,
          ...draftParams
        };
      }
      if (needsEngineMigration || needsEngineActivation) {
        session.engineActivatedAt = Date.now();
        const closedCandles = state.candles.slice(0, -1);
        if (closedCandles.length >= 2) {
          session.lastProcessedTime = closedCandles.at(-2).time;
        }
      }
      if (
        needsEngineMigration ||
        needsLeverageMigration ||
        needsEngineActivation
      ) {
        saveLiveTest();
        if (
          session.status === "running" &&
          state.candles.length > 60 &&
          session.symbol === state.selected &&
          session.interval === state.interval
        ) {
          queueMicrotask(() => updateLiveTestFromCandles());
        }
      }
    }
    const params = session?.params || draftParams;
    if (
      session &&
      !el.liveResearchPanel.contains(document.activeElement)
    ) {
      el.liveRiskPct.value = params.riskPct;
      el.liveMarginPct.value = params.marginPct;
      el.liveFixedMargin.value = params.fixedMargin || 30;
      el.liveLeverage.value = params.leverage;
    }
    el.liveStrategyName.textContent = liveStrategyName(params);
    updateLiveMarginModeUI(params.marginMode || "fixed");
    updateLiveCompoundingUI(params.compounding !== false);
    el.liveStrategyParams.textContent =
      params.source === "engine"
        ? `引擎评分 · ${params.marginMode === "fixed" ? `每单 ${params.fixedMargin}U` : `${params.marginPct}%保证金上限`} · ${params.leverage}× · ${params.compounding === false ? "固定本金" : "复利开启"}`
        : `${params.strategy === "breakout" ? `通道 ${params.lookback}` : `EMA ${params.fast} / ${params.slow}`} · ATR ${params.atrStop} · ${params.leverage || 20}×`;
    el.startLiveTestButton.textContent = !session
      ? "启动实时测试"
      : session.status === "running"
        ? "暂停实时测试"
        : "继续实时测试";
    el.resetLiveTestButton.disabled = !session;
    document.querySelectorAll("[data-live-log-view]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.liveLogView === state.liveLogView
      );
    });
    el.liveAssessmentView.classList.toggle(
      "hidden",
      state.liveLogView !== "assessment"
    );
    el.livePositionHistoryView.classList.toggle(
      "hidden",
      state.liveLogView !== "positions"
    );

    if (!session) {
      state.liveCurve = [];
      state.equityViews.live.hoverIndex = null;
      el.liveEquityTooltip.classList.add("hidden");
      el.liveStatusDot.className = "live-status-dot";
      el.liveStatusTitle.textContent = "交易引擎实时验证尚未启动";
      el.liveStatusText.textContent =
        "使用交易引擎的方向、结构止损和目标位进行纸面交易记录。";
      el.liveRunMeta.textContent = "--";
      el.liveEquityValue.textContent = "--";
      el.liveInitialEquity.textContent = "尚未启动";
      el.liveReturnValue.textContent = "--";
      el.liveDrawdownValue.textContent = "--";
      el.liveTradeCountValue.textContent = "--";
      el.liveWinRateValue.textContent = "--";
      el.liveCompoundValue.textContent = "--";
      el.liveChartMeta.textContent = "--";
      el.liveEmpty.classList.remove("hidden");
      el.liveEmpty.querySelector("strong").textContent =
        "尚未启动交易引擎验证";
      el.liveEmpty.querySelector("p").textContent =
        "启动后会记录交易引擎在每根新收盘 K 线上的纸面交易结果。";
      el.liveVerdictBadge.className = "live-verdict-badge waiting";
      el.liveVerdictBadge.textContent = "待测试";
      el.liveVerdictText.textContent =
        "至少完成 5 笔纸面交易后，系统才会判断策略是否具备持续复利条件。";
      el.liveChecklist.innerHTML = `
        <div><span>样本数量</span><strong>--</strong></div>
        <div><span>最大回撤</span><strong>--</strong></div>
        <div><span>盈亏因子</span><strong>--</strong></div>
        <div><span>连续亏损</span><strong>--</strong></div>
      `;
      el.liveSignalSide.className = "live-signal-badge waiting";
      el.liveSignalSide.textContent = "等待";
      el.liveSignalTime.textContent = "--";
      el.liveSignalPrice.textContent = "--";
      el.liveSignalReason.textContent = "等待策略信号";
      el.livePositionBox.className = "live-position-box";
      el.livePositionBox.textContent = "当前没有纸面持仓";
      el.liveAssessmentList.innerHTML =
        '<div class="table-empty-row">启动实时测试后显示评估记录</div>';
      el.liveRecordMeta.textContent = "尚无记录";
      el.livePositionHistory.innerHTML =
        '<div class="table-empty-row">启动实时测试后显示持仓历史</div>';
      el.livePositionMeta.textContent = "尚无持仓";
      return;
    }

    const running = session.status === "running";
    const boundCount = Object.keys(state.liveTests).length;
    el.liveStatusDot.className =
      `live-status-dot ${running ? "running" : "paused"}`;
    el.liveStatusTitle.textContent = running
      ? `多币种会话运行中 · 已绑定 ${boundCount} 个币种`
      : `多币种会话已暂停 · 已绑定 ${boundCount} 个币种`;
    el.liveStatusText.textContent =
      `多线路独立运行 · 当前详情 ${session.symbol} · ${session.interval} · ` +
      `最近同步 ${session.lastFetchedAt ? formatModuleDate(session.lastFetchedAt) : "--"}`;
    el.liveRunMeta.textContent =
      `${formatDuration(Date.now() - session.startedAt)} · ${session.trades.length} 笔`;
    const currentPrice =
      state.tickers.get(session.symbol)?.price ||
      (session.symbol === state.selected &&
      session.interval === state.interval
        ? state.candles.at(-1)?.close
        : null) ||
      session.lastSignal?.price ||
      session.curve.at(-1)?.price ||
      0;
    const unrealized = session.position
      ? (session.position.side === "long" ? 1 : -1) *
          session.position.notional *
          ((currentPrice - session.position.entry) / session.position.entry) -
        session.position.fee
      : 0;
    const markedEquity = session.equity + unrealized;
    const totalReturn =
      ((markedEquity / session.initialEquity) - 1) * 100;
    const wins = session.trades.filter((trade) => trade.pnl > 0).length;
    const winRate = session.trades.length
      ? (wins / session.trades.length) * 100
      : 0;
    const compound = markedEquity / session.initialEquity;
    if (state.settings.syncLiveEquity) {
      syncRiskEquityFromLive();
    }
    el.liveEquityValue.textContent = `${formatCompact(markedEquity)} U`;
    el.liveEquityValue.className =
      markedEquity >= session.initialEquity ? "positive" : "negative";
    el.liveInitialEquity.textContent = `初始 ${formatCompact(
      session.initialEquity
    )} U`;
    el.liveReturnValue.textContent = formatSigned(totalReturn);
    el.liveReturnValue.className = totalReturn >= 0 ? "positive" : "negative";
    el.liveDrawdownValue.textContent =
      `-${session.maxDrawdown.toFixed(2)}%`;
    el.liveDrawdownValue.className =
      session.maxDrawdown > 15 ? "negative" : "";
    el.liveTradeCountValue.textContent = session.trades.length;
    el.liveWinRateValue.textContent = `胜率 ${winRate.toFixed(1)}%`;
    el.liveCompoundValue.textContent = `${compound.toFixed(3)}×`;
    el.liveCompoundValue.className = compound >= 1 ? "positive" : "negative";
    el.liveChartMeta.textContent =
      `${session.curve.length} 个权益点 · ${session.interval}`;

    state.liveCurve = enrichLiveCurve(session);
    if (state.liveCurve.length >= 2) {
      el.liveEmpty.classList.add("hidden");
      drawModuleEquityChart(el.liveEquityChart, state.liveCurve, {
        key: "live"
      });
    } else {
      el.liveEmpty.classList.remove("hidden");
      el.liveEmpty.querySelector("strong").textContent =
        "实时验证已启动，等待下一根收盘K线";
      el.liveEmpty.querySelector("p").textContent =
        "当前信号正在逐根K线监控，权益与复利判定会自动记录。";
    }

    const assessment = assessLiveTest(session);
    el.liveVerdictBadge.className =
      `live-verdict-badge ${assessment.status}`;
    el.liveVerdictBadge.textContent = assessment.label;
    el.liveVerdictText.textContent = assessment.text;
    el.liveChecklist.innerHTML = assessment.checks
      .map(
        (check) => `
          <div>
            <span>${escapeHtml(check.label)}</span>
            <strong class="${check.pass ? "pass" : "fail"}">${escapeHtml(check.value)}</strong>
          </div>
        `
      )
      .join("");

    const signal = session.lastSignal;
    const liveEngine =
      params.source === "engine" &&
      session.symbol === state.selected &&
      session.interval === state.interval &&
      state.candles.length > 60
        ? calculateStrategySnapshot(state.candles.slice(0, -1))
        : null;
    const displaySignal = liveEngine
      ? {
          time: state.candles.at(-2)?.time,
          side: session.position?.side || liveEngine.direction,
          price: state.candles.at(-2)?.close,
          score: liveEngine.score,
          confidence: liveEngine.confidence,
          thesis: liveEngine.thesis,
          reason: session.position
            ? `引擎当前方向：${liveEngine.direction === "long" ? "偏多" : liveEngine.direction === "short" ? "偏空" : "等待"}`
            : `交易引擎：${liveEngine.direction === "long" ? "偏多" : liveEngine.direction === "short" ? "偏空" : "等待确认"}`
        }
      : signal;
    el.liveSignalSide.className =
      `live-signal-badge ${displaySignal?.side === "long" ? "long" : displaySignal?.side === "short" ? "short" : "waiting"}`;
    el.liveSignalSide.textContent =
      displaySignal?.side === "long"
        ? "做多信号"
        : displaySignal?.side === "short"
          ? "做空信号"
          : "等待";
    el.liveSignalTime.textContent = displaySignal?.time
      ? formatModuleDate(displaySignal.time)
      : "--";
    el.liveSignalPrice.textContent = displaySignal?.price
      ? formatPrice(displaySignal.price)
      : "--";
    el.liveSignalReason.innerHTML =
      displaySignal?.reason
        ? `${escapeHtml(displaySignal.reason)}${Number.isFinite(displaySignal.score) ? ` · 信号分 ${displaySignal.score >= 0 ? "+" : ""}${displaySignal.score} · 置信度 ${displaySignal.confidence}%` : ""}<br />${escapeHtml(displaySignal.thesis || "等待交易引擎更新")}`
        : "等待交易引擎信号";

    if (session.position) {
      const position = session.position;
      el.livePositionBox.className = "live-position-box active";
      el.livePositionBox.innerHTML = `
        <strong>${position.side === "long" ? "纸面多单" : "纸面空单"}</strong><br />
        入场 ${formatPrice(position.entry)} · 止损 ${formatPrice(position.stop)} · 止盈 ${formatPrice(position.take)}<br />
        名义 ${formatCompact(position.notional)}U · 保证金 ${formatCompact(position.margin)}U · 浮动 ${unrealized >= 0 ? "+" : ""}${formatCompact(unrealized)}U
      `;
    } else {
      el.livePositionBox.className = "live-position-box";
      el.livePositionBox.textContent = "当前没有纸面持仓";
    }

    el.liveRecordMeta.textContent = session.assessmentHistory.length
      ? `${session.assessmentHistory.length} 条评估`
      : "尚无记录";
    el.liveAssessmentList.innerHTML = session.assessmentHistory.length
      ? session.assessmentHistory
          .slice(0, 8)
          .map(
            (record) => `
              <div class="live-assessment-row">
                <time>${formatModuleDate(record.time)}</time>
                <strong class="${record.status}">${escapeHtml(record.label)}</strong>
                <span>${escapeHtml(record.text)}</span>
                <b>${formatCompact(record.equity)}U · ${record.trades}笔</b>
              </div>
            `
          )
          .join("")
      : '<div class="table-empty-row">等待第一根新收盘K线</div>';

    const positionHistory = ensureLivePositionHistory(session);
    el.livePositionMeta.textContent = `${positionHistory.length} 笔持仓记录`;
    el.livePositionHistory.innerHTML = positionHistory.length
      ? `
        <table class="live-position-table">
          <thead>
            <tr>
              <th>状态</th>
              <th>方向</th>
              <th>开仓时间</th>
              <th>入场 / 当前止损</th>
              <th>目标 / 出场</th>
              <th>保证金 / 杠杆</th>
              <th>盈亏</th>
              <th>事件</th>
            </tr>
          </thead>
          <tbody>
            ${positionHistory
              .slice(0, 80)
              .map(
                (record) => `
                  <tr class="${record.status === "open" ? "current-position" : ""}">
                    <td>
                      <span class="live-position-status ${record.status === "open" ? "open" : ""}">
                        ${record.status === "open" ? "当前持仓" : "已平仓"}
                      </span>
                    </td>
                    <td class="${record.side === "long" ? "side-long" : "side-short"}">
                      ${record.side === "long" ? "做多" : "做空"}
                    </td>
                    <td>${formatModuleDate(record.openedAt)}</td>
                    <td>${formatPrice(record.entry)} / ${record.stop ? formatPrice(record.stop) : "--"}</td>
                    <td>${record.take ? formatPrice(record.take) : "--"} / ${record.exit ? formatPrice(record.exit) : "--"}</td>
                    <td>${formatCompact(record.margin)}U / ${record.leverage}×</td>
                    <td class="${record.pnl >= 0 ? "trade-profit" : "trade-loss"}">
                      ${record.status === "open" ? "浮动" : `${record.pnl >= 0 ? "+" : ""}${record.pnl.toFixed(2)}U`}
                    </td>
                    <td>
                      <details class="position-events">
                        <summary>${record.events?.length || 0} 条</summary>
                        ${(record.events || [])
                          .map(
                            (event) =>
                              `<p>${formatModuleDate(event.time)} · ${escapeHtml(event.text)}</p>`
                          )
                          .join("")}
                      </details>
                    </td>
                  </tr>
                `
              )
              .join("")}
          </tbody>
        </table>
      `
      : '<div class="table-empty-row">暂无历史持仓</div>';
  }

  function formatDuration(milliseconds) {
    const minutes = Math.max(0, Math.floor(milliseconds / 60000));
    if (minutes < 60) return `运行 ${minutes} 分钟`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours < 24) return `运行 ${hours} 小时 ${rest} 分`;
    return `运行 ${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
  }

  function persistReviewTrades() {
    writeBusinessItem(
      STORAGE_KEYS.reviewTrades,
      JSON.stringify(state.reviewTrades.slice(0, 500))
    );
    broadcastSync("review");
    window.AxiomCloud?.queueSave("review");
  }

  function calculateReviewTrade(trade) {
    const side = trade.side === "short" ? "short" : "long";
    const direction = side === "long" ? 1 : -1;
    const margin = Number(trade.margin);
    const leverage = Number(trade.leverage);
    const entry = Number(trade.entry);
    const exit = Number(trade.exit);
    const riskPrice = Number(trade.risk);
    const fee = Number(trade.fee) || 0;
    const notional = margin * leverage;
    const grossPnl = direction * notional * ((exit - entry) / entry);
    const pnl = grossPnl - fee;
    const riskAmount =
      (Math.abs(entry - riskPrice) / entry) * notional + fee;
    return {
      ...trade,
      side,
      pnl,
      notional,
      returnPct: (pnl / margin) * 100,
      rMultiple: riskAmount ? pnl / riskAmount : 0
    };
  }

  function getReviewTrades() {
    return [...state.reviewTrades]
      .map(calculateReviewTrade)
      .sort((a, b) => Number(a.tradeTime) - Number(b.tradeTime));
  }

  function renderReviewModule() {
    const allTrades = getReviewTrades();
    const symbols = [...new Set(allTrades.map((trade) => trade.symbol))].sort();
    if (
      state.reviewSymbol !== "all" &&
      !symbols.includes(state.reviewSymbol)
    ) {
      state.reviewSymbol = "all";
    }
    const symbolOptions = [
      '<option value="all">全部币种</option>',
      ...symbols.map(
        (symbol) =>
          `<option value="${escapeHtml(symbol)}">${escapeHtml(symbol)}</option>`
      )
    ].join("");
    if (el.reviewSymbolFilter.innerHTML !== symbolOptions) {
      el.reviewSymbolFilter.innerHTML = symbolOptions;
    }
    el.reviewSymbolFilter.value = state.reviewSymbol;

    const symbolTrades =
      state.reviewSymbol === "all"
        ? allTrades
        : allTrades.filter((trade) => trade.symbol === state.reviewSymbol);
    const trades = symbolTrades.filter((trade) => {
      if (state.reviewFilter === "win") return trade.pnl > 0;
      if (state.reviewFilter === "loss") return trade.pnl <= 0;
      return true;
    });
    const wins = trades.filter((trade) => trade.pnl > 0);
    const losses = trades.filter((trade) => trade.pnl <= 0);
    const netPnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);
    let equity = state.settings.accountEquity;
    let peak = equity;
    let maxDrawdown = 0;
    const curve = [
      {
        time: trades[0]?.tradeTime ? Number(trades[0].tradeTime) - 1 : Date.now(),
        equity
      }
    ];
    trades.forEach((trade) => {
      equity += trade.pnl;
      peak = Math.max(peak, equity);
      maxDrawdown = Math.max(
        maxDrawdown,
        peak ? ((peak - equity) / peak) * 100 : 0
      );
      curve.push({
        time: Number(trade.tradeTime),
        equity,
        price: Number(trade.exit),
        trade
      });
    });
    const averageR = trades.length
      ? trades.reduce((sum, trade) => sum + trade.rMultiple, 0) / trades.length
      : 0;

    state.reviewCurve = curve;
    el.reviewTradeBadge.textContent =
      trades.length === allTrades.length
        ? `${trades.length} 笔`
        : `${trades.length} / ${allTrades.length} 笔`;
    el.reviewNetPnl.textContent = `${netPnl >= 0 ? "+" : ""}${formatCompact(
      netPnl
    )} U`;
    el.reviewNetPnl.className = netPnl >= 0 ? "positive" : "negative";
    el.reviewNetReturn.textContent = `${netPnl >= 0 ? "+" : ""}${(
      (netPnl / state.settings.accountEquity) *
      100
    ).toFixed(2)}% 账户`;
    el.reviewWinRate.textContent = trades.length
      ? `${((wins.length / trades.length) * 100).toFixed(1)}%`
      : "--";
    el.reviewWinLoss.textContent = `${wins.length} 胜 / ${losses.length} 负`;
    el.reviewAverageR.textContent = trades.length
      ? `${averageR >= 0 ? "+" : ""}${averageR.toFixed(2)}R`
      : "--";
    el.reviewAverageR.className = averageR >= 0 ? "positive" : "negative";
    el.reviewMaxDrawdown.textContent = trades.length
      ? `-${maxDrawdown.toFixed(2)}%`
      : "--";
    el.reviewTradeMeta.textContent = `${trades.length} / ${
      allTrades.length
    } 笔记录 · 账户同步`;
    el.reviewChartSummary.textContent = trades.length
      ? `起始 ${formatCompact(state.settings.accountEquity)} U · 当前 ${formatCompact(
          equity
        )} U`
      : "0 笔交易";

    const filtered = trades;
    el.reviewTradeRows.innerHTML = filtered.length
      ? [...filtered]
          .reverse()
          .map(
            (trade) => `
              <tr>
                <td>${formatReviewDate(trade.tradeTime)}</td>
                <td>${escapeHtml(trade.symbol)}</td>
                <td class="${trade.side === "long" ? "side-long" : "side-short"}">
                  ${trade.side === "long" ? "做多" : "做空"}
                </td>
                <td>${formatCompact(trade.margin)}U / ${trade.leverage}×</td>
                <td>${formatPrice(trade.entry)} → ${formatPrice(trade.exit)}</td>
                <td class="${trade.rMultiple >= 0 ? "trade-profit" : "trade-loss"}">
                  ${trade.rMultiple >= 0 ? "+" : ""}${trade.rMultiple.toFixed(2)}R
                </td>
                <td class="${trade.pnl >= 0 ? "trade-profit" : "trade-loss"}">
                  ${trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)} U
                </td>
                <td>${escapeHtml(trade.tag)}${trade.sample ? " · 示例" : ""}</td>
                <td>
                  <button class="review-delete" type="button" data-delete-trade="${escapeHtml(
                    trade.id
                  )}" aria-label="删除这笔交易">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3 4h10M6 4V2h4v2M5 6v7M8 6v7M11 6v7M4 4l1 10h6l1-10" />
                    </svg>
                  </button>
                </td>
              </tr>
            `
          )
          .join("")
      : `<tr class="table-empty-row"><td colspan="9">当前筛选没有交易</td></tr>`;

    const tagCounts = new Map();
    trades.forEach((trade) => {
      tagCounts.set(trade.tag, (tagCounts.get(trade.tag) || 0) + 1);
    });
    el.reviewInsightList.innerHTML = tagCounts.size
      ? [...tagCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(
            ([tag, count]) => `
              <div class="review-insight-row">
                <span>${escapeHtml(tag)}</span>
                <strong>${count} 笔</strong>
              </div>
            `
          )
          .join("")
      : '<div class="review-insight-row"><span>等待交易记录</span><strong>--</strong></div>';

    el.reviewChartLegend.textContent =
      state.reviewFilter === "win"
        ? "盈利贡献"
        : state.reviewFilter === "loss"
          ? "亏损贡献"
          : "累计盈亏";

    if (!trades.length) {
      el.reviewEmpty.classList.remove("hidden");
      el.reviewEmpty.querySelector("strong").textContent = "当前筛选没有交易";
      el.reviewEmpty.querySelector("p").textContent =
        "调整币种或盈利/亏损筛选后查看对应权益变化。";
      const context = el.reviewEquityChart.getContext("2d");
      context?.clearRect(
        0,
        0,
        el.reviewEquityChart.width,
        el.reviewEquityChart.height
      );
    } else {
      el.reviewEmpty.classList.add("hidden");
      drawModuleEquityChart(el.reviewEquityChart, curve, {
        key: "review",
        color:
          state.reviewFilter === "win"
            ? "#64d4ac"
            : state.reviewFilter === "loss"
              ? "#ff6969"
              : "#7fb0ff",
        fillColor:
          state.reviewFilter === "win"
            ? "rgba(100, 212, 172, 0.13)"
            : state.reviewFilter === "loss"
              ? "rgba(255, 105, 105, 0.12)"
              : "rgba(127, 176, 255, 0.13)"
      });
    }
  }

  function formatReviewDate(timestamp) {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    })
      .format(new Date(Number(timestamp)))
      .replaceAll("/", "-");
  }

  function openTradeJournalDialog() {
    const ticker = state.tickers.get(state.selected);
    const price = ticker?.price || state.candles.at(-1)?.close || 1;
    el.tradeSymbolInput.value = state.selected;
    el.tradeSideInput.value = "long";
    el.tradeMarginInput.value = state.settings.capital;
    el.tradeLeverageInput.value = state.settings.leverage;
    el.tradeEntryInput.value = Number(price.toFixed(6));
    el.tradeExitInput.value = Number(price.toFixed(6));
    el.tradeRiskInput.value = Number((price * 0.99).toFixed(6));
    el.tradeFeeInput.value = "1";
    el.tradeTagInput.value = "按计划执行";
    el.tradeNoteInput.value = "";
    el.tradeDateInput.value = new Date(
      Date.now() - new Date().getTimezoneOffset() * 60000
    )
      .toISOString()
      .slice(0, 16);
    el.tradeDialog.showModal();
  }

  function saveReviewTrade() {
    const symbol = String(el.tradeSymbolInput.value || "")
      .trim()
      .toUpperCase();
    const margin = Number(el.tradeMarginInput.value);
    const leverage = Number(el.tradeLeverageInput.value);
    const entry = Number(el.tradeEntryInput.value);
    const exit = Number(el.tradeExitInput.value);
    const risk = Number(el.tradeRiskInput.value);
    const fee = Number(el.tradeFeeInput.value);
    const tradeTime = el.tradeDateInput.value
      ? new Date(el.tradeDateInput.value).getTime()
      : Date.now();

    if (!/^[A-Z0-9]{3,24}$/.test(symbol)) {
      showToast("请输入有效的交易对，例如 BTCUSDT", "error");
      return;
    }
    if (
      !Number.isFinite(margin) ||
      margin <= 0 ||
      !Number.isFinite(leverage) ||
      leverage <= 0 ||
      leverage > 500 ||
      !Number.isFinite(entry) ||
      entry <= 0 ||
      !Number.isFinite(exit) ||
      exit <= 0 ||
      !Number.isFinite(risk) ||
      risk <= 0 ||
      !Number.isFinite(fee) ||
      fee < 0
    ) {
      showToast("请完整填写有效的交易数据，杠杆范围为 1–500×", "error");
      return;
    }

    state.reviewTrades.unshift({
      id: `trade-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      symbol,
      side: el.tradeSideInput.value,
      margin,
      leverage,
      entry,
      exit,
      risk,
      fee,
      tag: el.tradeTagInput.value,
      note: el.tradeNoteInput.value.trim(),
      tradeTime
    });
    persistReviewTrades();
    el.tradeDialog.close();
    renderReviewModule();
    showToast("交易已保存到研究账户");
  }

  function loadSampleReviewTrades() {
    const now = Date.now();
    const base = state.tickers.get(state.selected)?.price || 100;
    const samples = [
      {
        side: "long",
        entry: base * 0.98,
        exit: base * 1.005,
        margin: 30,
        leverage: 5,
        risk: base * 0.97,
        pnlDirection: 1,
        tag: "按计划执行",
        daysAgo: 5
      },
      {
        side: "short",
        entry: base * 1.01,
        exit: base * 1.025,
        margin: 30,
        leverage: 5,
        risk: base * 1.025,
        pnlDirection: -1,
        tag: "追单",
        daysAgo: 4
      },
      {
        side: "long",
        entry: base * 1.02,
        exit: base * 1.055,
        margin: 30,
        leverage: 5,
        risk: base * 1.008,
        pnlDirection: 1,
        tag: "提前止盈",
        daysAgo: 3
      },
      {
        side: "short",
        entry: base * 1.04,
        exit: base * 1.018,
        margin: 30,
        leverage: 5,
        risk: base * 1.052,
        pnlDirection: -1,
        tag: "按计划执行",
        daysAgo: 2
      },
      {
        side: "long",
        entry: base * 1.03,
        exit: base * 1.012,
        margin: 30,
        leverage: 5,
        risk: base * 1.01,
        pnlDirection: 1,
        tag: "扛单",
        daysAgo: 1
      }
    ].map((trade, index) => ({
      id: `sample-${now}-${index}`,
      symbol: state.selected,
      side: trade.side,
      margin: trade.margin,
      leverage: trade.leverage,
      entry: Number(trade.entry.toFixed(6)),
      exit: Number(trade.exit.toFixed(6)),
      risk: Number(trade.risk.toFixed(6)),
      fee: 1,
      tag: trade.tag,
      note: "模块示例记录，不代表真实交易。",
      tradeTime: now - trade.daysAgo * 86400000,
      sample: true
    }));
    state.reviewTrades = [...samples, ...state.reviewTrades];
    persistReviewTrades();
    renderReviewModule();
    showToast("已载入 5 笔示例交易，已明确标记为示例");
  }

  function deleteReviewTrade(id) {
    state.reviewTrades = state.reviewTrades.filter(
      (trade) => String(trade.id) !== String(id)
    );
    persistReviewTrades();
    renderReviewModule();
    showToast("交易记录已删除");
  }

  function bindEvents() {
    updateClock();
    window.setInterval(updateClock, 1000);

    el.themeButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleThemePopover();
    });
    el.accountButton?.addEventListener("click", closeThemePopover);
    document.querySelectorAll("[data-theme-option]").forEach((button) => {
      button.addEventListener("click", () => {
        applyTheme(button.dataset.themeOption, { persist: true });
      });
    });
    document.addEventListener("click", (event) => {
      if (
        !el.themePopover?.hidden &&
        !el.themePopover.contains(event.target) &&
        !el.themeButton?.contains(event.target)
      ) {
        closeThemePopover();
      }
    });

    document.querySelectorAll("[data-view]").forEach((button) => {
      button.addEventListener("click", () => setAppView(button.dataset.view));
    });
    el.riskNav.addEventListener("click", () => {
      setAppView("terminal");
      document
        .querySelectorAll(".primary-nav .nav-item")
        .forEach((button) => button.classList.remove("active"));
      el.riskNav.classList.add("active");
      window.requestAnimationFrame(() => {
        el.riskPanel.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    el.mobileSyncRefresh.addEventListener("click", () =>
      syncAllVisibleData({ manual: true })
    );
    document.querySelectorAll("[data-research-panel]").forEach((button) => {
      button.addEventListener("click", () =>
        setResearchPanel(button.dataset.researchPanel)
      );
    });

    document.querySelectorAll("[data-unavailable]").forEach((button) => {
      button.addEventListener("click", () => {
        showToast("研究模块将在后续版本开放");
      });
    });

    el.watchSearch.addEventListener("input", renderWatchlist);
    el.watchList.addEventListener("click", (event) => {
      const removeButton = event.target.closest("[data-remove-symbol]");
      if (removeButton) {
        removeWatchlistSymbol(removeButton.dataset.removeSymbol);
        return;
      }
      const selectButton = event.target.closest("[data-select-symbol]");
      if (selectButton) {
        selectMarket(selectButton.dataset.selectSymbol);
      }
    });

    el.starButton.addEventListener("click", () => {
      if (state.watchlist.includes(state.selected)) {
        removeWatchlistSymbol(state.selected);
      } else {
        addWatchlistSymbol(state.selected);
      }
    });

    el.openAddCoin.addEventListener("click", openMarketDialog);
    el.addMarketCard.addEventListener("click", openMarketDialog);
    el.restoreDefaults.addEventListener("click", restoreDefaults);
    el.dialogClose?.addEventListener("click", () => el.marketDialog.close());
    el.marketSearchInput.addEventListener("input", () => {
      state.instrumentQuery = el.marketSearchInput.value;
      renderInstrumentList();
    });
    el.instrumentList.addEventListener("click", (event) => {
      const item = event.target.closest("[data-instrument]");
      if (item) selectInstrument(item.dataset.instrument);
    });
    el.addSelectedMarket.addEventListener("click", confirmAddInstrument);
    el.marketScanRefresh.addEventListener("click", () =>
      runMarketScan({ manual: true })
    );
    el.marketScanRows.addEventListener("click", (event) => {
      const row = event.target.closest("[data-scan-symbol]");
      if (!row) return;
      selectMarket(row.dataset.scanSymbol).then(() => runMarketScan());
    });

    el.runResearchButton.addEventListener("click", () =>
      runResearchBacktest()
    );
    el.researchStrategy.addEventListener("change", () => {
      updateResearchModelNote();
      renderResearchHeader();
    });
    el.syncResearchRisk.addEventListener("click", () => {
      el.researchMargin.value = state.settings.capital;
      el.researchLeverage.value = state.settings.leverage;
      el.researchEquity.value = state.settings.accountEquity;
      showToast("已同步当前风控资金与杠杆");
    });
    el.startLiveTestButton.addEventListener("click", toggleLiveTest);
    el.refreshLiveTestButton.addEventListener("click", refreshLiveTestData);
    el.resetLiveTestButton.addEventListener("click", resetLiveTest);
    el.startAllLiveTestsButton.addEventListener("click", startAllLiveTests);
    el.pauseAllLiveTestsButton.addEventListener("click", pauseAllLiveTests);
    el.refreshAllLiveTestsButton.addEventListener("click", () =>
      refreshLiveSessions({ manual: true, force: true })
    );
    document
      .querySelectorAll("[data-live-session-filter]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          state.liveSessionFilter = button.dataset.liveSessionFilter;
          renderLiveMonitor();
        });
      });
    el.liveSessionList.addEventListener("click", async (event) => {
      const action = event.target.closest("[data-live-session-action]");
      if (!action) return;
      const key = action.dataset.sessionKey;
      if (action.dataset.liveSessionAction === "activate") {
        await activateLiveSession(key);
      } else if (action.dataset.liveSessionAction === "toggle") {
        await toggleLiveSession(key);
      } else if (action.dataset.liveSessionAction === "market") {
        await activateLiveSession(key, { openMarket: true });
      }
    });
    el.learningToggleButton.addEventListener("click", () => {
      state.learning.enabled = !state.learning.enabled;
      persistLearning();
      if (state.learning.enabled) ensureLearningModel();
      renderLearningModel();
      showToast(
        state.learning.enabled
          ? "自适应模型实时监测已开启"
          : "自适应模型实时监测已暂停"
      );
    });
    el.learningRetrainButton.addEventListener("click", () => {
      ensureLearningModel({ force: true });
      showToast("学习模型已重新训练");
    });
    el.learningThreshold.addEventListener("change", () => {
      state.learning.threshold = clampNumber(
        el.learningThreshold.value,
        0.51,
        0.9,
        0.56
      );
      persistLearning();
      renderLearningModel();
    });
    el.learningFilterLive.addEventListener("change", () => {
      state.learning.filterLive = el.learningFilterLive.checked;
      persistLearning();
      renderLearningModel();
    });
    document.querySelectorAll("[data-live-log-view]").forEach((button) => {
      button.addEventListener("click", () => {
        state.liveLogView = button.dataset.liveLogView;
        renderLiveTest();
      });
    });
    document.querySelectorAll("[data-live-margin-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        updateLiveMarginModeUI(button.dataset.liveMarginMode);
        applyLiveParametersToSession();
      });
    });
    document.querySelectorAll("[data-live-compound]").forEach((button) => {
      button.addEventListener("click", () => {
        updateLiveCompoundingUI(button.dataset.liveCompound === "true");
        applyLiveParametersToSession();
      });
    });
    [
      el.liveRiskPct,
      el.liveMarginPct,
      el.liveFixedMargin,
      el.liveLeverage
    ].forEach((input) => {
      input.addEventListener("change", applyLiveParametersToSession);
      input.addEventListener("blur", applyLiveParametersToSession);
    });

    el.openTradeDialog.addEventListener("click", openTradeJournalDialog);
    el.saveTradeButton.addEventListener("click", saveReviewTrade);
    el.loadSampleTrades.addEventListener("click", loadSampleReviewTrades);
    el.tradeSideInput.addEventListener("change", () => {
      const entry = Number(el.tradeEntryInput.value);
      if (entry > 0) {
        el.tradeRiskInput.value = Number(
          (entry * (el.tradeSideInput.value === "long" ? 0.99 : 1.01)).toFixed(
            6
          )
        );
      }
    });
    document.querySelectorAll("[data-review-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        state.reviewFilter = button.dataset.reviewFilter;
        resetEquityView("review");
        document.querySelectorAll("[data-review-filter]").forEach((item) => {
          item.classList.toggle("active", item === button);
        });
        renderReviewModule();
      });
    });
    el.reviewSymbolFilter.addEventListener("change", () => {
      state.reviewSymbol = el.reviewSymbolFilter.value;
      resetEquityView("review");
      renderReviewModule();
    });
    el.reviewTradeRows.addEventListener("click", (event) => {
      const deleteButton = event.target.closest("[data-delete-trade]");
      if (!deleteButton) return;
      if (window.confirm("确定删除这笔复盘记录？")) {
        deleteReviewTrade(deleteButton.dataset.deleteTrade);
      }
    });
    window.addEventListener("resize", () => {
      if (activeTheme) {
        window.clearTimeout(themeResizeTimer);
        themeResizeTimer = window.setTimeout(() => {
          startThemeAnimation(activeTheme, { resized: true });
        }, 120);
      }
      if (state.view === "research" && state.research.result) {
        drawModuleEquityChart(
          el.researchEquityChart,
          state.research.result.curve
        );
      }
      if (state.view === "review") {
        renderReviewModule();
      }
    });

    el.liveZoomIn.addEventListener("click", () =>
      zoomEquityChart("live", 0.8, 1)
    );
    el.liveZoomOut.addEventListener("click", () =>
      zoomEquityChart("live", 1.25, 1)
    );
    el.liveZoomReset.addEventListener("click", () => {
      resetEquityView("live");
      redrawEquityChart("live");
    });
    el.reviewZoomIn.addEventListener("click", () =>
      zoomEquityChart("review", 0.8, 1)
    );
    el.reviewZoomOut.addEventListener("click", () =>
      zoomEquityChart("review", 1.25, 1)
    );
    el.reviewZoomReset.addEventListener("click", () => {
      resetEquityView("review");
      redrawEquityChart("review");
    });
    bindEquityChartInteraction("live");
    bindEquityChartInteraction("review");

    document.querySelectorAll("[data-chart-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        state.chartMode = button.dataset.chartMode;
        document.querySelectorAll("[data-chart-mode]").forEach((item) => {
          item.classList.toggle("active", item === button);
        });
        drawChart();
        updateChartLevels();
      });
    });
    document.querySelectorAll("[data-depth-view]").forEach((button) => {
      button.addEventListener("click", () => {
        state.depth.view = button.dataset.depthView === "trades"
          ? "trades"
          : "book";
        renderDepthPanel();
      });
    });
    el.depthPrecision?.addEventListener("change", () => {
      state.depth.precision =
        el.depthPrecision.value === "auto"
          ? "auto"
          : Number(el.depthPrecision.value);
      renderDepthPanel();
    });
    document.querySelectorAll("[data-chart-tool]").forEach((button) => {
      button.addEventListener("click", () => {
        setChartTool(button.dataset.chartTool);
      });
    });
    document.querySelectorAll("[data-chart-color]").forEach((button) => {
      button.addEventListener("click", () => {
        state.chartUi.style.color = button.dataset.chartColor;
        const drawing = getChartWorkspace().drawings.find(
          (item) => item.id === state.chartUi.selectedDrawingId
        );
        if (drawing) {
          pushChartUndo();
          drawing.color = state.chartUi.style.color;
          drawing.updatedAt = Date.now();
          persistChartWorkspace();
          drawChart();
        }
        renderDrawingToolbar();
      });
    });
    document.querySelectorAll("[data-chart-width]").forEach((button) => {
      button.addEventListener("click", () => {
        state.chartUi.style.lineWidth = Number(button.dataset.chartWidth);
        const drawing = getChartWorkspace().drawings.find(
          (item) => item.id === state.chartUi.selectedDrawingId
        );
        if (drawing) {
          pushChartUndo();
          drawing.lineWidth = state.chartUi.style.lineWidth;
          drawing.updatedAt = Date.now();
          persistChartWorkspace();
          drawChart();
        }
        renderDrawingToolbar();
      });
    });
    el.deleteChartDrawing?.addEventListener(
      "click",
      deleteSelectedChartDrawing
    );
    el.undoChartDrawing?.addEventListener("click", undoChartDrawing);
    el.redoChartDrawing?.addEventListener("click", redoChartDrawing);
    el.clearChartDrawings?.addEventListener("click", () => {
      if (
        getChartWorkspace().drawings.length &&
        window.confirm("清空当前币种和周期的全部画图？")
      ) {
        clearAllChartDrawings();
      }
    });
    el.indicatorManagerButton?.addEventListener("click", () => {
      renderIndicatorSettings();
      el.indicatorDialog.showModal();
    });
    el.closeIndicatorDialog?.addEventListener("click", () => {
      el.indicatorDialog.close();
    });
    el.saveIndicatorSettings?.addEventListener("click", () => {
      readIndicatorSettingsFromUI();
      el.indicatorDialog.close();
    });
    el.resetIndicatorSettings?.addEventListener("click", () => {
      getChartWorkspace().config = normalizeChartConfig();
      persistChartWorkspace();
      renderIndicatorSettings();
      drawChart();
      updateChartLevels();
    });
    [
      "chartEmaEnabled",
      "chartEmaPeriod1",
      "chartEmaPeriod2",
      "chartEmaPeriod3",
      "chartSarEnabled",
      "chartSarStart",
      "chartSarStep",
      "chartSarMax",
      "chartSrEnabled",
      "chartSrPivot",
      "chartSrCluster",
      "chartSrMax",
      "chartSuperEnabled",
      "chartSuperPeriod",
      "chartSuperMultiplier",
      "chartDonchianEnabled",
      "chartDonchianPeriod",
      "chartMacdEnabled",
      "chartMacdFast",
      "chartMacdSlow",
      "chartMacdSignal",
      "chartKdjEnabled",
      "chartKdjPeriod",
      "chartKdjK",
      "chartKdjD"
    ].forEach((id) => {
      el[id]?.addEventListener("change", readIndicatorSettingsFromUI);
    });
    el.saveChartText?.addEventListener("click", saveChartTextDrawing);
    el.cancelChartText?.addEventListener("click", cancelChartTextDrawing);
    el.chartTextInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveChartTextDrawing();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelChartTextDrawing();
      }
    });
    document.querySelectorAll("[data-chart-indicator-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.chartIndicatorToggle;
        const config = getChartWorkspace().config;
        if (!config[key]) return;
        config[key].enabled = !config[key].enabled;
        persistChartWorkspace();
        renderIndicatorSettings();
        drawChart();
        updateChartLevels();
      });
    });

    document.querySelectorAll("[data-interval]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (button.dataset.interval === state.interval) return;
        state.interval = button.dataset.interval;
        state.liveTest =
          state.liveTests[`${state.selected}:${state.interval}`] || null;
        activateChartWorkspace();
        resetChartView();
        document.querySelectorAll("[data-interval]").forEach((item) => {
          item.classList.toggle("active", item === button);
        });
        state.scan.runToken = Date.now();
        state.scan.running = false;
        state.scan.updatedAt = null;
        state.scan.interval = null;
        state.scan.results.clear();
        await loadCandles();
        runMarketScan({ manual: true });
      });
    });

    el.refreshButton.addEventListener("click", async () => {
      await Promise.all([
        refreshTickers({ manual: true }),
        loadCandles({ silent: true }),
        refreshMarketDepth({ manual: true })
      ]);
    });
    el.retryChart.addEventListener("click", () => {
      loadCandles();
      refreshTickers();
      refreshMarketDepth();
    });
    el.recalculateButton.addEventListener("click", () => {
      runStrategy();
      drawChart();
      showToast("已按最新K线重新评估策略");
    });
    el.openingPushToggle?.addEventListener("click", toggleOpeningPush);
    el.openingCommandSelector?.addEventListener("change", () => {
      state.openingSignals.selectedCommandId =
        el.openingCommandSelector.value || null;
      persistOpeningSignals();
      renderOpeningCommand();
    });
    el.copyOpeningCommand?.addEventListener("click", async () => {
      const command = selectedOpeningCommand();
      if (!command) return;
      try {
        await navigator.clipboard.writeText(buildOpeningCommandText(command));
        showToast("开仓指令已复制");
      } catch {
        showToast("复制失败，请手动选择指令文本", "error");
      }
    });
    el.openingAlertClose?.addEventListener("click", () => {
      el.openingAlert.hidden = true;
    });
    el.openingAlertOpen?.addEventListener("click", openOpeningCommandPanel);

    el.priceChart.addEventListener("pointerdown", handleChartPointerDown);
    el.priceChart.addEventListener("pointermove", handleChartPointer);
    el.priceChart.addEventListener("pointerup", handleChartPointerUp);
    el.priceChart.addEventListener("pointercancel", handleChartPointerUp);
    el.priceChart.addEventListener("pointerleave", clearChartPointer);
    el.priceChart.addEventListener("wheel", handleChartWheel, {
      passive: false
    });
    el.priceChart.addEventListener("dblclick", () => {
      if (state.chartUi.tool === "cursor" && !state.chartUi.selectedDrawingId) {
        resetChartView();
      }
    });
    el.priceChart.addEventListener("keydown", handleChartKeydown);
    el.chartZoomIn.addEventListener("click", () => zoomChart(0.8, 1));
    el.chartZoomOut.addEventListener("click", () => zoomChart(1.25, 1));
    el.chartZoomReset.addEventListener("click", resetChartView);
    el.chartFullscreen.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await el.chartStage.requestFullscreen();
      } catch {
        showToast("当前浏览器不支持图表全屏", "error");
      }
    });
    document.addEventListener("fullscreenchange", () => {
      window.setTimeout(drawChart, 40);
    });

    el.leverageRange.addEventListener("input", () => {
      el.leverageInput.value = el.leverageRange.value;
      updateSettingsFromInputs();
    });
    el.leverageInput.addEventListener("input", () => {
      const value = clampNumber(el.leverageInput.value, 1, 500, 200);
      el.leverageRange.value = value;
      updateSettingsFromInputs();
    });
    [
      el.accountEquityInput,
      el.capitalInput,
      el.stopRoiInput,
      el.takeRoiInput
    ].forEach((input) => {
      input.addEventListener("input", updateSettingsFromInputs);
      input.addEventListener("blur", () => {
        updateSettingsFromInputs();
        syncSettingsUI();
      });
    });
    document.querySelectorAll("#marginModeControl button").forEach((button) => {
      button.addEventListener("click", () => {
        document
          .querySelectorAll("#marginModeControl button")
          .forEach((item) =>
            item.classList.toggle("active", item === button)
          );
        updateSettingsFromInputs();
      });
    });
    el.syncLiveEquity.addEventListener("change", () => {
      state.settings.syncLiveEquity = el.syncLiveEquity.checked;
      persistState();
      if (el.syncLiveEquity.checked) syncRiskEquityFromLive({ force: true });
      showToast(
        el.syncLiveEquity.checked
          ? "账户总资金已开始跟随实时验证权益"
          : "已停止自动同步实时权益"
      );
    });
    el.syncEquityNow.addEventListener("click", () => {
      if (!state.liveTest) {
        showToast("请先启动实时验证", "error");
        return;
      }
      syncRiskEquityFromLive({ force: true });
      showToast("账户总资金已同步为当前实时权益");
    });
    document.querySelectorAll("#stopModeControl button").forEach((button) => {
      button.addEventListener("click", () => {
        document
          .querySelectorAll("#stopModeControl button")
          .forEach((item) => item.classList.toggle("active", item === button));
        el.stopRoiGroup.classList.toggle(
          "hidden",
          button.dataset.stopMode === "dynamic"
        );
        updateSettingsFromInputs();
      });
    });
    el.applySettings.addEventListener("click", () => {
      updateSettingsFromInputs();
      showToast("当前风控参数已保存到研究账户");
    });
    el.protectionPreset.addEventListener("click", applyProtectionPreset);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeThemePopover();
      }
      if (
        event.key === "/" &&
        !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) &&
        !el.marketDialog.open
      ) {
        event.preventDefault();
        el.watchSearch.focus();
      }
      if (event.key === "Escape" && document.activeElement === el.leverageInput) {
        el.leverageInput.blur();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (!themeAnimationFrame) startThemeAnimation(activeTheme);
        syncAllVisibleData();
      }
    });
    window.addEventListener("offline", () => {
      setSourceStatus("网络中断 · 实时数据暂停", "error");
      updateMobileSyncStatus();
    });
    window.addEventListener("online", () => {
      setSourceStatus("正在恢复实时行情", "loading");
      syncAllVisibleData();
    });
    syncChannel?.addEventListener("message", (event) => {
      const scope = event.data?.scope;
      if (
        event.data?.userId === window.AxiomAuth?.user?.id &&
        ["preferences", "live", "learning", "review", "signals", "chart"].includes(scope)
      ) {
        applyExternalSync(scope);
      }
    });
    window.addEventListener("storage", (event) => {
      const scopeMap = {
        [businessStorageKey(STORAGE_KEYS.watchlist)]: "preferences",
        [businessStorageKey(STORAGE_KEYS.selected)]: "preferences",
        [businessStorageKey(STORAGE_KEYS.settings)]: "preferences",
        [businessStorageKey(STORAGE_KEYS.liveTests)]: "live",
        [businessStorageKey(STORAGE_KEYS.learning)]: "learning",
        [businessStorageKey(STORAGE_KEYS.reviewTrades)]: "review",
        [businessStorageKey(STORAGE_KEYS.openingSignals)]: "signals",
        [businessStorageKey(STORAGE_KEYS.chartWorkspaces)]: "chart"
      };
      const scope = scopeMap[event.key];
      if (scope) applyExternalSync(scope);
    });
  }

  async function removeLegacyOfflineSupport() {
    if ("serviceWorker" in navigator) {
      const registrations =
        await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map((registration) => registration.unregister())
      );
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("axiom-shell-"))
          .map((key) => caches.delete(key))
      );
    }
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("axiom.offline.candles.v1.")) {
        localStorage.removeItem(key);
      }
    }
  }

  async function initialize() {
    if (!state.watchlist.includes(state.selected)) {
      state.selected = state.watchlist[0];
    }
    applyTheme(state.settings.theme);
    if (navigator.onLine === false) {
      setSourceStatus("网络未连接 · 等待实时行情", "error");
    } else {
      setSourceStatus("正在连接行情", "loading");
    }
    await removeLegacyOfflineSupport().catch(() => {});

    bindEvents();
    syncSettingsUI();
    el.researchMargin.value = state.settings.capital;
    el.researchLeverage.value = state.settings.leverage;
    el.researchEquity.value = state.settings.accountEquity;
    updateResearchModelNote();
    renderReviewModule();
    renderLiveTest();
    renderLearningModel();
    renderWatchlist();
    renderMarketHeader();
    renderOpeningCommand();
    renderDepthPanel();
    renderIndicatorSettings();
    renderDrawingToolbar();
    window.AxiomAuth?.revealApp();

    chartObserver = new ResizeObserver(() => {
      drawChart();
      updateChartLevels();
    });
    chartObserver.observe(el.chartStage);

    await Promise.all([
      refreshTickers(),
      loadCandles(),
      refreshMarketDepth()
    ]);
    markDataSynced("应用已就绪");

    state.autoRefreshTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refreshTickers();
    }, SYNC_INTERVALS.tickers);
    window.setInterval(() => {
      if (
        document.visibilityState !== "visible" ||
        state.view !== "terminal"
      ) {
        return;
      }
      refreshMarketDepth();
    }, SYNC_INTERVALS.depth);
    window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      loadCandles({ silent: true });
    }, SYNC_INTERVALS.candles);
    window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (state.view === "terminal") runMarketScan();
    }, SYNC_INTERVALS.scan);
    window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refreshLiveSessions();
    }, SYNC_INTERVALS.live);
    runMarketScan();
    refreshLiveSessions();
    updateMobileSyncStatus();
  }

  async function bootstrap() {
    try {
      const auth = await window.AxiomAuth.ready;
      await window.AxiomCloud.prepare(auth);
      hydrateStateFromStorage();
      window.AxiomCloud.setChangeHandler(applyCloudSync);
      window.AxiomCloud.setErrorHandler((message) => {
        showToast(message, "error");
        updateMobileSyncStatus();
      });
      await initialize();
    } catch (error) {
      window.AxiomAuth?.showBootstrapError(
        error?.message || "账户数据载入失败，请检查网络后重试。"
      );
    }
  }

  bootstrap();
})();
