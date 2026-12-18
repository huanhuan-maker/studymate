const list = document.querySelector("section");
const settings = globalThis.magpieApiSettings;
async function show() {
  const items = await settings.history();
  list.replaceChildren();
  if (!items.length) list.textContent = "还没有本地记录";
  for (const item of items) {
    const row = document.createElement("details");
    row.style.cssText = "background:var(--bg-surface);border-radius:10px;padding:16px;margin-top:12px;overflow-wrap:anywhere";
    const title = document.createElement("summary");
    title.style.cursor = "pointer";
    title.textContent = new Date(item.time).toLocaleString() + " · " + item.question.slice(0,60);
    const body = document.createElement("p");
    body.className = "magpie-answer-text";
    body.textContent = item.question + "\n\n" + item.answer;
    const remove = document.createElement("button");
    remove.textContent = "删除此条";
    remove.onclick = async () => {
      await settings.updateHistory(all => all.filter(entry => entry.id !== item.id));
      await show();
    };
    row.append(title, body, remove);
    list.append(row);
  }
}
document.querySelector("#clear").onclick = async () => {
  if (!confirm("确定清空此浏览器的本地问答记录？")) return;
  await settings.updateHistory(() => []);
  await show();
};
show();
