const file = document.querySelector('[type="file"]');
const preview = document.querySelector("#preview");
const status = document.querySelector("#status");
const answer = document.querySelector(".magpie-answer-text");
const send = document.querySelector("button");

// Read only the XML parts containing text. Bound both advertised and actual
// output, without extracting paths or evaluating embedded objects.
async function office(buffer) {
  const view = new DataView(buffer);
  const u16 = offset => view.getUint16(offset, true);
  const u32 = offset => view.getUint32(offset, true);
  let end = buffer.byteLength - 22;
  while (end >= 0 && u32(end) !== 0x06054b50) end--;
  if (end < 0 || u16(end + 10) > 10000) throw Error();
  let pos = u32(end + 16), budget = 32 * 1024 * 1024;
  const parts = [];
  const decode = data => new TextDecoder().decode(data);
  for (let i = 0; i < u16(end + 10); i++) {
    if (u32(pos) !== 0x02014b50) throw Error();
    const name = decode(buffer.slice(pos + 46, pos + 46 + u16(pos + 28)));
    if (/^(word\/document|ppt\/slides\/slide\d+|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(name)) {
      const offset = u32(pos + 42);
      const start = offset + 30 + u16(offset + 26) + u16(offset + 28);
      const method = u16(pos + 10);
      if (u32(pos + 24) > budget || ![0,8].includes(method) || u16(pos + 8) & 1) throw Error();
      let stream = new Blob([buffer.slice(start, start + u32(pos + 20))]).stream();
      if (method === 8) stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const chunks = [];
      for await (const chunk of stream) {
        if ((budget -= chunk.length) < 0) throw Error();
        chunks.push(chunk);
      }
      const xml = await new Blob(chunks).text();
      if (/<!DOCTYPE/i.test(xml)) throw Error();
      parts.push({ name, xml });
    }
    pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
  }
  let strings = [], output = "";
  for (const {name, xml} of parts.sort((a,b) => a.name.localeCompare(b.name,"en",{numeric:true}))) {
    const doc = new DOMParser().parseFromString(xml,"application/xml");
    const nodes = (n, tag) => Array.from(n.getElementsByTagNameNS("*",tag));
    const text = n => nodes(n,"t").map(t => t.textContent).join("");
    if (name === "xl/sharedStrings.xml") strings = nodes(doc,"si").map(text);
    else if (name.startsWith("xl/")) {
      for (const row of nodes(doc,"row")) {
        output += nodes(row,"c").map(c => {
          const value = nodes(c,"v")[0]?.textContent ?? text(c);
          return c.getAttribute("t") === "s" ? strings[Number(value)] : value;
        }).join("\t") + "\n";
        if (output.length > 50000) break;
      }
    } else output += nodes(doc,"p").map(text).join("\n") + "\n";
    if (output.length > 50000) break;
  }
  return output;
}

async function extract(input) {
  if (/\.(docx|xlsx|pptx)$/i.test(input.name)) return office(await input.arrayBuffer());
  if (/\.(txt|md|csv)$/i.test(input.name)) return input.text();
  if (!/\.pdf$/i.test(input.name)) throw Error();
  const pdf = await import("./pdf/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("study-tools/pdf/pdf.worker.min.mjs");
  const task = pdf.getDocument({ data:await input.arrayBuffer(), isEvalSupported:false, useWasm:false,
    cMapUrl:chrome.runtime.getURL("study-tools/pdf/cmaps/"), cMapPacked:true });
  try {
    const doc = await task.promise;
    let result = "";
    for (let i=1; i<=doc.numPages && result.length<=50000; i++) {
      const page = await doc.getPage(i);
      result += (await page.getTextContent()).items.map(item => item.str || "").join(" ") + "\n";
      page.cleanup();
    }
    return result;
  } finally { await task.destroy(); }
}
file.onchange = async () => {
  const input = file.files[0];
  if (!input) return;
  answer.textContent = preview.value = "";
  if (input.size > 20971520) { status.textContent = "文件超过 20 MB"; return; }
  file.disabled = send.disabled = true;
  status.textContent = "正在本机提取文字…";
  try {
    const result = (await extract(input)).trim();
    preview.value = result.slice(0,50000);
    status.textContent = !result ? "未提取到文字，扫描件可用截图搜题。" :
      result.length > 50000 ? "仅显示前 50000 字，请核对内容后发送。" : "文字已就绪，请核对后发送。";
  } catch { status.textContent = "无法读取，请检查文件格式、大小或加密状态。"; }
  finally { file.disabled = send.disabled = false; }
};
document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  if (send.disabled || !preview.value.trim()) return;
  file.disabled = send.disabled = true;
  status.textContent = "正在等待回复…";
  answer.textContent = "";
  try {
    const result = await chrome.runtime.sendMessage({ magpieAction:"document-chat",
      task:document.querySelector("#task").value, content:preview.value });
    status.textContent = result.error || "已完成";
    answer.textContent = result.answer || "";
  } catch { status.textContent = "扩展未响应，请重试。"; }
  finally { file.disabled = send.disabled = false; }
};
