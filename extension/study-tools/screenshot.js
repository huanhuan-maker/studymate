(() => {
  "use strict";

  const settings = globalThis.magpieApiSettings;
  const form = document.querySelector("#screenshot-form");
  const fileInput = document.querySelector("#screenshot");
  const preview = document.querySelector("#screenshot-preview");
  const question = document.querySelector("#question");
  const submit = document.querySelector("#solve-screenshot");
  const clear = document.querySelector("#clear-screenshot");
  const result = document.querySelector("#answer-result");
  const answer = document.querySelector("#answer");
  const analysis = document.querySelector("#analysis");
  const analysisLabel = document.querySelector("#analysis-label");
  const dailyUsage = document.querySelector("#daily-usage");
  const status = document.querySelector("#status");
  let image = "";
  let version = 0;
  let running = false;

  function showStatus(message, error = false) {
    status.textContent = message;
    status.classList.toggle("is-error", error);
  }

  async function refreshUsage() {
    try {
      const counts = await settings.usage();
      dailyUsage.textContent = `今日截图 ${counts.screenshot} 次 · 解题助手 ${counts.exercise} 次`;
    } catch {
      dailyUsage.textContent = "暂时无法读取今日用量。";
    }
  }

  function resetImage() {
    version += 1;
    image = "";
    preview.hidden = true;
    preview.removeAttribute("src");
    result.hidden = true;
    submit.disabled = true;
    clear.disabled = true;
    showStatus("");
  }

  async function loadImage(file) {
    resetImage();
    const current = version;
    if (!file || file.size > 16 * 1024 * 1024) {
      showStatus("请选择不超过 16 MB 的题目图片。", true);
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      try {
        if (current !== version) return;
        const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d", { alpha: false });
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        image = canvas.toDataURL("image/jpeg", 0.9);
      } finally {
        bitmap.close();
      }
      preview.src = image;
      preview.hidden = false;
      submit.disabled = false;
      clear.disabled = false;
    } catch {
      if (current === version) showStatus("这张图片无法读取，请换一张截图。", true);
    }
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) loadImage(fileInput.files[0]);
  });
  document.addEventListener("paste", (event) => {
    if (running) return;
    const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    fileInput.value = "";
    loadImage(file);
  });
  clear.addEventListener("click", () => {
    fileInput.value = "";
    resetImage();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!image || running) return;
    running = true;
    fileInput.disabled = submit.disabled = clear.disabled = true;
    result.hidden = true;
    showStatus("正在等待答题 API…");
    try {
      const reply = await chrome.runtime.sendMessage({ magpieAction: "solve-screenshot", image, question: question.value });
      if (reply?.errNo !== 0 || !reply.result?.option) {
        showStatus(reply?.errorMessage || "未收到可用的答案。", true);
        return;
      }
      answer.textContent = Array.isArray(reply.result.answer) ? reply.result.answer.join("\n") : reply.result.option;
      analysis.textContent = reply.result.analysis || "";
      analysisLabel.hidden = analysis.hidden = !analysis.textContent;
      result.hidden = false;
      showStatus("");
    } catch {
      showStatus("扩展后台暂时不可用，可重试或重新加载扩展。", true);
    } finally {
      running = false;
      fileInput.disabled = submit.disabled = clear.disabled = false;
      refreshUsage();
    }
  });

  refreshUsage();
})();
