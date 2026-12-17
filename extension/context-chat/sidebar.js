(() => {
  "use strict";

  const page = globalThis.magpieQuestionContext;
  const maximumImages = 4;
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);

  async function encodeImage(file) {
    if (file.size > 16 * 1024 * 1024) throw new Error("每张图片需在 16 MB 以内。");
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { alpha: false });
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.88);
    } finally {
      bitmap.close();
    }
  }

  function create({ ask, reply, html, notice, sync, editor }) {
    let images = [];
    let busy = false;
    let reading = false;
    let disposed = false;
    const history = [];
    const drafts = new Map();
    let lastNumbers = [];
    let lastRow = null;
    let nextDraft = 0;
    let root = null;
    let currentPage = location.href;

    function resetOnNavigation() {
      if (currentPage === location.href) return;
      currentPage = location.href;
      history.length = 0;
      drafts.clear();
      lastNumbers = [];
      lastRow = null;
    }

    function rememberQuestion(event) {
      resetOnNavigation();
      const row = event.target?.closest?.(page.questionSelector);
      if (row && page.isSupported()) lastRow = row;
    }

    async function copyDraft(event) {
      const button = event.target?.closest?.("button[data-magpie-draft], button[data-magpie-fill]");
      if (button?.dataset.magpieFill) {
        const item = drafts.get(button.dataset.magpieFill);
        resetOnNavigation();
        if (!item || !drafts.has(button.dataset.magpieFill)) return;
        if (await page.applyDraft(item.question, item.answer)) {
          button.disabled = true;
          button.textContent = `已填入第 ${item.number} 题`;
        } else notice("题目或已有答案发生变化，请重新生成草稿后填入。");
        return;
      }
      const draft = button && drafts.get(button.dataset.magpieDraft);
      if (!draft) return;
      event.preventDefault();
      resetOnNavigation();
      if (!drafts.has(button.dataset.magpieDraft)) return;
      try {
        await navigator.clipboard.writeText(draft.answer);
        notice(`已复制第 ${draft.number} 题草稿。`);
      } catch {
        notice("浏览器未能写入剪贴板，可选中草稿手动复制。");
      }
    }

    function connectButtons() {
      const nextRoot = editor()?.getRootNode() ?? document.querySelector("#dx-sibebar-container")?.shadowRoot;
      if (!nextRoot || nextRoot === root) return;
      root?.removeEventListener("click", copyDraft);
      root = nextRoot;
      root.addEventListener("click", copyDraft);
    }

    function state() {
      if (!disposed) sync([...images], busy, reading);
    }

    async function addImages(files) {
      if (busy || reading || disposed) return;
      const candidates = Array.from(files).filter((file) => /^(image\/(?:png|jpe?g|gif|webp)|)$/i.test(file.type));
      const available = maximumImages - images.length;
      if (!candidates.length) return notice("请选择 PNG、JPEG、WebP 或 GIF 图片。");
      if (candidates.length > available) notice(`每条消息最多附 ${maximumImages} 张图片。`);
      if (!available) return;
      reading = true;
      state();
      for (const candidate of candidates.slice(0, available)) {
        try {
          const image = await encodeImage(candidate);
          if (disposed) return;
          images.push(image);
        } catch (error) {
          notice(candidate.size > 16 * 1024 * 1024 ? error.message : "无法读取这张图片。");
        }
      }
      reading = false;
      state();
    }

    function paste(event) {
      const clipboard = event.clipboardData;
      const files = Array.from(clipboard?.files ?? []).filter((item) => item.type.startsWith("image/"));
      if (!files.length) {
        for (const item of Array.from(clipboard?.items ?? [])) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) files.push(file);
          }
        }
      }
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      if (busy || reading) return notice("请稍等当前操作完成，再粘贴图片。");
      addImages(files);
    }

    async function capture(source, request = "") {
      if (busy || reading || disposed) return notice("请稍等当前操作完成，再发送截图。");
      if (typeof source !== "string" || !/^(data:image\/|blob:)/i.test(source)) {
        return notice("截图数据无法读取，请重新截图或直接粘贴图片。");
      }
      try {
        const blob = await (await fetch(source)).blob();
        const previousCount = images.length;
        await addImages([blob]);
        if (images.length > previousCount) await send(request);
      } catch {
        notice("截图数据无法读取，请重新截图或直接粘贴图片。");
      }
    }

    function rememberTurn(request, response) {
      history.push({ role: "user", content: request || "请解读刚才的附图" }, { role: "assistant", content: response });
      if (history.length > 8) history.splice(0, history.length - 8);
    }

    function renderDrafts(response, questions) {
      const blocks = [];
      const summary = [];
      if (response.text) {
        blocks.push(`<div style="white-space:pre-wrap;overflow-wrap:anywhere">${escape(response.text)}</div>`);
        summary.push(response.text);
      }
      for (const { number, answer } of response.drafts ?? []) {
        const question = questions.get(number);
        if (!question) continue;
        const id = `draft-${++nextDraft}`;
        const title = `第 ${number} 题`;
        drafts.set(id, { number, answer, question });
        blocks.push(`<section style="margin-top:10px;padding:9px 10px;border:1px solid #dce4f1;border-radius:8px"><strong>${title}</strong><div style="white-space:pre-wrap;overflow-wrap:anywhere">${escape(answer)}</div><button type="button" data-magpie-draft="${id}" style="margin-top:7px;padding:3px 8px;border:1px solid #bccae6;border-radius:5px;color:#1d45a8;background:#fff;cursor:pointer">复制${title}</button></section>`);
        if (question.editor || question.options?.length) blocks.push(`<button type="button" data-magpie-fill="${id}" style="padding:4px 8px;margin:4px 0 8px">填入${title}</button>`);
        summary.push(`${title}：${answer}`);
      }
      if (!blocks.length) return reply("模型没有返回可用的答案草稿。"), "";
      connectButtons();
      html(blocks.join(""));
      return summary.join("\n\n");
    }

    async function send(value, tool = null) {
      resetOnNavigation();
      const request = value?.trim() ?? "";
      if (busy || reading || (!request && !images.length && !tool?.material) || disposed) return;
      const attachments = tool ? [] : [...images];
      const label = [tool?.task, request, attachments.length ? `[附图 ${attachments.length} 张]` : ""].filter(Boolean).join("\n");
      const parsed = tool ? {} : page.parseReference(request);
      const available = tool ? new Map() : page.collect();
      let numbers = parsed.numbers ?? [];
      if (!numbers.length && parsed.relative) {
        const focused = Array.from(available.values()).find(({ row }) => row === lastRow)?.number;
        numbers = /这(?:一|道)?题/.test(request) && focused ? [focused] : lastNumbers;
      }
      ask(label);
      if (parsed.error) return reply(parsed.error);
      if (!numbers.length && parsed.relative && !attachments.length && available.size && parsed.rewrite) {
        return reply("请说一下题号，或先点一下你要改的题目，再对我说「改这题」。");
      }
      const missing = numbers.filter((number) => !available.has(number));
      if (missing.length && !attachments.length) {
        const guesses = missing.map((number) => {
          const guess = page.suggestNumber(number, available);
          return guess === null ? `第 ${number} 题` : `第 ${number} 题（你是否指第 ${guess} 题）`;
        });
        return reply(`当前页面没找到${guesses.join("、")}。请核对题号，或粘贴题目的截图再发。`);
      }

      numbers = numbers.filter((number) => available.has(number));

      const picked = new Map(numbers.map((number) => [number, available.get(number)]));
      const questions = Array.from(picked.values(), ({ number, stem, options, answer, hasImages }) => ({ number, stem, options, answer, hasImages }));
      const startedPage = currentPage;
      if (!tool) images = [];
      busy = true;
      state();
      try {
        const text = tool?.material ? label + "\n以下为待分析材料：\n" + String(tool.material).slice(0, 15000) : tool ? label : request;
        const response = await chrome.runtime.sendMessage({ magpieAction: "context-chat", text, label, images: attachments, questions, history: tool ? [] : history.slice(-8) });
        if (disposed || startedPage !== location.href) return;
        if (response?.error || !response) {
          if (!tool) images = attachments;
          reply(response?.error || "没收到助手回复，请重试。");
          return;
        }
        if (numbers.length) lastNumbers = numbers;
        let summary = response.text || "";
        if (response.drafts?.length) summary = renderDrafts(response, picked);
        else reply(summary || "模型没有返回可用的回复。");
        if (summary) rememberTurn(request, summary);
      } catch {
        if (!disposed && startedPage === location.href) {
          if (!tool) images = attachments;
          reply("侧栏助手暂时不可用，请重试或重新加载扩展。");
        }
      } finally {
        busy = false;
        state();
      }
    }

    function render(h, previews, running, loading) {
      if (!previews.length && !running && !loading) return null;
      return h("div", { style: { display: "flex", flexWrap: "wrap", flexBasis: "100%", gap: "6px", alignItems: "center", padding: "2px 8px 6px" } }, [
        ...previews.map((source, index) => h("span", { style: { display: "inline-flex", alignItems: "center", gap: "2px" } }, [
          h("img", { src: source, alt: `待发送图片 ${index + 1}`, style: { width: "35px", height: "35px", objectFit: "contain", border: "1px solid #d9e1ef", borderRadius: "4px" } }),
          h("button", { type: "button", title: `移除图片 ${index + 1}`, "aria-label": `移除图片 ${index + 1}`, disabled: loading, onClick: () => { images.splice(index, 1); state(); } }, "×"),
        ])),
        running || loading ? h("span", { role: "status", style: { color: "#536382", fontSize: "12px" } }, loading ? "正在读取图片…" : "正在等待回复…") : null,
      ]);
    }

    document.addEventListener("focusin", rememberQuestion, true);
    document.addEventListener("click", rememberQuestion, true);
    return {
      send, paste, capture, render,
      dispose() {
        disposed = true;
        document.removeEventListener("focusin", rememberQuestion, true);
        document.removeEventListener("click", rememberQuestion, true);
        root?.removeEventListener("click", copyDraft);
        images = [];
        drafts.clear();
        history.length = 0;
      },
    };
  }

  globalThis.magpieContextChat = { create };
})();
