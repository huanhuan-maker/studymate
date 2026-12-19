(() => {
  "use strict";
  const update = StudyUpdate;
  const alarm = "studymate-check-updates";
  const retryAfter = 15 * 60 * 1000;
  let checking;
  async function status(force = false) {
    const current = chrome.runtime.getManifest().version;
    const development = (await chrome.management.getSelf()).installType === "development";
    const stored = await chrome.storage.local.get([update.stateKey, update.enabledKey]);
    const enabled = stored[update.enabledKey] !== false;
    let state = stored[update.stateKey] || {};
    const interval = state.error ? retryAfter : update.period;
    if (development && (force || enabled && Date.now() - (state.attemptedAt || 0) >= interval)) {
      if (!checking) {
        checking = (async () => {
          const attemptedAt = Date.now();
          try { state = { latest: await update.latest(), checkedAt: Date.now(), attemptedAt, error: "" }; }
          catch (error) { state = { ...state, attemptedAt, error: error.name === "TimeoutError" ? "GitHub 连接超时" : error instanceof TypeError ? "无法连接 GitHub" : error.message || "无法连接 GitHub" }; }
          await chrome.storage.local.set({ [update.stateKey]: state });
          return state;
        })().finally(() => { checking = null; });
      }
      state = await checking;
    }
    return { ...state, current, development, enabled,
      available: development && !!state.latest && update.compare(state.latest.version, current) > 0 };
  }
  async function start() {
    if ((await chrome.management.getSelf()).installType !== "development") return;
    await chrome.alarms.create(alarm, { delayInMinutes: 1, periodInMinutes: retryAfter / 60000 });
  }
  chrome.runtime.onInstalled.addListener(() => start().catch(() => {}));
  chrome.runtime.onStartup.addListener(() => start().catch(() => {}));
  chrome.alarms.onAlarm.addListener(a => { if (a.name === alarm) status().catch(() => {}); });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message?.study !== "update-status") return;
    const fromPage = sender.url === chrome.runtime.getURL("updates/index.html");
    status(fromPage && message.force === true).then(reply, () => reply({ current: chrome.runtime.getManifest().version, error: "更新检查暂时不可用" }));
    return true;
  });
})();
