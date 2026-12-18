(() => {
  "use strict";

  const defaults = Object.freeze({
    baseUrl: "http://127.0.0.1:3425/v1",
    apiKey: "magpie",
    model: "group/group",
    timeoutSeconds: 90,
    retries: 1,
    stream: true,
  });
  const route = "/chat/completions";
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

  function normalize(config) {
    const address = config.baseUrl.trim();
    let url;
    try {
      url = new URL(address);
    } catch {
      throw new Error("请输入完整的 API 地址，例如 http://127.0.0.1:3425/v1。");
    }

    if (url.protocol !== "https:" && !(url.protocol === "http:" && localHosts.has(url.hostname))) {
      throw new Error("远程 API 地址需要使用 HTTPS。本机回环地址可以使用 HTTP。");
    }
    if (url.username || url.password || url.search || url.hash) {
      throw new Error("请使用不含用户名、密码、查询参数或锚点的 API 地址。");
    }

    const apiKey = config.apiKey.trim();
    if (!/^[!-~]{0,4096}$/.test(apiKey)) {
      throw new Error("API Key 可留空，填写时请确认其中没有空格或换行。");
    }
    const model = config.model.trim();
    if (!model || model.length > 300 || /[\s\u0000-\u001f\u007f]/.test(model)) {
      throw new Error("请输入完整的模型名，例如 group/group。");
    }

    const baseUrl = url.origin + url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
    const timeoutSeconds = Number(config.timeoutSeconds ?? 90);
    const retries = Number(config.retries ?? 1);
    if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 15 || timeoutSeconds > 300 || !Number.isInteger(retries) || retries < 0 || retries > 2) throw new Error("超时应为 15 到 300 秒，重试次数应为 0 到 2 次。");
    return { baseUrl, apiKey, model, timeoutSeconds, retries, stream: config.stream !== false };
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      // An extension-origin database keeps the bearer token out of web-page content scripts.
      const request = indexedDB.open("magpie-api-settings", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("settings");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function withStore(mode, operation) {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction("settings", mode);
        let value;
        operation(transaction.objectStore("settings"), (result) => { value = result; });
        transaction.oncomplete = () => resolve(value);
        transaction.onabort = () => reject(transaction.error ?? new Error("API 设置存储失败。"));
      });
    } finally {
      database.close();
    }
  }

  function getValue(store, key, receive) {
    const request = store.get(key);
    request.onsuccess = () => receive(request.result);
  }

  async function read() {
    const stored = await withStore("readonly", (store, receive) => getValue(store, "solver", receive));
    return stored === undefined ? { ...defaults,saved:false } : normalize(stored);
  }

  async function save(config) {
    const saved = normalize(config);
    await withStore("readwrite", (store) => { store.put(saved, "solver"); });
    return saved;
  }

  function todayUsage(previous) {
    const date = new Date();
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
    if (previous?.day === day) return previous;
    return { day, exercise: 0, screenshot: 0 };
  }

  function usage() {
    return withStore("readonly", (store, receive) => {
      getValue(store, "daily-usage", (previous) => receive(todayUsage(previous)));
    });
  }

  function recordRequest(kind) {
    if (kind !== "exercise" && kind !== "screenshot") throw new TypeError("Unknown usage category.");
    // Serialize the read and write so simultaneous requests don't lose a count.
    return withStore("readwrite", (store) => {
      getValue(store, "daily-usage", (previous) => {
        const current = todayUsage(previous);
        current[kind] += 1;
        store.put(current, "daily-usage");
      });
    });
  }

  const history = () => withStore("readonly", (store, receive) =>
    getValue(store, "local-chat", entries => receive(entries ?? [])));
  function updateHistory(change) {
    return withStore("readwrite", store => {
      getValue(store, "local-chat", entries => store.put(change(entries ?? []), "local-chat"));
    });
  }
  globalThis.magpieApiSettings = Object.freeze({ defaults, normalize, read, save, route, usage, recordRequest, history, updateHistory });
})();
