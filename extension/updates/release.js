/* Only version metadata from the project's public GitHub repository. */
(() => {
  "use strict";
  const repository = "huanhuan-maker/studymate";
  const website = "https://github.com/" + repository;
  const releases = "https://api.github.com/repos/" + repository + "/releases?per_page=30";
  const channel = "https://raw.githubusercontent.com/" + repository + "/release-channel/channel.json";
  const stateKey = "study-update-state";
  const enabledKey = "study-update-enabled";
  const period = 12 * 60 * 60 * 1000;
  const validVersion = value => typeof value === "string" && /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(value) && value.split(".").every(n => +n <= 65535);
  function compare(a, b) {
    if (!validVersion(a) || !validVersion(b)) throw Error("版本号格式无效");
    const left = a.split(".").map(Number), right = b.split(".").map(Number);
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] - right[i];
    return 0;
  }
  function asset(release, version, suffix) {
    const name = `studymate-${version}${suffix}`;
    const url = `${website}/releases/download/v${version}/${name}`;
    const found = release.assets?.find(item => item.name === name && item.state === "uploaded" && item.browser_download_url === url);
    if (!found || !Number.isSafeInteger(found.size) || found.size <= 0 || found.size > 16 * 1024 * 1024) return null;
    return { url, size: found.size, digest: /^sha256:[a-f0-9]{64}$/i.test(found.digest || "") ? found.digest.toLowerCase() : "" };
  }
  function selectRelease(items) {
    if (!Array.isArray(items)) throw Error("GitHub 返回了无效的版本列表");
    const candidates = [];
    for (const release of items) {
      const version = release?.tag_name?.startsWith("v") ? release.tag_name.slice(1) : "";
      if (release?.draft !== false || !validVersion(version) || !Array.isArray(release.assets)) continue;
      const zip = asset(release, version, ".zip");
      if (!zip) continue;
      const bundle = asset(release, version, "-update.json.gz");
      candidates.push({ version, zip, bundle: bundle?.digest ? bundle : null,
        url: `${website}/releases/tag/v${version}`, notes: String(release.body || "").slice(0, 8000) });
    }
    return candidates.sort((a, b) => compare(b.version, a.version))[0] || null;
  }
  async function latest() {
    // The release pipeline publishes this small static index only after the
    // corresponding assets exist. It avoids anonymous REST API rate limits.
    try {
      const response = await fetch(channel, { credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000) });
      if (response.ok) {
        const index = await response.json();
        const release = index.schema === 1 && selectRelease([index.release]);
        if (release) return release;
      }
    } catch { /* Releases API remains available as a fallback. */ }
    const response = await fetch(releases, {
      headers: { Accept: "application/vnd.github+json" }, credentials: "omit", redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error(`GitHub 检查失败（HTTP ${response.status}）`);
    const release = selectRelease(await response.json());
    if (!release) throw Error("暂未找到已发布的安装包");
    return release;
  }
  globalThis.StudyUpdate = { repository, website, stateKey, enabledKey, period, validVersion, compare, selectRelease, latest };
})();
