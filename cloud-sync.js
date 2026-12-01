(() => {
  "use strict";

  const LEGACY_KEYS = {
    watchlist: "axiom.watchlist.v1",
    selected: "axiom.selected.v1",
    settings: "axiom.settings.v2",
    reviewTrades: "axiom.reviewTrades.v1",
    liveTest: "axiom.liveStrategyTest.v1",
    liveTests: "axiom.liveStrategyTests.v2",
    learning: "axiom.adaptiveLearning.v1"
  };
  const SAVED_MARKER = "axiom.legacyImported.v1";
  const CHART_WORKSPACES_KEY = "axiom.chartWorkspaces.v1";
  const SAVE_DEBOUNCE_MS = 500;

  let auth = null;
  let client = null;
  let userId = "";
  let channel = null;
  let pendingScopes = new Set();
  let pendingChartKeys = new Set();
  let pendingTimer = null;
  let flushing = false;
  let changeHandler = null;
  let errorHandler = null;
  let reviewSnapshot = new Map();
  let liveSnapshot = new Map();
  let learningSnapshot = new Map();
  let chartSnapshot = new Map();

  function scopedKey(baseKey) {
    return (
      window.AxiomAuth?.storageKey(baseKey) ||
      `axiom.pending-auth.${baseKey}`
    );
  }

  function readJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function readLegacyPayload() {
    const storedLiveTests = readJson(LEGACY_KEYS.liveTests, {});
    const liveTests =
      storedLiveTests &&
      typeof storedLiveTests === "object" &&
      !Array.isArray(storedLiveTests)
        ? storedLiveTests
        : {};
    const legacyLive = readJson(LEGACY_KEYS.liveTest, null);
    if (!Object.keys(liveTests).length && legacyLive?.symbol && legacyLive?.interval) {
      liveTests[`${legacyLive.symbol}:${legacyLive.interval}`] = legacyLive;
    }
    const watchlist = readJson(LEGACY_KEYS.watchlist, []);
    const reviewTrades = readJson(LEGACY_KEYS.reviewTrades, []);
    const settings = readJson(LEGACY_KEYS.settings, {});
    const learning = readJson(LEGACY_KEYS.learning, {});
    return {
      watchlist: Array.isArray(watchlist) ? watchlist : [],
      selected: localStorage.getItem(LEGACY_KEYS.selected) || "",
      settings:
        settings && typeof settings === "object" && !Array.isArray(settings)
          ? settings
          : {},
      reviewTrades: Array.isArray(reviewTrades) ? reviewTrades : [],
      liveTests,
      learning:
        learning && typeof learning === "object" && !Array.isArray(learning)
          ? learning
          : {}
    };
  }

  function hasLegacyData(payload) {
    return Boolean(
      payload.watchlist?.length ||
        payload.reviewTrades?.length ||
        Object.keys(payload.liveTests || {}).length ||
        Object.keys(payload.learning?.models || {}).length ||
        Object.keys(payload.settings || {}).length
    );
  }

  function currentPreferences() {
    return {
      watchlist: readJson(scopedKey(LEGACY_KEYS.watchlist), []),
      selected: localStorage.getItem(scopedKey(LEGACY_KEYS.selected)) || "",
      settings: readJson(scopedKey(LEGACY_KEYS.settings), {}),
      learningSettings: readJson(scopedKey(LEGACY_KEYS.learning), {})
    };
  }

  function currentReviewTrades() {
    return readJson(scopedKey(LEGACY_KEYS.reviewTrades), []);
  }

  function currentLiveTests() {
    return readJson(scopedKey(LEGACY_KEYS.liveTests), {});
  }

  function currentLearning() {
    return readJson(scopedKey(LEGACY_KEYS.learning), {
      enabled: true,
      filterLive: true,
      threshold: 0.56,
      models: {},
      logs: {}
    });
  }

  function cachePreferences(row) {
    localStorage.setItem(
      scopedKey(LEGACY_KEYS.watchlist),
      JSON.stringify(Array.isArray(row.watchlist) ? row.watchlist : [])
    );
    localStorage.setItem(
      scopedKey(LEGACY_KEYS.selected),
      row.selected_symbol || ""
    );
    writeJson(scopedKey(LEGACY_KEYS.settings), row.settings || {});

    const learning = currentLearning();
    const learningSettings = row.learning_settings || {};
    learning.enabled = learningSettings.enabled !== false;
    learning.filterLive = learningSettings.filterLive !== false;
    learning.threshold = Number(learningSettings.threshold || 0.56);
    writeJson(scopedKey(LEGACY_KEYS.learning), learning);
  }

  function cacheReview(rows, rebuild = false) {
    const trades = rebuild ? [] : currentReviewTrades();
    const tradesById = new Map(trades.map((trade) => [String(trade.id), trade]));
    rows.forEach((row) => {
      const id = String(row.trade_id);
      if (row.deleted_at) {
        tradesById.delete(id);
      } else if (row.payload && typeof row.payload === "object") {
        tradesById.set(id, { ...row.payload, id });
      }
    });
    const next = Array.from(tradesById.values()).slice(0, 500);
    writeJson(scopedKey(LEGACY_KEYS.reviewTrades), next);
    reviewSnapshot = new Map(next.map((trade) => [String(trade.id), trade]));
  }

  function cacheLiveSessions(rows, rebuild = false) {
    const sessions = rebuild ? {} : currentLiveTests();
    rows.forEach((row) => {
      if (!row.session_key) return;
      if (row.deleted_at) {
        delete sessions[row.session_key];
      } else if (row.payload && typeof row.payload === "object") {
        sessions[row.session_key] = row.payload;
      }
    });
    writeJson(scopedKey(LEGACY_KEYS.liveTests), sessions);
    liveSnapshot = new Map(
      Object.entries(sessions).map(([key, value]) => [
        key,
        JSON.stringify(value)
      ])
    );
  }

  function cacheLearningRows(rows, rebuild = false) {
    const learning = currentLearning();
    if (rebuild) {
      learning.models = {};
      learning.logs = {};
    }
    rows.forEach((row) => {
      if (!row.model_key) return;
      if (row.deleted_at) {
        delete learning.models[row.model_key];
        delete learning.logs[row.model_key];
        return;
      }
      if (row.payload?.model) {
        learning.models[row.model_key] = row.payload.model;
      }
      learning.logs[row.model_key] = Array.isArray(row.payload?.logs)
        ? row.payload.logs
        : [];
    });
    writeJson(scopedKey(LEGACY_KEYS.learning), learning);
    learningSnapshot = new Map(
      Object.entries(learning.models).map(([key, value]) => [
        key,
        JSON.stringify({
          model: value,
          logs: learning.logs[key] || []
        })
      ])
    );
  }

  function currentChartWorkspaces() {
    return readJson(scopedKey(CHART_WORKSPACES_KEY), {});
  }

  function cacheChartRows(rows, rebuild = false) {
    const pending = readJson(scopedKey("axiom.chartPending.v1"), {});
    const workspaces = rebuild ? {} : currentChartWorkspaces();
    const remoteSnapshot = rebuild ? new Map() : new Map(chartSnapshot);
    rows.forEach((row) => {
      if (!row?.symbol || !row?.interval) return;
      const key = `${row.symbol}:${row.interval}`;
      const remoteValue = {
        config: row.indicator_config || {},
        drawings: Array.isArray(row.drawings) ? row.drawings : [],
        updatedAt: row.updated_at
          ? new Date(row.updated_at).getTime()
          : Date.now()
      };
      remoteSnapshot.set(
        key,
        JSON.stringify({
          config: remoteValue.config,
          drawings: remoteValue.drawings
        })
      );
      if (!pending[key]) workspaces[key] = remoteValue;
    });
    Object.entries(pending).forEach(([key, value]) => {
      if (value && typeof value === "object") workspaces[key] = value;
    });
    writeJson(scopedKey(CHART_WORKSPACES_KEY), workspaces);
    chartSnapshot = remoteSnapshot;
  }

  function backupAndRemoveLegacy(payload) {
    writeJson(scopedKey("axiom.legacyBackup.v1"), {
      importedAt: new Date().toISOString(),
      payload
    });
    Object.values(LEGACY_KEYS).forEach((key) => localStorage.removeItem(key));
    localStorage.setItem(SCOPED_SAVED_KEY(), userId);
  }

  function SCOPED_SAVED_KEY() {
    return `axiom.legacyOwner.${userId}.v1`;
  }

  async function fetchCloudState() {
    const [preferences, reviews, live, learning, charts] = await Promise.all([
      client
        .from("workspace_preferences")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle(),
      client
        .from("review_trades")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false }),
      client.from("live_sessions").select("*").eq("user_id", userId),
      client.from("learning_models").select("*").eq("user_id", userId),
      client.from("chart_workspaces").select("*").eq("user_id", userId)
    ]);
    const error =
      preferences.error ||
      reviews.error ||
      live.error ||
      learning.error ||
      charts.error;
    if (error) throw error;
    return {
      preferences: preferences.data,
      reviews: reviews.data || [],
      live: live.data || [],
      learning: learning.data || [],
      charts: charts.data || []
    };
  }

  function cacheCloudState(state) {
    if (state.preferences) cachePreferences(state.preferences);
    cacheReview(state.reviews, true);
    cacheLiveSessions(state.live, true);
    cacheLearningRows(state.learning, true);
    cacheChartRows(state.charts, true);
  }

  async function prepareRealAccount() {
    let state = await fetchCloudState();
    const payload = readLegacyPayload();
    if (!state.preferences) {
      const { data, error } = await client.rpc("import_my_legacy_state", {
        payload
      });
      if (error) throw error;
      if (data !== false && hasLegacyData(payload)) {
        backupAndRemoveLegacy(payload);
      }
      state = await fetchCloudState();
    } else if (hasLegacyData(payload)) {
      // 云端已有数据时保留当前账户备份，并清理旧的公共键，避免下一账号继承。
      backupAndRemoveLegacy(payload);
    }
    cacheCloudState(state);
  }

  function prepareDemoAccount() {
    if (localStorage.getItem(scopedKey(LEGACY_KEYS.watchlist)) === null) {
      const payload = readLegacyPayload();
      writeJson(scopedKey(LEGACY_KEYS.watchlist), payload.watchlist || []);
      if (payload.selected) {
        localStorage.setItem(scopedKey(LEGACY_KEYS.selected), payload.selected);
      }
      writeJson(scopedKey(LEGACY_KEYS.settings), payload.settings || {});
      writeJson(scopedKey(LEGACY_KEYS.reviewTrades), payload.reviewTrades || []);
      writeJson(scopedKey(LEGACY_KEYS.liveTests), payload.liveTests || {});
      writeJson(scopedKey(LEGACY_KEYS.learning), payload.learning || {});
    }
    reviewSnapshot = new Map(
      currentReviewTrades().map((trade) => [String(trade.id), trade])
    );
    liveSnapshot = new Map(
      Object.entries(currentLiveTests()).map(([key, value]) => [
        key,
        JSON.stringify(value)
      ])
    );
    const learning = currentLearning();
    learningSnapshot = new Map(
      Object.entries(learning.models || {}).map(([key, value]) => [
        key,
        JSON.stringify({ model: value, logs: learning.logs?.[key] || [] })
      ])
    );
    chartSnapshot = new Map(
      Object.entries(currentChartWorkspaces()).map(([key, value]) => [
        key,
        JSON.stringify({ config: value.config, drawings: value.drawings })
      ])
    );
  }

  function emitError(error) {
    const message =
      error?.message || error?.error_description || "账户数据同步失败";
    errorHandler?.(message);
  }

  function applyRemoteRow(scope, row) {
    if (!row || row.user_id !== userId) return;
    if (scope === "preferences") {
      cachePreferences(row);
    } else if (scope === "review") {
      cacheReview([row]);
    } else if (scope === "live") {
      cacheLiveSessions([row]);
    } else if (scope === "learning") {
      cacheLearningRows([row]);
    } else if (scope === "chart") {
      cacheChartRows([row]);
    }
    changeHandler?.(scope);
  }

  function subscribeRealtime() {
    if (!client || channel || !userId) return;
    channel = client
      .channel(`axiom-account-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workspace_preferences",
          filter: `user_id=eq.${userId}`
        },
        (payload) => applyRemoteRow("preferences", payload.new)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "review_trades",
          filter: `user_id=eq.${userId}`
        },
        (payload) => applyRemoteRow("review", payload.new)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "live_sessions",
          filter: `user_id=eq.${userId}`
        },
        (payload) => applyRemoteRow("live", payload.new)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "learning_models",
          filter: `user_id=eq.${userId}`
        },
        (payload) => applyRemoteRow("learning", payload.new)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chart_workspaces",
          filter: `user_id=eq.${userId}`
        },
        (payload) => applyRemoteRow("chart", payload.new)
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") {
          emitError("实时同步连接中断，恢复网络后会自动重连。");
        }
      });
  }

  async function savePreferences() {
    const preferences = currentPreferences();
    const { error } = await client.from("workspace_preferences").upsert(
      {
        user_id: userId,
        watchlist: preferences.watchlist,
        selected_symbol: preferences.selected,
        settings: preferences.settings,
        learning_settings: {
          enabled: preferences.learningSettings.enabled !== false,
          filterLive: preferences.learningSettings.filterLive !== false,
          threshold: preferences.learningSettings.threshold ?? 0.56
        }
      },
      { onConflict: "user_id" }
    );
    if (error) throw error;
  }

  async function saveReview() {
    const trades = currentReviewTrades();
    const nextSnapshot = new Map(
      trades.map((trade) => [String(trade.id), trade])
    );
    const changed = trades.filter(
      (trade) =>
        JSON.stringify(reviewSnapshot.get(String(trade.id))) !==
        JSON.stringify(trade)
    );
    const removed = Array.from(reviewSnapshot.keys()).filter(
      (id) => !nextSnapshot.has(id)
    );
    if (changed.length) {
      const { error } = await client.from("review_trades").upsert(
        changed.map((trade) => ({
          user_id: userId,
          trade_id: String(trade.id),
          payload: trade,
          deleted_at: null
        })),
        { onConflict: "user_id,trade_id" }
      );
      if (error) throw error;
    }
    if (removed.length) {
      const { error } = await client
        .from("review_trades")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .in("trade_id", removed);
      if (error) throw error;
    }
    reviewSnapshot = nextSnapshot;
  }

  async function saveLive() {
    const sessions = currentLiveTests();
    const nextSnapshot = new Map(
      Object.entries(sessions).map(([key, value]) => [
        key,
        JSON.stringify(value)
      ])
    );
    const changed = Object.entries(sessions).filter(
      ([key, value]) =>
        liveSnapshot.get(key) !== JSON.stringify(value)
    );
    const removed = Array.from(liveSnapshot.keys()).filter(
      (key) => !nextSnapshot.has(key)
    );
    if (changed.length) {
      const { error } = await client.from("live_sessions").upsert(
        changed.map(([key, value]) => ({
          user_id: userId,
          session_key: key,
          payload: value,
          deleted_at: null
        })),
        { onConflict: "user_id,session_key" }
      );
      if (error) throw error;
    }
    if (removed.length) {
      const { error } = await client
        .from("live_sessions")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .in("session_key", removed);
      if (error) throw error;
    }
    liveSnapshot = nextSnapshot;
  }

  async function saveLearning() {
    const learning = currentLearning();
    await savePreferences();
    const nextSnapshot = new Map(
      Object.entries(learning.models || {}).map(([key, value]) => [
        key,
        JSON.stringify({ model: value, logs: learning.logs?.[key] || [] })
      ])
    );
    const changed = Array.from(nextSnapshot.entries()).filter(
      ([key, value]) => learningSnapshot.get(key) !== value
    );
    const removed = Array.from(learningSnapshot.keys()).filter(
      (key) => !nextSnapshot.has(key)
    );
    if (changed.length) {
      const { error } = await client.from("learning_models").upsert(
        changed.map(([key, value]) => ({
          user_id: userId,
          model_key: key,
          payload: JSON.parse(value),
          deleted_at: null
        })),
        { onConflict: "user_id,model_key" }
      );
      if (error) throw error;
    }
    if (removed.length) {
      const { error } = await client
        .from("learning_models")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .in("model_key", removed);
      if (error) throw error;
    }
    learningSnapshot = nextSnapshot;
  }

  async function saveCharts() {
    const workspaces = currentChartWorkspaces();
    const keys = pendingChartKeys.size
      ? new Set(pendingChartKeys)
      : new Set(Object.keys(workspaces));
    const changed = [...keys].flatMap((key) => {
      const value = workspaces[key];
      if (!value) return [];
      const serialized = JSON.stringify({
        config: value.config,
        drawings: value.drawings
      });
      if (chartSnapshot.get(key) === serialized) return [];
      const separator = key.indexOf(":");
      if (separator < 0) return [];
      return [
        {
          key,
          serialized,
          row: {
            user_id: userId,
            symbol: key.slice(0, separator),
            interval: key.slice(separator + 1),
            indicator_config: value.config || {},
            drawings: Array.isArray(value.drawings) ? value.drawings : []
          }
        }
      ];
    });
    if (changed.length) {
      const { error } = await client.from("chart_workspaces").upsert(
        changed.map((item) => item.row),
        { onConflict: "user_id,symbol,interval" }
      );
      if (error) throw error;
      changed.forEach((item) => {
        chartSnapshot.set(item.key, item.serialized);
        pendingChartKeys.delete(item.key);
      });
      const pending = readJson(scopedKey("axiom.chartPending.v1"), {});
      changed.forEach((item) => delete pending[item.key]);
      writeJson(scopedKey("axiom.chartPending.v1"), pending);
    } else {
      pendingChartKeys.clear();
      localStorage.removeItem(scopedKey("axiom.chartPending.v1"));
    }
  }

  async function flush() {
    if (
      flushing ||
      !client ||
      !userId ||
      auth?.isDemo ||
      navigator.onLine === false ||
      !pendingScopes.size
    ) {
      return;
    }
    flushing = true;
    window.clearTimeout(pendingTimer);
    pendingTimer = null;
    const scopes = new Set(pendingScopes);
    try {
      for (const scope of scopes) {
        if (scope === "preferences") await savePreferences();
        if (scope === "review") await saveReview();
        if (scope === "live") await saveLive();
        if (scope === "learning") await saveLearning();
        if (scope === "chart") await saveCharts();
        pendingScopes.delete(scope);
      }
      localStorage.removeItem(scopedKey("axiom.syncPending.v1"));
    } catch (error) {
      writeJson(
        scopedKey("axiom.syncPending.v1"),
        Array.from(pendingScopes)
      );
      emitError(error);
    } finally {
      flushing = false;
      if (pendingScopes.size) scheduleFlush();
    }
  }

  function scheduleFlush() {
    if (auth?.isDemo) return;
    writeJson(scopedKey("axiom.syncPending.v1"), Array.from(pendingScopes));
    window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
  }

  function queueSave(scope, detail = {}) {
    if (
      !["preferences", "review", "live", "learning", "chart"].includes(scope)
    ) {
      return;
    }
    if (scope === "chart" && detail.chartKey) {
      pendingChartKeys.add(detail.chartKey);
      const pending = readJson(scopedKey("axiom.chartPending.v1"), {});
      const workspace = currentChartWorkspaces()[detail.chartKey];
      if (workspace) pending[detail.chartKey] = workspace;
      writeJson(scopedKey("axiom.chartPending.v1"), pending);
    }
    pendingScopes.add(scope);
    scheduleFlush();
  }

  async function prepare(nextAuth) {
    auth = nextAuth;
    client = nextAuth.client;
    userId = nextAuth.user?.id || "";
    if (!userId) throw new Error("登录状态无效");

    if (nextAuth.isDemo) {
      prepareDemoAccount();
      return;
    }

    await prepareRealAccount();
    const pending = readJson(scopedKey("axiom.syncPending.v1"), []);
    pending.forEach((scope) => pendingScopes.add(scope));
    subscribeRealtime();
    if (pendingScopes.size && navigator.onLine) scheduleFlush();
  }

  function setChangeHandler(handler) {
    changeHandler = handler;
  }

  function setErrorHandler(handler) {
    errorHandler = handler;
  }

  function clearActiveCache() {
    window.clearTimeout(pendingTimer);
    channel?.unsubscribe();
    channel = null;
    if (!userId) return;
    const prefix = `axiom.u.${userId}.`;
    Object.keys(localStorage)
      .filter((key) => key.startsWith(prefix))
      .forEach((key) => localStorage.removeItem(key));
  }

  window.addEventListener("online", flush);
  window.addEventListener("pagehide", () => {
    if (pendingScopes.size) flush();
  });
  window.addEventListener("axiom:before-signout", clearActiveCache);

  window.AxiomCloud = {
    prepare,
    queueSave,
    flush,
    setChangeHandler,
    setErrorHandler,
    clearActiveCache
  };
})();
