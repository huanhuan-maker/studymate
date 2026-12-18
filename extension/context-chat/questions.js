(() => {
  "use strict";

  const questionSelector = ".questionLi";
  const assignmentPath = /^\/(?:work\/doHomeWorkNew|mooc-ans\/mooc2\/work\/(?:dowork|view)|exam-ans\/(?:mooc2\/exam\/preview|exam\/test\/reVersionTestStartNew))(?:\/|$)/;
  const numberPrefix = /^\s*(?:第\s*)?(\d{1,4})\s*(?:题|[.．、:：)）]|(?=[(（]))\s*/;
  const referenceSeparator = /(?:\s*[,，、及和与跟/\-–—~～到至]\s*|\s+)/;
  const rewrite = /重写|重新.{0,4}(?:写|回答|作答|做|答)|改写|改.{0,4}答案|改(?:这|那|第)|重答|重做|润色|修改|替换|写一遍|再答|再写|帮我.{0,4}(?:改|写|答)/;
  const relative = /刚才|上一(?:轮|条)|上次|这(?:一|两|二|几|些)?(?:道)?题|那(?:一|两|二|几|些)?(?:道)?题|再(?:短|简洁|详细|精简|展开)一点/;

  const text = (node) => (node?.innerText ?? node?.textContent ?? "").replace(/\r/g, "").trim();

  function isSupported(url = location) {
    return (/(^|\.)(chaoxing\.com|xuexitong\.com)$/i).test(url.hostname) && assignmentPath.test(url.pathname);
  }

  function findEditor(row) {
    const area = row.querySelector(".stem_answer, .Zy_ulTk, .answer-area") ?? row;
    const editors = [];
    for (const field of area.querySelectorAll('textarea, [contenteditable="true"], iframe')) {
      if (field.tagName === "IFRAME") {
        try {
          const body = field.contentDocument?.body;
          if (body?.isContentEditable) editors.push(body);
        } catch { /* The answer editor must be readable from this page. */ }
      } else if (field.tagName === "TEXTAREA") {
        if (!field.disabled && !field.readOnly && !field.hidden && field.getClientRects().length) editors.push(field);
      } else if (field.isContentEditable && field.getClientRects().length) {
        editors.push(field);
      }
    }
    return editors.length === 1 ? editors[0] : null;
  }

  function answerValue(editor) {
    return editor?.tagName === "TEXTAREA" ? editor.value.trim() : text(editor);
  }

  function collect() {
    if (!isSupported()) return new Map();
    const rows = Array.from(document.querySelectorAll(questionSelector));
    const headings = rows.map((row) => row.querySelector("h3") ?? row.querySelector(".mark_name, .question-stem, .questionStem"));
    const numbers = headings.map((heading) => Number(numberPrefix.exec(text(heading).normalize("NFKC"))?.[1]) || null);
    const sheet = Array.from(document.querySelectorAll('#topicNumberScroll li[id^="answerSheet"]'), (item) => Number(text(item)));
    const verifiedSheet = sheet.length === rows.length && sheet.every((number, index) => Number.isInteger(number) && number > 0 &&
      (numbers[index] === null || numbers[index] === number)) && new Set(sheet).size === sheet.length;
    const questions = new Map();
    const duplicates = new Set();
    for (const [index, row] of rows.entries()) {
      const number = numbers[index] ?? (verifiedSheet ? sheet[index] : null);
      const heading = headings[index];
      const stem = text(heading).replace(numberPrefix, "");
      if (!number || !stem) continue;
      if (questions.has(number)) duplicates.add(number);
      const optionNodes = Array.from(row.querySelectorAll(".answerBg, .mark_letter > li"));
      const options = optionNodes.map(text).filter(Boolean);
      const selection = optionNodes.map(node => globalThis.StudyAdapter?.selected(node) ? "1" : "0").join("");
      const type = text(heading?.querySelector(".colorShallow")) || /^\s*[(（]([^）)]+题)[）)]/.exec(stem)?.[1] || "";
      const editor = options.length ? null : findEditor(row);
      const fields=options.length?[]:globalThis.StudyAdapter?.fieldsOf(row)||[];
      const values=fields.map(n=>n.value??text(n));
      questions.set(number, { number, fields,values,row, stem, options, selection, type, editor, answer: answerValue(editor), hasImages: !!heading?.querySelector("img") });
    }
    for (const number of duplicates) questions.delete(number);
    return questions;
  }

  function parseReference(input) {
    const content = input.normalize("NFKC");
    const numbers = new Set();
    const setNumber = (value) => {
      const number = Number(value);
      if (Number.isInteger(number) && number > 0) numbers.add(number);
    };
    const part = "(?:第\\s*)?(\\d{1,4})(?!\\d)(?:\\s*道?题)?";
    const joined = new RegExp(`${part}(?:(?:${referenceSeparator.source})${part})*`, "g");
    for (const match of content.matchAll(joined)) {
      const fragment = match[0].trim();
      const suffix = content.slice(match.index + match[0].length);
      const hasQuestionWord = /\d\s*(?:道?题)(?!号)/.test(fragment);
      if ((!hasQuestionWord && !(rewrite.test(content) && /^\s*(?:[。.!！?？]+|(?:吧|一下)[。.!！?？]*)?$/.test(suffix))) ||
          /\d$/.test(content.slice(0, match.index))) continue;
      const digitRuns = [...fragment.matchAll(/\d+/g)];
      for (const [index, run] of digitRuns.entries()) {
        setNumber(run[0]);
        const next = digitRuns[index + 1];
        if (!next) continue;
        const between = fragment.slice(run.index + run[0].length, next.index);
        if (!/[-–—~～到至]/.test(between)) continue;
        const first = Number(run[0]);
        const last = Number(next[0]);
        if (last < first || last - first >= 25) return { error: "题号范围太大或顺序有误，请拆成几次发送。" };
        for (let number = first + 1; number < last; number += 1) setNumber(number);
      }
    }
    if (numbers.size > 25) return { error: "一次最多指定 25 道题，请分批发送。" };
    return { numbers: [...numbers], rewrite: rewrite.test(content), relative: relative.test(content) };
  }

  function suggestNumber(number, available) {
    const digits = String(number);
    const guesses = new Set();
    for (let index = 1; index < digits.length; index += 1) {
      if (digits[index] !== digits[index - 1]) continue;
      const guess = Number(digits.slice(0, index) + digits.slice(index + 1));
      if (available.has(guess)) guesses.add(guess);
    }
    return guesses.size === 1 ? [...guesses][0] : null;
  }

  function insertText(editor, value, replace = false, savedRange = null) {
    if (!editor?.isConnected || typeof value !== "string" || !value.length) return false;
    const doc = editor.ownerDocument;
    const view = doc.defaultView;
    editor.focus();
    if (editor.tagName === "TEXTAREA") {
      if (editor.disabled || editor.readOnly) return false;
      const first = replace ? 0 : editor.selectionStart;
      const last = replace ? editor.value.length : editor.selectionEnd;
      const setter = Object.getOwnPropertyDescriptor(view.HTMLTextAreaElement.prototype, "value").set;
      setter.call(editor, editor.value.slice(0, first) + value + editor.value.slice(last));
      editor.setSelectionRange(first + value.length, first + value.length);
    } else {
      if (!editor.isContentEditable) return false;
      const selection = doc.getSelection();
      const range = savedRange?.cloneRange() ?? (selection.rangeCount ? selection.getRangeAt(0).cloneRange() : doc.createRange());
      if (replace || !editor.contains(range.commonAncestorContainer)) {
        range.selectNodeContents(editor);
        if (!replace) range.collapse(false);
      }
      range.deleteContents();
      const fragment = doc.createDocumentFragment();
      value.replace(/\r\n?/g, "\n").split("\n").forEach((line, index) => {
        if (index) fragment.append(doc.createElement("br"));
        fragment.append(doc.createTextNode(line));
      });
      const lastNode = fragment.lastChild;
      range.insertNode(fragment);
      range.setStartAfter(lastNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    editor.dispatchEvent(new view.Event("input", { bubbles: true }));
    editor.dispatchEvent(new view.Event("change", { bubbles: true }));
    editor.dispatchEvent(new view.Event("blur"));
    return true;
  }

  async function applyDraft(original, draft) {
    const current = collect().get(original.number);
    if (!current || current.row !== original.row || current.stem !== original.stem ||
        current.editor !== original.editor || current.answer !== original.answer ||
        current.selection !== original.selection || current.options.join("\n") !== original.options.join("\n")) return false;
    if(current.fields.length){
      if(current.fields.some((f,i)=>f!==original.fields[i])||JSON.stringify(current.values)!==JSON.stringify(original.values))return false;
      const q=StudyAdapter.questions().find(q=>q.row===current.row);
      return !!q&&(await StudyAdapter.fill(q,{answer:q.type==="填空题"?draft.split("\n"):draft})).ok;
    }
    if (current.options.length && globalThis.StudyAdapter) {
      if (!/^(?:[A-Z](?:[\s,，、+]*[A-Z])*|正确|错误|对|错|true|false)$/i.test(draft.trim())) return false;
      const question=StudyAdapter.questions().find(q=>q.row===current.row);
      return !!question && (await StudyAdapter.fill(question,{option:draft.trim().toUpperCase(),answer:draft.trim()})).ok;
    }
    if(globalThis.StudyEditor){const result=await StudyEditor.write(current.editor,draft);if(result.handled)return result.ok}
    return insertText(current.editor, draft, true);
  }

  function showSolveFailure(index, message) {
    const row = document.querySelectorAll(questionSelector)[index];
    if (!row) return;
    let status = row.querySelector('[data-magpie-solve-error]');
    if (!message) {
      status?.remove();
      return;
    }
    if (!status) {
      status = document.createElement("p");
      status.dataset.magpieSolveError = "";
      status.style.cssText = "color:#a62336;font-size:14px;margin:8px 0";
      status.setAttribute("role", "status");
      row.append(status);
    }
    status.textContent = `此题未完成：${message}`;
  }

  const snapshots=new Map();
  globalThis.chrome?.runtime?.onMessage.addListener((m,s,reply)=>{
    if(m.study==="collect-local"){
      const items=[];
      for(const q of collect().values()){
        const token=crypto.randomUUID();snapshots.set(token,q);
        if(snapshots.size>500)snapshots.delete(snapshots.keys().next().value);
        const {row,fields,editor,...data}=q;
        items.push({...data,token,canFill:!!(fields.length||editor||q.options.length)});
      }
      reply(items);
    }
    if(m.study==="apply-local"){
      const q=snapshots.get(m.token);if(!q){reply(false);return}
      applyDraft(q,m.answer).then(reply,()=>reply(false));return true;
    }
  });
  globalThis.magpieQuestionContext = { questionSelector, isSupported, collect, parseReference, suggestNumber, insertText, applyDraft, showSolveFailure };
})();
