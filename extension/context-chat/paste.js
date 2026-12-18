(() => {
  "use strict";

  const context = globalThis.magpieQuestionContext;
  if (!context.isSupported()) return;
  const mounted = new Map();
  let scheduled = false;

  function addControl(question) {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { display:block; margin:8px 0; font:14px/1.5 system-ui,sans-serif; color:#203451; }
      button { padding:5px 10px; border:1px solid #cfc5b5; border-radius:6px; background:#fffdf9; color:#914623; cursor:pointer; font:inherit; }
      textarea { resize:none;display:block; box-sizing:border-box; width:100%; min-height:100px; margin:8px 0; border:1px solid #cfc5b5; border-radius:6px; padding:8px; font:inherit; }
      [hidden] { display:none!important; } span { margin-left:8px; } p { margin:6px 0; }
    </style><button id="paste" type="button">粘贴文本</button><span id="status" role="status"></span>
    <section id="manual" hidden><p>在这里粘贴文字，再点击填入。</p><textarea aria-label="待填入文本"></textarea>
    <button id="insert" type="button">填入本题</button> <button id="cancel" type="button">取消</button></section>`;
    const button = root.querySelector("#paste");
    const status = root.querySelector("#status");
    const manual = root.querySelector("#manual");
    const input = root.querySelector("textarea");
    let editor = null;
    let range = null;

    function rememberSelection() {
      editor = context.collect().get(question.number)?.editor;
      range = null;
      const selection = editor?.ownerDocument.getSelection();
      if (selection?.rangeCount && editor.contains(selection.getRangeAt(0).commonAncestorContainer)) range = selection.getRangeAt(0).cloneRange();
    }

    function fill(value) {
      const current = context.collect().get(question.number);
      if (!current || current.row !== question.row || current.stem !== question.stem || current.editor !== editor || !context.insertText(editor, value, false, range)) {
        status.textContent = "答题框已变化，请重新点击粘贴。";
        return;
      }
      input.value = "";
      manual.hidden = true;
      status.textContent = "已填入，请检查内容。";
    }

    button.addEventListener("pointerdown", rememberSelection);
    button.addEventListener("click", async () => {
      if (!editor || !editor.isConnected) rememberSelection();
      status.textContent = "";
      button.disabled = true;
      try {
        const value = await navigator.clipboard.readText();
        if (value) fill(value);
        else status.textContent = "剪贴板中没有文本。";
      } catch {
        manual.hidden = false;
        input.focus();
      } finally {
        button.disabled = false;
      }
    });
    root.querySelector("#insert").addEventListener("click", () => {
      if (input.value) fill(input.value);
    });
    root.querySelector("#cancel").addEventListener("click", () => {
      input.value = "";
      manual.hidden = true;
    });
    const heading = question.row.querySelector("h3, .mark_name");
    if (heading) heading.after(host);
    else question.row.prepend(host);
    mounted.set(question.row, host);
  }

  function refresh() {
    scheduled = false;
    for (const [row, host] of mounted) {
      if (!row.isConnected || !host.isConnected) {
        host.remove();
        mounted.delete(row);
      }
    }
    for (const question of context.collect().values()) {
      if (question.editor && !mounted.has(question.row)) addControl(question);
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(refresh);
  }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("load", schedule, true);
  refresh();
})();
