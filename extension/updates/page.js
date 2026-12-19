(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const update = StudyUpdate, installer = StudyUpdateInstaller;
  let root, state, busy = false, writable = false;
  function notice(message, error = false) {
    get("status").textContent = message;
    get("status").classList.toggle("is-error", error);
  }
  function checkFailed(message) {
    notice(message, true);
    get("check-fallback").hidden = false;
  }
  function controls() {
    get("check").disabled = busy;
    get("choose").disabled = busy || !installer;
    get("auto").disabled = busy;
    get("install").disabled = busy || !writable || !state?.available || !state?.latest?.bundle;
  }
  async function folder() {
    writable = !!root && await root.queryPermission({ mode: "readwrite" }) === "granted";
    get("folder").textContent = writable ? `${root.name} · 已授权` : root ? `${root.name} · 需要重新授权` : "首次更新需选择原安装目录（包含 manifest.json）。";
    get("choose").textContent = writable ? "更换目录" : "选择目录";
    controls();
  }
  function render(result) {
    state = result;
    get("current").textContent = "v" + (result.current || chrome.runtime.getManifest().version);
    const development = !!installer && result.development !== false;
    get("preview-controls").hidden = !development;
    get("managed").hidden = development;
    get("check").hidden = !development;
    get("latest").textContent = result.latest ? "v" + result.latest.version : "—";
    get("auto").setAttribute("aria-checked", result.enabled !== false);
    get("update-actions").hidden = !result.available;
    get("notes-section").hidden = !result.latest;
    if (result.latest) {
      get("notes").textContent = result.latest.notes || "详见发布页。";
      get("release").href = result.latest.url;
      get("download").href = result.latest.zip.url;
      get("install-hint").textContent = result.latest.bundle ? "更新包将通过 GitHub SHA-256 校验，修改过的旧文件会保留备份。" : "此版本没有可校验的一键更新文件，可以手动下载 ZIP。";
    }
    if (!development) notice(result.error || "当前版本由浏览器管理更新。", !!result.error);
    else if (result.error) checkFailed(result.error + "。如需确认版本，可打开发布页。");
    else if (result.available) notice(`发现新版本 v${result.latest.version}`);
    else if (result.latest && update.compare(result.current, result.latest.version) > 0) notice(`当前安装版 v${result.current} 高于公开版 v${result.latest.version}。`);
    else if (result.checkedAt) notice("已是最新版本 · 检查于 " + new Date(result.checkedAt).toLocaleString());
    else notice("等待首次版本检查。");
    controls();
  }
  async function check(force = false) {
    busy = true; controls(); notice("正在检查更新…"); get("check-fallback").hidden = true;
    try { render(await chrome.runtime.sendMessage({ study: "update-status", force })); }
    catch { checkFailed("检查失败，请确认浏览器可连接 GitHub。"); }
    finally { busy = false; controls(); }
  }
  get("check").onclick = () => check(true);
  get("auto").onclick = async () => {
    await chrome.storage.local.set({ [update.enabledKey]: get("auto").getAttribute("aria-checked") !== "true" });
    await check();
  };
  get("choose").onclick = async () => {
    busy = true; controls();
    try { root = await installer.chooseRoot(); await folder(); notice("安装目录已验证并授权。"); }
    catch (error) { notice(error.name === "AbortError" ? "已取消选择目录。" : error.message, true); }
    finally { busy = false; controls(); }
  };
  get("install").onclick = async () => {
    busy = true; controls();
    try {
      const origins = ["https://github.com/*", "https://release-assets.githubusercontent.com/*", "https://objects.githubusercontent.com/*"];
      if (!await chrome.permissions.request({ origins })) throw Error("请授权 GitHub 更新包下载权限");
      window.onbeforeunload = () => true;
      notice("正在下载、校验更新包并备份旧文件…");
      const backup = await installer.install(root, state.latest, (done, total) => notice(`正在更新文件 ${done} / ${total}`));
      notice("更新成功，即将重新加载知伴。备份：" + backup);
      window.onbeforeunload = null;
      chrome.runtime.reload();
    } catch (error) { notice(error.message || "更新失败，请重试。", true); }
    finally { window.onbeforeunload = null; busy = false; controls(); }
  };
  (async () => {
    if (installer) {
      try { root = await installer.getRoot(); await folder(); } catch { /* Directory authorization can be restored on demand. */ }
      const { "study-update-last-install": last } = await chrome.storage.local.get("study-update-last-install");
      if (last) { get("backup").hidden = false; get("backup").textContent = `上次安装 v${last.version} · 旧文件备份位于原安装目录下的 ${last.backup}`; }
    }
    await check();
  })();
})();
