/* Preview builds only. Write a verified release to the folder selected by the user. */
(() => {
  "use strict";
  const limit = 24 * 1024 * 1024;
  const backupPrefix = "studymate-update-backup-";
  const checkPrefix = "studymate-update-check-";
  const mode = { mode: "readwrite" };
  const installKey = "study-update-installing";

  function storage(write, value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("studymate-update", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("folders");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("folders", write ? "readwrite" : "readonly");
        const store = tx.objectStore("folders"), op = write ? store.put(value, "install") : store.get("install");
        tx.oncomplete = () => { db.close(); resolve(op.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }
  const getRoot = () => storage(false);

  function parts(path) {
    if (typeof path !== "string" || path.length > 240 || path.toLowerCase() === "restore.json") throw Error("更新包含无效路径");
    const names = path.split("/");
    if (names.some(name => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.endsWith(".") || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) || name.startsWith(backupPrefix) || name.startsWith(checkPrefix))) {
      throw Error("更新包含不允许的文件路径");
    }
    return names;
  }
  async function fileAt(root, path, create = false) {
    const names = parts(path), filename = names.pop();
    let directory = root;
    for (const name of names) directory = await directory.getDirectoryHandle(name, { create });
    return { directory, filename, handle: await directory.getFileHandle(filename, { create }) };
  }
  async function read(root, path) {
    try { return await (await fileAt(root, path)).handle.getFile(); }
    catch (error) { if (error.name === "NotFoundError") return null; throw error; }
  }
  async function writeHandle(handle, content) {
    const stream = await handle.createWritable();
    try { await stream.write(content); await stream.close(); }
    catch (error) { await stream.abort().catch(() => {}); throw error; }
  }
  async function write(root, path, content) {
    await writeHandle((await fileAt(root, path, true)).handle, content);
  }
  async function remove(root, path) {
    const { directory, filename } = await fileAt(root, path);
    await directory.removeEntry(filename);
  }
  const same = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);

  async function verifyRoot(root) {
    const current = chrome.runtime.getManifest();
    const file = await read(root, "manifest.json");
    if (!file) throw Error("请选择包含 manifest.json 的知伴安装目录");
    const manifest = JSON.parse(await file.text());
    if (manifest.name !== current.name || manifest.version !== current.version) throw Error("所选目录与当前安装的知伴版本不一致");
    // Verify the selected folder is the actual running unpacked extension,
    // not a similarly named copy or a parent directory.
    const token = crypto.randomUUID(), name = checkPrefix + token + ".txt";
    const marker = await root.getFileHandle(name, { create: true });
    try {
      await writeHandle(marker, token);
      const response = await fetch(chrome.runtime.getURL(name), { cache: "no-store" });
      if (!response.ok || await response.text() !== token) throw Error("所选目录不是当前运行的扩展目录");
    } finally { await root.removeEntry(name).catch(() => {}); }
  }
  async function chooseRoot() {
    if (typeof showDirectoryPicker !== "function") throw Error("此浏览器不支持目录授权，请使用安装包更新");
    const root = await showDirectoryPicker({ id: "studymate-install", ...mode });
    await verifyRoot(root);
    await storage(true, root);
    return root;
  }

  async function bounded(stream, max) {
    let size = 0;
    const chunks = [], reader = stream.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if ((size += value.byteLength) > max) throw Error("更新包超过允许的大小");
        chunks.push(value);
      }
      return await new Blob(chunks).arrayBuffer();
    } finally { await reader.cancel().catch(() => {}); }
  }
  async function decodeBundle(bytes, release) {
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), n => n.toString(16).padStart(2, "0")).join("");
    if (bytes.byteLength !== release.bundle.size || "sha256:" + digest !== release.bundle.digest) throw Error("更新包 SHA-256 校验失败");
    const raw = await bounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")), limit);
    const bundle = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    const current = chrome.runtime.getManifest();
    if (bundle.schema !== 1 || bundle.version !== release.version || bundle.name !== current.name || StudyUpdate.compare(bundle.version, current.version) <= 0 || !Array.isArray(bundle.files) || bundle.files.length > 2000) throw Error("更新包版本或格式无效");
    const files = new Map(), folded = new Set();
    let total = 0;
    for (const entry of bundle.files) {
      parts(entry.path);
      const key = entry.path.toLowerCase();
      if (folded.has(key) || typeof entry.data !== "string") throw Error("更新包包含重复或无效文件");
      const data = Uint8Array.from(atob(entry.data), char => char.charCodeAt(0));
      if ((total += data.byteLength) > limit) throw Error("更新内容过大");
      files.set(entry.path, data); folded.add(key);
    }
    for (const path of files.keys()) {
      const names = parts(path);
      for (let i = 1; i < names.length; i++) if (folded.has(names.slice(0, i).join("/").toLowerCase())) throw Error("更新包文件与目录冲突");
    }
    const manifest = JSON.parse(new TextDecoder().decode(files.get("manifest.json")));
    if (manifest.name !== current.name || manifest.version !== release.version || manifest.manifest_version !== 3 || manifest.key !== current.key || !files.has(manifest.background?.service_worker)) throw Error("更新包 manifest.json 无效");
    const required = [manifest.options_ui?.page, ...Object.values(manifest.icons || {}), ...Object.values(manifest.action?.default_icon || {}), ...(manifest.content_scripts || []).flatMap(entry => [...(entry.js || []), ...(entry.css || [])])].filter(Boolean);
    if (required.some(path => !files.has(path))) throw Error("更新包缺少扩展所需的文件");
    return files;
  }

  async function download(release) {
    if (!StudyUpdate.validVersion(release.version)) throw Error("更新版本号格式无效");
    const url = `${StudyUpdate.website}/releases/download/v${release.version}/studymate-${release.version}-update.json.gz`;
    if (release.bundle?.url !== url || !/^sha256:[a-f0-9]{64}$/.test(release.bundle.digest) || !Number.isSafeInteger(release.bundle.size) || release.bundle.size<=0 || release.bundle.size>16*1024*1024) throw Error("此版本没有可校验的一键更新包");
    const response = await fetch(url, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(60000) });
    const final = new URL(response.url || url);
    if (!response.ok || final.protocol !== "https:" || !["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(final.hostname)) throw Error("无法从 GitHub 下载更新包");
    if (!response.body) throw Error("更新包下载中断");
    return decodeBundle(await bounded(response.body, release.bundle.size), release);
  }

  async function ensureIdle() {
    const stored = await chrome.storage.session.get(null);
    if (Object.entries(stored).some(([key, value]) => key.startsWith("course:") && value?.running)) throw Error("请先停止正在运行的课程或解题助手，保存作业后再更新");
  }
  async function applyFiles(root, files, version, progress) {
    const paths = [...files.keys()].filter(path => path !== "manifest.json");
    paths.push("manifest.json"); // Commit the installed version last.
    const changes = [];
    let backupSize = 0;
    for (const path of paths) {
      const original = await read(root, path), data = files.get(path);
      if (original && original.size > limit) throw Error("原安装目录存在异常大的文件，请使用手动更新");
      // File objects may become unreadable after the original file is overwritten.
      // Keep independent bytes for rollback as well as the disk backup.
      const previous = original ? new Uint8Array(await original.arrayBuffer()) : null;
      if (previous && same(previous, data)) continue;
      if ((backupSize += previous?.byteLength || 0) > limit) throw Error("待备份文件过大");
      changes.push({ path, previous, data });
    }
    const backupName = backupPrefix + version + "-" + crypto.randomUUID();
    const backup = await root.getDirectoryHandle(backupName, { create: true });
    for (const change of changes) if (change.previous) await write(backup, change.path, change.previous);
    await writeHandle(await backup.getFileHandle("restore.json", { create: true }), JSON.stringify({ version, files: changes.map(({path, previous}) => ({ path, existed: !!previous })) }, null, 2));
    const written = [];
    try {
      for (const change of changes) {
        written.push(change);
        await write(root, change.path, change.data);
        const check = await read(root, change.path);
        if (!check || !same(new Uint8Array(await check.arrayBuffer()), change.data)) throw Error("文件写入校验失败");
        progress?.(written.length, changes.length);
      }
    } catch (error) {
      let rollbackFailed = false;
      for (const change of written.reverse()) {
        try {
          if (change.previous) await write(root, change.path, change.previous);
          else await remove(root, change.path).catch(e => { if (e.name !== "NotFoundError") throw e; });
        } catch { rollbackFailed = true; }
      }
      throw Error((rollbackFailed ? "更新中断，请从备份目录恢复：" : "更新失败，已恢复之前的文件。备份：") + backupName);
    }
    return backupName;
  }
  async function install(root, release, progress) {
    if ((await chrome.management.getSelf()).installType !== "development") throw Error("商店安装版由浏览器更新");
    return navigator.locks.request("studymate-install", { ifAvailable: true }, async lock => {
      if (!lock) throw Error("另一窗口正在更新知伴");
      if (await root.queryPermission(mode) !== "granted") throw Error("请重新授权原安装目录");
      await ensureIdle();
      await verifyRoot(root);
      const files = await download(release);
      await chrome.storage.session.set({ [installKey]: Date.now() });
      try {
        await ensureIdle();
        const backup = await applyFiles(root, files, release.version, progress);
        await chrome.storage.local.set({ "study-update-last-install": { version: release.version, backup } });
        return backup;
      } finally { await chrome.storage.session.remove(installKey); }
    });
  }
  globalThis.StudyUpdateInstaller = { getRoot, chooseRoot, verifyRoot, decodeBundle, applyFiles, install };
})();
