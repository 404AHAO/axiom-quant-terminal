const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const dns = require("node:dns");
const { execFile } = require("node:child_process");
const { URL } = require("node:url");

dns.setDefaultResultOrder("ipv4first");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";
const BINANCE = "https://fapi.binance.com";
const BINANCE_SPOT = "https://api.binance.com";
const OKX = "https://www.okx.com";
const BYBIT = "https://api.bybit.com";
const cache = new Map();
const marketSourceHealth = new Map();
let preferredMarketSource = null;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function getCached(key) {
  const hit = cache.get(key);
  if (!hit || hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function setCached(key, value, ttlMs) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function requestJson(url, timeoutMs = 1800) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "AxiomQuantTerminal/1.0"
      }
    });

    if (!response.ok) {
      throw new Error(`Upstream ${response.status} for ${url}`);
    }

    return await response.json();
  } catch (error) {
    if (process.platform === "win32") {
      return requestJsonViaPowerShell(url);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function requestJsonViaPowerShell(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const allowedHosts = new Set([
      "fapi.binance.com",
      "api.binance.com",
      "www.okx.com",
      "api.bybit.com"
    ]);
    if (!allowedHosts.has(parsed.hostname)) {
      reject(new Error("行情代理目标不在允许列表"));
      return;
    }

    const safeUrl = parsed.toString().replaceAll("'", "%27");
    const script = [
      "$ProgressPreference='SilentlyContinue'",
      "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8",
      `(Invoke-WebRequest -UseBasicParsing -Uri '${safeUrl}' -TimeoutSec 7).Content`
    ].join("; ");

    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        encoding: "utf8",
        timeout: 9000,
        maxBuffer: 24 * 1024 * 1024,
        windowsHide: true
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message).trim().slice(0, 180);
          reject(new Error(`系统网络代理请求失败：${detail}`));
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new Error("系统网络代理返回了无法解析的数据"));
        }
      }
    );
  });
}
function normalizeSymbol(symbol) {
  const value = String(symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,24}$/.test(value)) {
    throw new Error("交易对格式无效");
  }
  return value;
}

function okxSwapSymbol(symbol) {
  const normalized = normalizeSymbol(symbol);
  if (!normalized.endsWith("USDT")) {
    throw new Error("OKX 备用行情仅支持 USDT 永续");
  }
  return `${normalized.slice(0, -4)}-USDT-SWAP`;
}

function binanceTicker(raw) {
  return {
    symbol: raw.symbol,
    price: Number(raw.lastPrice),
    change24h: Number(raw.priceChangePercent),
    high24h: Number(raw.highPrice),
    low24h: Number(raw.lowPrice),
    volume24h: Number(raw.volume),
    quoteVolume24h: Number(raw.quoteVolume),
    provider: "Binance Futures",
    updatedAt: Number(raw.closeTime) || Date.now()
  };
}

function binanceSpotTicker(raw, symbol) {
  return {
    symbol,
    price: Number(raw.lastPrice),
    change24h: Number(raw.priceChangePercent),
    high24h: Number(raw.highPrice),
    low24h: Number(raw.lowPrice),
    volume24h: Number(raw.volume),
    quoteVolume24h: Number(raw.quoteVolume),
    provider: "Binance Spot",
    updatedAt: Number(raw.closeTime) || Date.now()
  };
}

function okxTicker(raw, symbol) {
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
    provider: "OKX Swap",
    updatedAt: Number(raw.ts) || Date.now()
  };
}

function bybitTicker(raw, symbol) {
  const last = Number(raw.lastPrice);
  return {
    symbol,
    price: last,
    change24h: Number(raw.price24hPcnt) * 100,
    high24h: Number(raw.highPrice24h),
    low24h: Number(raw.lowPrice24h),
    volume24h: Number(raw.volume24h),
    quoteVolume24h: Number(raw.turnover24h),
    provider: "Bybit Futures",
    updatedAt: Date.now()
  };
}

function marketSources() {
  const sources = [
    "Binance Futures",
    "OKX Swap",
    "Bybit Futures",
    "Binance Spot"
  ];
  if (!preferredMarketSource) return sources;
  return [
    preferredMarketSource,
    ...sources.filter((source) => source !== preferredMarketSource)
  ];
}

function markSourceSuccess(source) {
  preferredMarketSource = source;
  marketSourceHealth.set(source, {
    ok: true,
    checkedAt: Date.now()
  });
}

function markSourceFailure(source, error) {
  marketSourceHealth.set(source, {
    ok: false,
    checkedAt: Date.now(),
    error: String(error?.message || error).slice(0, 160)
  });
  if (preferredMarketSource === source) preferredMarketSource = null;
}

async function fetchBinanceTickers(symbols) {
  const raws = await requestJson(`${BINANCE}/fapi/v1/ticker/24hr`);
  const wanted = new Set(symbols);
  return raws
    .filter((item) => wanted.has(item.symbol))
    .map(binanceTicker);
}

async function fetchOkxTickers(symbols) {
  const raw = await requestJson(`${OKX}/api/v5/market/tickers?instType=SWAP`);
  const byInstrument = new Map(
    (raw.data || []).map((item) => [item.instId, item])
  );

  return symbols.flatMap((symbol) => {
    try {
      const instrument = okxSwapSymbol(symbol);
      const item = byInstrument.get(instrument);
      return item ? [okxTicker(item, symbol)] : [];
    } catch {
      return [];
    }
  });
}

async function fetchBybitTickers(symbols) {
  const raw = await requestJson(
    `${BYBIT}/v5/market/tickers?category=linear`
  );
  const bySymbol = new Map(
    (raw.result?.list || []).map((item) => [item.symbol, item])
  );
  return symbols.flatMap((symbol) => {
    const item = bySymbol.get(symbol);
    return item ? [bybitTicker(item, symbol)] : [];
  });
}

async function fetchBinanceSpotTickers(symbols) {
  const raws = await requestJson(`${BINANCE_SPOT}/api/v3/ticker/24hr`);
  const wanted = new Set(symbols);
  return raws.flatMap((item) => {
    if (!wanted.has(item.symbol) || !Number(item.lastPrice)) return [];
    return [binanceSpotTicker(item, item.symbol)];
  });
}

async function fetchTickersFromSource(source, symbols) {
  if (source === "Binance Futures") return fetchBinanceTickers(symbols);
  if (source === "OKX Swap") return fetchOkxTickers(symbols);
  if (source === "Bybit Futures") return fetchBybitTickers(symbols);
  return fetchBinanceSpotTickers(symbols);
}

async function getTickers(symbols) {
  const normalized = symbols.map(normalizeSymbol);
  const cacheKey = `tickers:${normalized.sort().join(",")}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const sources = marketSources();
  const trySource = async (source) => {
    try {
      const fetched = await fetchTickersFromSource(source, normalized);
      if (fetched.length < normalized.length) {
        throw new Error("返回数据不完整");
      }
      markSourceSuccess(source);
      return { source, tickers: fetched };
    } catch (error) {
      markSourceFailure(source, error);
      throw new Error(`${source}: ${error.message}`);
    }
  };

  let winner = null;
  if (preferredMarketSource) {
    try {
      winner = await trySource(preferredMarketSource);
    } catch {
      // The remaining routes race in parallel below.
    }
  }
  if (!winner) {
    const attempts = (preferredMarketSource
      ? sources.filter((source) => source !== preferredMarketSource)
      : sources
    ).map(trySource);
    try {
      winner = await Promise.any(attempts);
    } catch (error) {
      const reasons = (error.errors || [])
        .map((item) => item.message)
        .slice(-3)
        .join("；");
      throw new Error(`所有行情线路均不可用：${reasons || error.message}`);
    }
  }

  setCached(cacheKey, winner.tickers, 5000);
  return winner.tickers;
}

async function getBinanceCandles(symbol, interval, limit) {
  const query = new URLSearchParams({
    symbol,
    interval,
    limit: String(limit)
  });
  const rows = await requestJson(`${BINANCE}/fapi/v1/klines?${query}`);
  return rows.map((row) => ({
    time: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
    quoteVolume: Number(row[7])
  }));
}

async function getOkxCandles(symbol, interval, limit) {
  const barMap = {
    "5m": "5m",
    "15m": "15m",
    "1h": "1H",
    "4h": "4H",
    "1d": "1D",
    "1w": "1W",
    "1M": "1M"
  };
  const query = new URLSearchParams({
    instId: okxSwapSymbol(symbol),
    bar: barMap[interval] || "15m",
    limit: String(limit)
  });
  const raw = await requestJson(`${OKX}/api/v5/market/candles?${query}`);
  return (raw.data || [])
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
}

async function getBinanceSpotCandles(symbol, interval, limit) {
  const query = new URLSearchParams({
    symbol,
    interval,
    limit: String(limit)
  });
  const rows = await requestJson(
    `${BINANCE_SPOT}/api/v3/klines?${query}`
  );
  return rows.map((row) => ({
    time: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
    quoteVolume: Number(row[7])
  }));
}

async function getBybitCandles(symbol, interval, limit) {
  const intervalMap = {
    "5m": "5",
    "15m": "15",
    "1h": "60",
    "4h": "240",
    "1d": "D",
    "1w": "W",
    "1M": "M"
  };
  const query = new URLSearchParams({
    category: "linear",
    symbol,
    interval: intervalMap[interval] || "15",
    limit: String(limit)
  });
  const raw = await requestJson(`${BYBIT}/v5/market/kline?${query}`);
  return (raw.result?.list || [])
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
}

async function getCandlesFromSource(source, symbol, interval, limit) {
  if (source === "Binance Futures") {
    return getBinanceCandles(symbol, interval, limit);
  }
  if (source === "OKX Swap") {
    return getOkxCandles(symbol, interval, limit);
  }
  if (source === "Bybit Futures") {
    return getBybitCandles(symbol, interval, limit);
  }
  return getBinanceSpotCandles(symbol, interval, limit);
}

async function getCandles(symbol, interval, limit) {
  const safeSymbol = normalizeSymbol(symbol);
  const safeInterval = ["5m", "15m", "1h", "4h", "1d", "1w", "1M"].includes(
    interval
  )
    ? interval
    : "15m";
  const safeLimit = Math.min(Math.max(Number(limit) || 160, 40), 300);
  const cacheKey = `candles:${safeSymbol}:${safeInterval}:${safeLimit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const trySource = async (source) => {
    try {
      const candidate = await getCandlesFromSource(
        source,
        safeSymbol,
        safeInterval,
        safeLimit
      );
      if (!candidate.length) throw new Error("暂无K线");
      markSourceSuccess(source);
      return { provider: source, data: candidate };
    } catch (error) {
      markSourceFailure(source, error);
      throw new Error(`${source}: ${error.message}`);
    }
  };

  const sources = marketSources();
  let winner = null;
  if (preferredMarketSource) {
    try {
      winner = await trySource(preferredMarketSource);
    } catch {
      // Race all remaining providers when the remembered route fails.
    }
  }
  if (!winner) {
    const attempts = (preferredMarketSource
      ? sources.filter((source) => source !== preferredMarketSource)
      : sources
    ).map(trySource);
    try {
      winner = await Promise.any(attempts);
    } catch (error) {
      const reasons = (error.errors || [])
        .map((item) => item.message)
        .slice(-3)
        .join("；");
      throw new Error(`所有K线线路均不可用：${reasons || error.message}`);
    }
  }

  const { data, provider } = winner;

  const result = { symbol: safeSymbol, interval: safeInterval, provider, data };
  const cacheTtl =
    safeInterval === "5m"
      ? 5000
      : ["1d", "1w", "1M"].includes(safeInterval)
        ? 60000
        : 12000;
  setCached(cacheKey, result, cacheTtl);
  return result;
}

function normalizeBookSide(rows) {
  let total = 0;
  return (rows || []).map((row) => {
    const price = Number(row[0]);
    const size = Number(row[1]);
    total += size;
    return { price, size, total };
  });
}

async function getBinanceOrderBook(symbol, limit) {
  const query = new URLSearchParams({
    symbol,
    limit: String(limit)
  });
  const raw = await requestJson(`${BINANCE}/fapi/v1/depth?${query}`);
  return {
    asks: normalizeBookSide(raw.asks),
    bids: normalizeBookSide(raw.bids)
  };
}

async function getOkxOrderBook(symbol, limit) {
  const query = new URLSearchParams({
    instId: okxSwapSymbol(symbol),
    sz: String(limit)
  });
  const raw = await requestJson(`${OKX}/api/v5/market/books?${query}`);
  const row = raw.data?.[0];
  if (!row) throw new Error("盘口暂无数据");
  return {
    asks: normalizeBookSide(row.asks),
    bids: normalizeBookSide(row.bids)
  };
}

async function getBybitOrderBook(symbol, limit) {
  const query = new URLSearchParams({
    category: "linear",
    symbol,
    limit: String(limit)
  });
  const raw = await requestJson(`${BYBIT}/v5/market/orderbook?${query}`);
  return {
    asks: normalizeBookSide(raw.result?.a),
    bids: normalizeBookSide(raw.result?.b)
  };
}

async function getBinanceSpotOrderBook(symbol, limit) {
  const query = new URLSearchParams({
    symbol,
    limit: String(limit)
  });
  const raw = await requestJson(`${BINANCE_SPOT}/api/v3/depth?${query}`);
  return {
    asks: normalizeBookSide(raw.asks),
    bids: normalizeBookSide(raw.bids)
  };
}

async function getOrderBookFromSource(source, symbol, limit) {
  if (source === "Binance Futures") {
    return getBinanceOrderBook(symbol, limit);
  }
  if (source === "OKX Swap") return getOkxOrderBook(symbol, limit);
  if (source === "Bybit Futures") return getBybitOrderBook(symbol, limit);
  return getBinanceSpotOrderBook(symbol, limit);
}

async function getOrderBook(symbol, limit) {
  const safeSymbol = normalizeSymbol(symbol);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 5), 50);
  const cacheKey = `orderbook:${safeSymbol}:${safeLimit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const trySource = async (source) => {
    try {
      const book = await getOrderBookFromSource(source, safeSymbol, safeLimit);
      if (!book.asks.length || !book.bids.length) {
        throw new Error("盘口数据不完整");
      }
      markSourceSuccess(source);
      return { provider: source, ...book };
    } catch (error) {
      markSourceFailure(source, error);
      throw new Error(`${source}: ${error.message}`);
    }
  };

  let winner;
  try {
    winner = await Promise.any(marketSources().map(trySource));
  } catch (error) {
    const reasons = (error.errors || [])
      .map((item) => item.message)
      .slice(-3)
      .join("；");
    throw new Error(`所有盘口线路均不可用：${reasons || error.message}`);
  }
  const result = {
    symbol: safeSymbol,
    provider: winner.provider,
    asks: winner.asks.slice(0, safeLimit),
    bids: winner.bids.slice(0, safeLimit),
    updatedAt: Date.now()
  };
  setCached(cacheKey, result, 2500);
  return result;
}

async function getBinanceTrades(symbol, limit) {
  const query = new URLSearchParams({
    symbol,
    limit: String(limit)
  });
  const rows = await requestJson(`${BINANCE}/fapi/v1/trades?${query}`);
  return rows.map((row) => ({
    id: String(row.id),
    time: Number(row.time),
    price: Number(row.price),
    size: Number(row.qty),
    side: row.isBuyerMaker ? "sell" : "buy"
  }));
}

async function getOkxTrades(symbol, limit) {
  const query = new URLSearchParams({
    instId: okxSwapSymbol(symbol),
    limit: String(limit)
  });
  const raw = await requestJson(`${OKX}/api/v5/market/trades?${query}`);
  return (raw.data || []).map((row) => ({
    id: String(row.tradeId),
    time: Number(row.ts),
    price: Number(row.px),
    size: Number(row.sz),
    side: row.side === "buy" ? "buy" : "sell"
  }));
}

async function getBybitTrades(symbol, limit) {
  const query = new URLSearchParams({
    category: "linear",
    symbol,
    limit: String(limit)
  });
  const raw = await requestJson(`${BYBIT}/v5/market/recent-trade?${query}`);
  return (raw.result?.list || []).map((row) => ({
    id: String(row.execId),
    time: Number(row.time),
    price: Number(row.price),
    size: Number(row.size),
    side: row.side === "Buy" ? "buy" : "sell"
  }));
}

async function getBinanceSpotTrades(symbol, limit) {
  const query = new URLSearchParams({
    symbol,
    limit: String(limit)
  });
  const rows = await requestJson(`${BINANCE_SPOT}/api/v3/trades?${query}`);
  return rows.map((row) => ({
    id: String(row.id),
    time: Number(row.time),
    price: Number(row.price),
    size: Number(row.qty),
    side: row.isBuyerMaker ? "sell" : "buy"
  }));
}

async function getTradesFromSource(source, symbol, limit) {
  if (source === "Binance Futures") return getBinanceTrades(symbol, limit);
  if (source === "OKX Swap") return getOkxTrades(symbol, limit);
  if (source === "Bybit Futures") return getBybitTrades(symbol, limit);
  return getBinanceSpotTrades(symbol, limit);
}

async function getRecentTrades(symbol, limit) {
  const safeSymbol = normalizeSymbol(symbol);
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 5), 60);
  const cacheKey = `trades:${safeSymbol}:${safeLimit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const trySource = async (source) => {
    try {
      const trades = await getTradesFromSource(source, safeSymbol, safeLimit);
      if (!trades.length) throw new Error("成交数据为空");
      markSourceSuccess(source);
      return { provider: source, trades };
    } catch (error) {
      markSourceFailure(source, error);
      throw new Error(`${source}: ${error.message}`);
    }
  };

  let winner;
  try {
    winner = await Promise.any(marketSources().map(trySource));
  } catch (error) {
    const reasons = (error.errors || [])
      .map((item) => item.message)
      .slice(-3)
      .join("；");
    throw new Error(`所有成交线路均不可用：${reasons || error.message}`);
  }
  const result = {
    symbol: safeSymbol,
    provider: winner.provider,
    trades: winner.trades.slice(0, safeLimit),
    updatedAt: Date.now()
  };
  setCached(cacheKey, result, 2500);
  return result;
}

async function getInstruments() {
  const cached = getCached("instruments");
  if (cached) return cached;

  const [exchangeInfo, tickers] = await Promise.all([
    requestJson(`${BINANCE}/fapi/v1/exchangeInfo`),
    requestJson(`${BINANCE}/fapi/v1/ticker/24hr`)
  ]);
  const tickerMap = new Map(tickers.map((item) => [item.symbol, item]));
  const markets = (exchangeInfo.symbols || [])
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

  setCached("instruments", markets, 300000);
  return markets;
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

async function handleApi(requestUrl, response) {
  try {
    if (requestUrl.pathname === "/api/health") {
      return sendJson(response, 200, {
        ok: true,
        service: "Axiom Quant Terminal",
        preferredMarketSource,
        sources: Object.fromEntries(marketSourceHealth),
        timestamp: Date.now()
      });
    }

    if (requestUrl.pathname === "/api/ticker") {
      const symbol = normalizeSymbol(requestUrl.searchParams.get("symbol"));
      const tickers = await getTickers([symbol]);
      const ticker = tickers.find((item) => item.symbol === symbol);
      if (!ticker) throw new Error(`未找到 ${symbol} 永续合约行情`);
      return sendJson(response, 200, { ok: true, ticker });
    }

    if (requestUrl.pathname === "/api/tickers") {
      const requested = String(requestUrl.searchParams.get("symbols") || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 30);
      if (!requested.length) throw new Error("请提供 symbols 参数");
      const tickers = await getTickers(requested);
      return sendJson(response, 200, { ok: true, tickers });
    }

    if (requestUrl.pathname === "/api/candles") {
      const candles = await getCandles(
        requestUrl.searchParams.get("symbol"),
        requestUrl.searchParams.get("interval"),
        requestUrl.searchParams.get("limit")
      );
      return sendJson(response, 200, { ok: true, ...candles });
    }

    if (requestUrl.pathname === "/api/orderbook") {
      const orderBook = await getOrderBook(
        requestUrl.searchParams.get("symbol"),
        requestUrl.searchParams.get("limit")
      );
      return sendJson(response, 200, { ok: true, ...orderBook });
    }

    if (requestUrl.pathname === "/api/trades") {
      const trades = await getRecentTrades(
        requestUrl.searchParams.get("symbol"),
        requestUrl.searchParams.get("limit")
      );
      return sendJson(response, 200, { ok: true, ...trades });
    }

    if (requestUrl.pathname === "/api/instruments") {
      const instruments = await getInstruments();
      return sendJson(response, 200, { ok: true, instruments });
    }

    return sendJson(response, 404, { ok: false, error: "接口不存在" });
  } catch (error) {
    const isValidation = /无效|仅支持|请提供|未找到|暂无/.test(error.message);
    return sendJson(response, isValidation ? 400 : 502, {
      ok: false,
      error: error.message || "行情请求失败"
    });
  }
}

function serveStatic(requestUrl, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  if (pathname === "/") pathname = "/index.html";
  const resolved = path.resolve(ROOT, `.${pathname}`);
  const relative = path.relative(ROOT, resolved);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.stat(resolved, (error, stat) => {
    if (error || !stat.isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    const extension = path.extname(resolved).toLowerCase();
    const shouldRevalidate = [".html", ".css", ".js"].includes(extension);
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
      "Cache-Control": shouldRevalidate
        ? "no-cache"
        : "public, max-age=300",
      "X-Content-Type-Options": "nosniff"
    });
    fs.createReadStream(resolved).pipe(response);
  });
}

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  if (requestUrl.pathname.startsWith("/api/")) {
    handleApi(requestUrl, response);
    return;
  }

  serveStatic(requestUrl, response);
});

server.listen(PORT, HOST, () => {
  console.log(`Axiom Quant Terminal running at http://${HOST}:${PORT}`);
  console.log("Public market data only. No API key or order execution is enabled.");
});
