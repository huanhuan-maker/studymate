(() => {
  "use strict";

  const settings = globalThis.magpieApiSettings;
  const form = document.querySelector("#api-settings");
  const saveButton = document.querySelector("#save-settings");
  const restoreButton = document.querySelector("#restore-defaults");
  const toggleKey = document.querySelector("#toggle-key");
  const status = document.querySelector("#status");
  const { baseUrl, apiKey, model, timeoutSeconds, retries, stream } = form.elements;

  function fill(config) {
    baseUrl.value = config.baseUrl;
    apiKey.value = config.apiKey;
    model.value = config.model;
    timeoutSeconds.value = config.timeoutSeconds ?? 90;
    retries.value = config.retries ?? 1;
    stream.checked = config.stream !== false;
  }

  function showStatus(message, error = false) {
    status.textContent = message;
    status.classList.toggle("is-error", error);
  }

  toggleKey.addEventListener("click", () => {
    const visible = apiKey.type === "password";
    apiKey.type = visible ? "text" : "password";
    toggleKey.textContent = visible ? "隐藏" : "显示";
    toggleKey.setAttribute("aria-pressed", String(visible));
  });

  form.addEventListener("input", () => showStatus(""));
  restoreButton.addEventListener("click", () => {
    fill(settings.defaults);
    showStatus("已填入默认值。点击保存设置后生效。");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    let config;
    try {
      config = settings.normalize({ baseUrl: baseUrl.value, apiKey: apiKey.value, model: model.value, timeoutSeconds: timeoutSeconds.value, retries: retries.value, stream: stream.checked });
    } catch (error) {
      showStatus(error.message, true);
      return;
    }

    saveButton.disabled = true;
    restoreButton.disabled = true;
    [baseUrl, apiKey, model, timeoutSeconds, retries].forEach((input) => { input.readOnly = true; });
    try {
      fill(await settings.save(config));
      showStatus("已保存。下一次解题会使用这套配置。");
    } catch {
      showStatus("未能保存 API 设置，请重试。", true);
    } finally {
      saveButton.disabled = false;
      restoreButton.disabled = false;
      [baseUrl, apiKey, model, timeoutSeconds, retries].forEach((input) => { input.readOnly = false; });
    }
  });

  restoreButton.disabled = true;
  [baseUrl, apiKey, model, timeoutSeconds, retries].forEach(input => { input.readOnly = true; });
  stream.disabled = true;
  settings.read().then(fill).catch(() => {
    showStatus("未能读取已保存的设置。可重新填写并保存。", true);
  }).finally(() => {
    saveButton.disabled = false;
    restoreButton.disabled = false;
    [baseUrl, apiKey, model, timeoutSeconds, retries].forEach(input => { input.readOnly = false; });
    stream.disabled = false;
  });
})();
