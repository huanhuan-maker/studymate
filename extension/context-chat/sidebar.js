(() => {
  "use strict";

  const page = globalThis.magpieQuestionContext;
  const maximumImages = 4;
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

  function create({ ask, reply, html, notice, sync, editor, stream }) {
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
    let currentPage = location.href,requestId;
    chrome.runtime.onMessage.addListener(m=>{
      if(busy&&m.study==="delta"&&m.requestId===requestId&&currentPage===location.href)stream(m.value);
    });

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
        if (item.question.token?await chrome.runtime.sendMessage({study:"apply-local",documentId:item.question.documentId,token:item.question.token,answer:item.answer}):await page.applyDraft(item.question, item.answer)) {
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
      const nextRoot = editor()?.getRootNode();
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
        if (images.length > previousCount) return await send(request);
      } catch {
        notice("截图数据无法读取，请重新截图或直接粘贴图片。");
      }
    }

    function rememberTurn(request, response) {
      history.push({ role: "user", content: request || "请解读刚才的附图" }, { role: "assistant", content: response });
      if (history.length > 8) history.splice(0, history.length - 8);
    }

    function renderDrafts(response, questions) {
      const blocks=document.createDocumentFragment(),summary=[];
      if(response.text){blocks.append(studyMarkdown(response.text));summary.push(response.text)}
      for(const {number,answer} of response.drafts||[]){
       const question=questions.get(number);if(!question)continue;
       const id="draft-"+(++nextDraft);drafts.set(id,{number,answer,question});
       const card=document.createElement("section");card.className="card";
       for(const [tag,label,attr] of [["strong","第 "+number+" 题"],["div",answer],["button","复制","magpieDraft"],["button","填入此题","magpieFill"]]){
        if(attr==="magpieFill"&&!(question.canFill||question.fields?.length||question.editor||question.options?.length))continue;
        const n=document.createElement(tag);n.textContent=label;if(attr)n.dataset[attr]=id;card.append(n);
       }
       blocks.append(card);summary.push("第"+number+"题 "+answer)
      }
      connectButtons();html(blocks);return summary.join("\n");
    }

    async function send(value, tool = null) {
      resetOnNavigation();
      const request = value?.trim() ?? "";
      if (busy || reading || (!request && !images.length && !tool?.material) || disposed) return;
      const attachments = tool ? [] : [...images];
      const label = [tool?.task, request, attachments.length ? `[附图 ${attachments.length} 张]` : ""].filter(Boolean).join("\n");
      const parsed = tool ? {} : page.parseReference(request);
      const available = tool ? new Map() : page.collect();
      if(parsed.numbers?.length||parsed.relative){
        reading=true;state();
        const duplicates=new Set();
        for(const q of await chrome.runtime.sendMessage({study:"collect"}).catch(()=>[])||[]){
          if(available.has(q.number))duplicates.add(q.number);
          available.set(q.number,q);
        }
        for(const n of duplicates)available.delete(n);
        reading=false;state();
      }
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
      const questions = Array.from(picked.values(), ({ number, stem, options, answer, values,hasImages }) => ({ number, stem, options, answer:values?.length?values.join("\n"):answer, hasImages }));
      const startedPage = currentPage;
      if (!tool) images = [];
      busy = true;
      state();
      try {
        const text = tool?.material ? label + "\n以下为待分析材料：\n" + String(tool.material).slice(0, 15000) : tool ? label : request;
        requestId=crypto.randomUUID();
        const response = await chrome.runtime.sendMessage({ magpieAction: "context-chat",requestId, text, label, images: attachments, questions, history: tool ? [] : history.slice(-8) });
        stream("");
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
        if (summary){rememberTurn(request, summary);return true}
      } catch {
        if (!disposed && startedPage === location.href) {
          if (!tool) images = attachments;
          reply("侧栏助手暂时不可用，请重试或重新加载扩展。");
        }
      } finally {
        stream("");busy = false;
        state();
      }
    }

    document.addEventListener("focusin", rememberQuestion, true);
    document.addEventListener("click", rememberQuestion, true);
    return {
      send, paste, capture, remove(i){if(!busy&&!reading){images.splice(i,1);state()}},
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
