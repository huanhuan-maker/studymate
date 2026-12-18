(() => {
  "use strict";

  function isAssignmentContext() {
    let current = window;
    for (let depth = 0; depth < 8; depth += 1) {
      try {
        if (/(^|\.)(chaoxing\.com|xuexitong\.com)$/i.test(current.location.hostname) &&
            /\/(?:work|exam)\//i.test(current.location.pathname)) return true;
        if (current === current.parent) return false;
        current = current.parent;
      } catch {
        return false;
      }
    }
    return false;
  }
  if (!isAssignmentContext()) return;

  const attached = new WeakSet();
  const editors = new WeakMap();

  function editorFor(doc) {
    const cached = editors.get(doc);
    if (cached?.body?.ownerDocument === doc && cached.body.isConnected) return cached;
    let owner = doc.defaultView;
    for (let depth = 0; depth < 8; depth += 1) {
      try {
        const editor = Object.values(owner.UE?.instants ?? {}).find((item) => item?.body?.ownerDocument === doc);
        if (editor) return editor;
        if (owner === owner.parent) break;
        owner = owner.parent;
      } catch {
        break;
      }
    }
    return null;
  }

  function answerField(target) {
    if (!target || target.nodeType !== 1) return null;
    const field = target.closest('textarea, [contenteditable="true"], body[contenteditable]');
    if (!field) return null;
    if (field.tagName === "TEXTAREA" && (field.disabled || field.readOnly)) return null;
    if (field.tagName !== "TEXTAREA" && !field.isContentEditable) return null;
    if (editors.has(field.ownerDocument) || field.closest(".questionLi, .stem_answer, .Zy_ulTk, .Answer")) return field;
    try {
      const frame = field.ownerDocument.defaultView.frameElement;
      if (frame?.closest(".questionLi, .edui-editor-iframeholder, .stem_answer")) return field;
    } catch { /* Each accessible editor frame is handled in its own document. */ }
    return null;
  }

  function insertText(field, value) {
    const doc = field.ownerDocument;
    if (field.tagName === "TEXTAREA") {
      field.setRangeText(value, field.selectionStart, field.selectionEnd, "end");
    } else if (!doc.execCommand("insertText", false, value)) {
      const selection = doc.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : doc.createRange();
      if (!field.contains(range.commonAncestorContainer)) {
        range.selectNodeContents(field);
        range.collapse(false);
      }
      range.deleteContents();
      const fragment = doc.createDocumentFragment();
      for (const [index, line] of value.replace(/\r\n?/g, "\n").split("\n").entries()) {
        if (index) fragment.append(doc.createElement("br"));
        fragment.append(doc.createTextNode(line));
      }
      const tail = fragment.lastChild;
      range.insertNode(fragment);
      range.setStartAfter(tail);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    const Event = doc.defaultView.Event;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    editorFor(doc)?.fireEvent?.("contentchange");
  }

  window.addEventListener("message", event => {
    const data=event.data;
    if(event.source!==window||event.origin!==location.origin||data?.channel!=="studymate-editor-write"||
       !/^[a-f0-9-]{36}$/.test(data.token)||typeof data.text!=="string"||data.text.length>50000)return;
    const target=document.querySelector('[data-study-editor="'+data.token+'"]');
    let field=target;
    try{if(target?.tagName==="IFRAME")field=target.contentDocument?.body}catch{}
    const editor=field&&editorFor(field.ownerDocument);
    const reply=(handled,ok)=>window.postMessage({channel:"studymate-editor-result",token:data.token,handled,ok},location.origin);
    if(!editor||!field?.isContentEditable){reply(false,false);return}
    try{
      const escaped=data.text.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])).replace(/\r?\n/g,"<br>");
      if(typeof editor.setContent!=="function"){reply(false,false);return}
      editor.setContent(escaped,false);
      editor.sync?.();
      editor.fireEvent?.("contentchange");
      field.dispatchEvent(new field.ownerDocument.defaultView.Event("input",{bubbles:true}));
      const norm=s=>s.replace(/\r\n/g,"\n").replace(/[ \t]+/g," ").trim();
      reply(true,norm(field.innerText??field.textContent)===norm(data.text));
    }catch{reply(true,false)}
  });

  function attach(doc) {
    if (attached.has(doc)) return;
    attached.add(doc);
    const view = doc.defaultView;
    view.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "v" && answerField(event.target)) {
        event.stopImmediatePropagation();
      }
    }, true);
    view.addEventListener("paste", (event) => {
      const field = answerField(event.target);
      const value = event.clipboardData?.getData("text/plain");
      if (!field || !value || event.clipboardData.files.length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      insertText(field, value);
    }, true);
  }

  function refreshEditors() {
    for (const editor of Object.values(window.UE?.instants ?? {})) {
      try {
        const body = editor?.body;
        if (!body?.isConnected) continue;
        editors.set(body.ownerDocument, editor);
        attach(body.ownerDocument);
        for (const name of ["editorPaste", "myEditor_paste"]) {
          const handler = window[name];
          if (typeof handler === "function") editor.removeListener?.("beforepaste", handler);
        }
      } catch { /* An editor may be replaced while its document is loading. */ }
    }
  }

  attach(document);
  refreshEditors();
  const timer = setInterval(refreshEditors, 700);
  window.addEventListener("pagehide", () => clearInterval(timer), { once: true });
})();
