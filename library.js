import * as pdfjsLib from "./vendor/pdf.mjs";
import {
  AI_PROVIDERS,
  DEFAULT_DATA,
  clearProviderApiKey,
  deriveDocumentTags,
  getProviderApiKey,
  loadData,
  normalizeProvider,
  normalizeText,
  saveData,
  setProviderApiKey,
  splitTerms
} from "./core.js";
import { generateCandidateProfile, testAiConnection } from "./ai.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdf.worker.mjs");

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value ?? "").replace(/[&<>'"]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[char]);
let data;
let resumeFile = null;
let experienceFile = null;

function toast(message, error = false) {
  const node = $("#toast");
  node.textContent = message;
  node.className = error ? "show error" : "show";
  clearTimeout(node.timer);
  node.timer = setTimeout(() => node.className = "", 2800);
}

function markSaving() {
  $("#saveState").textContent = "保存中…";
}

async function persist(message = "已保存") {
  markSaving();
  data = await saveData(data);
  $("#saveState").textContent = "已保存在本机";
  renderAll();
  if (message) toast(message);
}

function go(view) {
  $$("#nav button").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  $$(".view").forEach(section => section.classList.toggle("active", section.id === `view-${view}`));
  history.replaceState(null, "", `#${view}`);
  scrollTo({ top: 0, behavior: "smooth" });
}

function readableSize(size) {
  if (!size) return "粘贴文字";
  return size > 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
}

async function parsePdf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({
    data: bytes,
    cMapUrl: chrome.runtime.getURL("vendor/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: chrome.runtime.getURL("vendor/standard_fonts/")
  }).promise;
  const pages = [];
  for (let index = 1; index <= Math.min(pdf.numPages, 80); index++) {
    const page = await pdf.getPage(index);
    const content = await page.getTextContent();
    pages.push(content.items.map(item => item.str).join(" "));
  }
  const text = normalizeText(pages.join("\n\n"));
  if (text.length < 30) throw new Error("PDF 中没有可提取文字，可能是扫描件；请粘贴文字版内容");
  return text;
}

async function parseDocx(file) {
  if (!globalThis.mammoth) throw new Error("Word 解析组件未加载，请重新安装扩展后重试");
  const result = await globalThis.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const text = normalizeText(result.value);
  if (text.length < 20) throw new Error("Word 文件中没有提取到足够文字");
  return text;
}

async function parseFile(file) {
  if (!file) return "";
  if (file.size > 15 * 1024 * 1024) throw new Error("文件超过 15MB，请压缩或粘贴文字后重试");
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "pdf") return parsePdf(file);
  if (extension === "docx") return parseDocx(file);
  const text = normalizeText(await file.text());
  if (extension === "json") {
    try {
      return normalizeText(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      throw new Error("JSON 文件格式不正确");
    }
  }
  if (text.length < 20) throw new Error("文件中没有足够的文字内容");
  return text;
}

function guessTitle(text, fallback) {
  const line = normalizeText(text).split("\n").find(x => x.length >= 2 && x.length <= 55);
  return (line || fallback || "未命名资料").replace(/^#{1,6}\s*/, "").slice(0, 55);
}

function splitExperienceText(text, fallbackName) {
  const lines = normalizeText(text).split("\n");
  const chunks = [];
  let current = [];
  const isBoundary = line => {
    const trimmed = line.trim();
    return /^#{1,6}\s+/.test(trimmed)
      || /^(?:20\d{2}|19\d{2})[.\-/年]/.test(trimmed)
      || (trimmed.length <= 32 && /(?:项目|实习|经历|实践|比赛|工作)$/.test(trimmed));
  };
  for (const line of lines) {
    if (isBoundary(line) && current.join("\n").length >= 100) {
      chunks.push(current.join("\n"));
      current = [];
    }
    current.push(line);
  }
  if (current.join("\n").length >= 40) chunks.push(current.join("\n"));
  const useful = chunks.map(normalizeText).filter(x => x.length >= 70);
  if (useful.length < 2 || useful.length > 20) return [{ name: fallbackName || guessTitle(text, "经历资料"), text }];
  return useful.map((chunk, index) => ({
    name: guessTitle(chunk, `${fallbackName || "经历"} ${index + 1}`),
    text: chunk
  }));
}

function makeRecord({ name, type, text, file, kind }) {
  const now = new Date().toISOString();
  const cleanText = normalizeText(text).slice(0, 160000);
  return {
    id: `${kind}-${crypto.randomUUID()}`,
    name: name || guessTitle(cleanText, kind === "resume" ? "简历" : "经历资料"),
    type,
    text: cleanText,
    tags: deriveDocumentTags(cleanText, `${name} ${type}`),
    sourceName: file?.name || "粘贴文字",
    sourceSize: file?.size || 0,
    createdAt: now,
    updatedAt: now
  };
}

function documentCard(document, kind) {
  const preview = normalizeText(document.text).replace(/\n/g, " ").slice(0, 180);
  return `<article class="document-card">
    <span class="doc-icon">${kind === "resume" ? "简历" : "经历"}</span>
    <div class="doc-body"><h2>${esc(document.name)}</h2><div class="doc-meta">${esc(document.type || "未分类")} · ${esc(document.sourceName)} · ${readableSize(document.sourceSize)} · ${document.text.length.toLocaleString()} 字</div><div class="tags">${(document.tags || []).slice(0, 10).map(tag => `<span class="tag">${esc(tag)}</span>`).join("") || '<span class="tag">待补充标签</span>'}</div><p class="doc-preview">${esc(preview)}${document.text.length > 180 ? "…" : ""}</p></div>
    <div class="doc-actions"><button data-edit-kind="${kind}" data-edit-id="${document.id}">编辑</button><button data-delete-kind="${kind}" data-delete-id="${document.id}">删除</button></div>
  </article>`;
}

function renderDocuments() {
  $("#resumeList").innerHTML = data.resumes.length
    ? data.resumes.map(document => documentCard(document, "resume")).join("")
    : '<div class="empty">还没有简历。建议先上传一个目标岗位方向的版本。</div>';
  $("#experienceList").innerHTML = data.experiences.length
    ? data.experiences.map(document => documentCard(document, "experience")).join("")
    : '<div class="empty">还没有项目或经历资料。可以上传文件，也可以直接粘贴文字。</div>';
}

function renderOverview() {
  $("#resumeStat").textContent = data.resumes.length;
  $("#experienceStat").textContent = data.experiences.length;
  $("#cacheStat").textContent = Object.keys(data.analysisCache || {}).length;
  const ready = data.resumes.length > 0;
  const profileReady = Boolean(data.candidateProfile?.headline && data.candidateProfile?.confirmed);
  const title = !ready ? "还差一步：上传至少一份简历" : profileReady ? "资料已就绪，可以开始分析岗位" : "建议再完成一次能力画像";
  const detail = !ready
    ? "简历只需解析一次，之后会在所有岗位中重复使用。"
    : profileReady
      ? `已有 ${data.resumes.length} 份简历、${data.experiences.length} 条经历资料，能力画像已经确认。`
      : "画像会把全部资料压缩成可复用的证据摘要，之后每个岗位只发送必要片段。";
  $("#readiness").innerHTML = `<div><strong>${title}</strong><p>${detail}</p></div><span class="ready-dot ${ready && profileReady ? "done" : ""}"></span>`;
}

function strengthName(item) {
  return typeof item === "string" ? item : item?.name || "";
}

function renderProfile() {
  const profile = data.candidateProfile || {};
  $("#profileHeadline").value = profile.headline || "";
  $("#profileDegree").value = profile.degree || data.rules.degree || "本科";
  $("#profileGraduation").value = profile.graduationYear || data.rules.graduationYear || "";
  $("#profileMajor").value = profile.major || "";
  $("#profileRoles").value = splitTerms(profile.targetRoles).join("、");
  $("#profileSummary").value = profile.summary || "";
  $("#profileStrengths").value = (profile.strengths || []).map(strengthName).filter(Boolean).join("\n");
  $("#profileSkills").value = splitTerms(profile.skills).join("、");
  $("#profileTools").value = splitTerms(profile.tools).join("、");
  $("#profileIndustries").value = splitTerms(profile.industries).join("、");
  $("#profileTransferable").value = splitTerms(profile.transferableCapabilities).join("\n");
  $("#profileGaps").value = splitTerms(profile.explicitGaps).join("\n");

  const latestDocument = [...data.resumes, ...data.experiences]
    .map(item => new Date(item.updatedAt || 0).getTime())
    .reduce((max, value) => Math.max(max, value), 0);
  const stale = latestDocument > new Date(profile.updatedAt || 0).getTime();
  const state = !data.resumes.length
    ? { tone: "warn", title: "请先上传简历", detail: "能力画像需要至少一份简历；经历资料越完整，判断越准确。" }
    : !profile.headline
      ? { tone: "warn", title: "尚未生成画像", detail: "点击“AI 生成 / 更新”，生成后逐项核对，再保存确认。" }
      : stale
        ? { tone: "warn", title: "资料变化，画像需要更新", detail: "你新增或修改了简历/经历，建议重新生成后确认。" }
        : profile.confirmed
          ? { tone: "ready", title: "画像已由你确认", detail: "后续岗位评分会把这份画像作为全局事实边界。" }
          : { tone: "review", title: "AI 已生成，等待你确认", detail: "请重点检查优势证据和明确缺口，确认无误后保存。" };
  $("#profileStatus").className = `profile-status ${state.tone}`;
  $("#profileStatus").innerHTML = `<div><strong>${esc(state.title)}</strong><p>${esc(state.detail)}</p></div><span>${profile.updatedAt ? `更新于 ${new Date(profile.updatedAt).toLocaleString()}` : "未生成"}</span>`;

  const strengths = (profile.strengths || []).filter(item => typeof item === "object");
  const highlights = profile.evidenceHighlights || [];
  const blocks = [
    ...strengths.map(item => `<div class="profile-proof"><header><strong>${esc(item.name)}</strong><span>${esc(item.level)}</span></header><p>${esc((item.evidence || []).join("；") || "暂无具体证据")}</p><small>来源：${esc((item.sources || []).join("、") || "未标明")}</small></div>`),
    ...highlights.map(item => `<div class="profile-proof"><header><strong>${esc(item.claim)}</strong><span>事实摘录</span></header><p>${esc(item.evidence)}</p><small>来源：${esc(item.source)}</small></div>`)
  ];
  $("#profileEvidence").innerHTML = blocks.length ? blocks.join("") : '<div class="empty compact">生成画像后，这里会展示能力—事实—来源的对应关系。</div>';
}

function renderRules() {
  $("#ruleLocations").value = splitTerms(data.rules.locations).join("、");
  $("#ruleGraduation").value = data.rules.graduationYear || "";
  $("#ruleGraduationPolicy").value = data.rules.graduationPolicy || "flexible";
  $("#ruleDegree").value = data.rules.degree || "本科";
  $("#ruleConsiderYears").value = data.rules.considerExperienceYears ?? 3;
  $("#ruleBlockYears").value = data.rules.hardBlockExperienceYears ?? 5;
  $("#ruleDirections").value = splitTerms(data.rules.directions).join("、");
  $("#ruleCompanyTypes").value = splitTerms(data.rules.companyTypes).join("、");
  $("#ruleRequired").value = splitTerms(data.rules.requiredKeywords).join("、");
  $("#ruleBlocked").value = splitTerms(data.rules.blockedKeywords).join("、");
  $("#ruleMissing").value = data.rules.missingHardRule || "review";
}

function updateEstimate() {
  const jd = Number($("#maxJdChars").value) || 0;
  const resume = Number($("#maxResumeChars").value) || 0;
  const experience = Number($("#maxExperienceChars").value) || 0;
  const output = Number($("#maxOutputTokens").value) || 0;
  const chars = jd + resume + experience;
  $("#tokenEstimate").innerHTML = `<strong>单次上限约 ${chars.toLocaleString()} 个输入字符 + ${output.toLocaleString()} 个输出 token</strong><br>实际请求通常更少；完成后侧边栏会显示 API 返回的真实 token 用量。`;
}

async function renderAi() {
  const provider = normalizeProvider(data.ai.provider);
  $("#aiProvider").value = provider;
  $("#deepseekModel").value = data.ai.deepseekModel || AI_PROVIDERS.deepseek.defaultModel;
  $("#openaiModel").value = data.ai.openaiModel || AI_PROVIDERS.openai.defaultModel;
  $("#deepseekThinking").checked = data.ai.deepseekThinking !== false;
  $("#aiReasoning").value = data.ai.reasoningEffort || "none";
  $("#rememberKey").checked = Boolean(data.ai.rememberKeys?.[provider]);
  $("#maxJdChars").value = data.ai.maxJdChars;
  $("#maxResumeChars").value = data.ai.maxResumeChars;
  $("#maxExperienceChars").value = data.ai.maxExperienceChars;
  $("#maxOutputTokens").value = data.ai.maxOutputTokens;
  await renderProvider(provider);
  updateEstimate();
}

async function renderProvider(providerValue) {
  const provider = normalizeProvider(providerValue);
  const isDeepSeek = provider === "deepseek";
  const label = AI_PROVIDERS[provider].label;
  $("#deepseekModelRow").classList.toggle("hidden", !isDeepSeek);
  $("#deepseekThinkingRow").classList.toggle("hidden", !isDeepSeek);
  $("#openaiModelRow").classList.toggle("hidden", isDeepSeek);
  $("#openaiReasoningRow").classList.toggle("hidden", isDeepSeek);
  $("#providerKeyTitle").textContent = `${label} API Key`;
  $("#apiKey").placeholder = `粘贴 ${label} API Key`;
  $("#createKeyLink").href = isDeepSeek
    ? "https://platform.deepseek.com/api_keys"
    : "https://platform.openai.com/api-keys";
  $("#providerIntro").textContent = isDeepSeek
    ? "使用 DeepSeek 官方 API 完成能力画像、证据化评分、差距建议和问候语。插件默认接入这一项。"
    : "使用 OpenAI Responses API 完成同样分析；OpenAI Key 与 ChatGPT 会员相互独立。";
  $("#privacyWarning").textContent = `分析时会把当前 JD、推荐简历片段、相关经历和能力画像发送给 ${label}。Key 默认只保存在本次浏览器会话。`;
  $("#modelHint").textContent = isDeepSeek
    ? "结构化评估默认关闭深度思考并预留 6000 token，避免思考过程挤占 JSON 输出；失败重试会自动扩容。"
    : "默认使用 gpt-5.6。模型名称可修改，以便适配你账号实际可用的模型。";
  $("#rememberKey").checked = Boolean(data.ai.rememberKeys?.[provider]);
  $("#apiKey").value = "";
  $("#keyStatus").textContent = await getProviderApiKey(provider)
    ? `已配置 ${label} Key；留空保存不会覆盖。`
    : `尚未配置 ${label} Key；本地功能仍可正常使用。`;
}

function renderBackup() {
  const count = Object.keys(data.analysisCache || {}).length;
  $("#cacheDescription").textContent = `当前有 ${count} 条缓存。相同岗位、规则和资料不变时会直接读取。`;
}

function renderAll() {
  renderOverview();
  renderDocuments();
  renderProfile();
  renderRules();
  renderAi();
  renderBackup();
}

function resetImport(kind) {
  const isResume = kind === "resume";
  if (isResume) resumeFile = null;
  else experienceFile = null;
  $(`#${kind}File`).value = "";
  $(`#${kind}Text`).value = "";
  $(`#${kind}FileName`).textContent = "尚未选择";
  $(`#choose${isResume ? "Resume" : "Experience"}File`).classList.remove("has-file");
}

function setSelectedFile(kind, file) {
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) return toast("文件超过 15MB", true);
  if (kind === "resume") resumeFile = file;
  else experienceFile = file;
  $(`#${kind}FileName`).textContent = `${file.name} · ${readableSize(file.size)}`;
  $(`#choose${kind === "resume" ? "Resume" : "Experience"}File`).classList.add("has-file");
  const nameInput = $(`#${kind}Name`);
  if (!nameInput.value.trim()) nameInput.value = file.name.replace(/\.[^.]+$/, "");
}

async function addResume() {
  const button = $("#saveResume");
  const pasted = normalizeText($("#resumeText").value);
  if (!resumeFile && pasted.length < 20) return toast("请选择简历文件或粘贴文字", true);
  button.disabled = true;
  button.textContent = "正在解析…";
  try {
    const text = resumeFile ? await parseFile(resumeFile) : pasted;
    data.resumes.unshift(makeRecord({
      name: $("#resumeName").value.trim() || resumeFile?.name.replace(/\.[^.]+$/, ""),
      type: $("#resumeType").value,
      text,
      file: resumeFile,
      kind: "resume"
    }));
    await persist("简历已保存，内容只保存在浏览器本机");
    resetImport("resume");
    $("#resumeName").value = "";
    $("#resumeImport").classList.add("hidden");
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "解析并保存";
  }
}

async function addExperiences() {
  const button = $("#saveExperience");
  const pasted = normalizeText($("#experienceText").value);
  if (!experienceFile && pasted.length < 20) return toast("请选择经历文件或粘贴文字", true);
  button.disabled = true;
  button.textContent = "正在解析…";
  try {
    const text = experienceFile ? await parseFile(experienceFile) : pasted;
    const baseName = $("#experienceName").value.trim() || experienceFile?.name.replace(/\.[^.]+$/, "") || "经历资料";
    const pieces = $("#splitExperiences").checked ? splitExperienceText(text, baseName) : [{ name: baseName, text }];
    const records = pieces.map(piece => makeRecord({
      name: piece.name,
      type: $("#experienceType").value,
      text: piece.text,
      file: experienceFile,
      kind: "experience"
    }));
    data.experiences.unshift(...records);
    await persist(`已加入 ${records.length} 条经历资料`);
    resetImport("experience");
    $("#experienceName").value = "";
    $("#experienceImport").classList.add("hidden");
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "解析并保存";
  }
}

async function saveRules() {
  data.rules = {
    ...data.rules,
    locations: splitTerms($("#ruleLocations").value),
    graduationYear: $("#ruleGraduation").value.trim(),
    graduationPolicy: $("#ruleGraduationPolicy").value,
    degree: $("#ruleDegree").value,
    considerExperienceYears: Number($("#ruleConsiderYears").value) || 0,
    hardBlockExperienceYears: Math.max(1, Number($("#ruleBlockYears").value) || 5),
    directions: splitTerms($("#ruleDirections").value),
    companyTypes: splitTerms($("#ruleCompanyTypes").value),
    requiredKeywords: splitTerms($("#ruleRequired").value),
    blockedKeywords: splitTerms($("#ruleBlocked").value),
    missingHardRule: $("#ruleMissing").value
  };
  await persist("筛选规则已更新");
}

async function saveProfile() {
  const previousStrengths = new Map((data.candidateProfile?.strengths || []).map(item => [strengthName(item), item]));
  const strengths = splitTerms($("#profileStrengths").value).map(name => {
    const existing = previousStrengths.get(name);
    return typeof existing === "object" ? existing : { name, level: "初步证据", evidence: [], sources: [] };
  });
  data.candidateProfile = {
    ...data.candidateProfile,
    headline: $("#profileHeadline").value.trim(),
    degree: $("#profileDegree").value,
    graduationYear: $("#profileGraduation").value.trim(),
    major: $("#profileMajor").value.trim(),
    targetRoles: splitTerms($("#profileRoles").value),
    summary: $("#profileSummary").value.trim(),
    strengths,
    skills: splitTerms($("#profileSkills").value),
    tools: splitTerms($("#profileTools").value),
    industries: splitTerms($("#profileIndustries").value),
    transferableCapabilities: splitTerms($("#profileTransferable").value),
    explicitGaps: splitTerms($("#profileGaps").value),
    confirmed: true,
    updatedAt: new Date().toISOString()
  };
  await persist("能力画像已保存并确认");
}

async function generateProfile() {
  if (!data.resumes.length) return toast("请先上传至少一份简历", true);
  const button = $("#generateProfile");
  button.disabled = true;
  button.textContent = "正在读取全部资料…";
  try {
    const result = await generateCandidateProfile(data, { force: true });
    data.candidateProfile = result.profile;
    renderAll();
    toast(`能力画像已生成，等待你确认${result.usage.totalTokens ? ` · ${result.usage.totalTokens} tokens` : ""}`);
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "AI 生成 / 更新";
  }
}

async function saveAi(message = "AI 设置已保存") {
  const provider = normalizeProvider($("#aiProvider").value);
  const deepseekThinking = $("#deepseekThinking").checked;
  const requestedOutputTokens = Number($("#maxOutputTokens").value) || 6000;
  const maxOutputTokens = Math.min(12000, Math.max(provider === "deepseek" && deepseekThinking ? 8000 : 3000, requestedOutputTokens));
  data.ai = {
    ...data.ai,
    provider,
    deepseekModel: $("#deepseekModel").value.trim() || AI_PROVIDERS.deepseek.defaultModel,
    openaiModel: $("#openaiModel").value.trim() || AI_PROVIDERS.openai.defaultModel,
    deepseekThinking,
    reasoningEffort: $("#aiReasoning").value,
    rememberKey: $("#rememberKey").checked,
    rememberKeys: {
      ...data.ai.rememberKeys,
      [provider]: $("#rememberKey").checked
    },
    maxJdChars: Number($("#maxJdChars").value),
    maxResumeChars: Number($("#maxResumeChars").value),
    maxExperienceChars: Number($("#maxExperienceChars").value),
    maxOutputTokens
  };
  const key = $("#apiKey").value.trim();
  if (key && key.length < 10) {
    toast("API Key 看起来过短，请重新复制", true);
    return false;
  }
  const existingKey = await getProviderApiKey(provider);
  if (key) await setProviderApiKey(provider, key, data.ai.rememberKeys[provider]);
  else if (existingKey) await setProviderApiKey(provider, existingKey, data.ai.rememberKeys[provider]);
  $("#apiKey").value = "";
  await persist(message);
  return true;
}

function openEdit(kind, id) {
  const list = kind === "resume" ? data.resumes : data.experiences;
  const document = list.find(item => item.id === id);
  if (!document) return;
  $("#editKind").value = kind;
  $("#editId").value = id;
  $("#editName").value = document.name;
  $("#editType").value = document.type || "";
  $("#editTags").value = (document.tags || []).join("、");
  $("#editDialog").showModal();
}

async function saveEdit(event) {
  event.preventDefault();
  const kind = $("#editKind").value;
  const list = kind === "resume" ? data.resumes : data.experiences;
  const document = list.find(item => item.id === $("#editId").value);
  if (!document) return;
  document.name = $("#editName").value.trim() || document.name;
  document.type = $("#editType").value.trim();
  document.tags = splitTerms($("#editTags").value).slice(0, 20);
  document.updatedAt = new Date().toISOString();
  $("#editDialog").close();
  await persist("资料已修改");
}

async function deleteDocument(kind, id) {
  const list = kind === "resume" ? data.resumes : data.experiences;
  const document = list.find(item => item.id === id);
  if (!document || !confirm(`确定删除“${document.name}”吗？原始文件不会受到影响。`)) return;
  if (kind === "resume") data.resumes = data.resumes.filter(item => item.id !== id);
  else data.experiences = data.experiences.filter(item => item.id !== id);
  await persist("已从资料库删除");
}

function exportBackup() {
  const backup = { ...data, exportedAt: new Date().toISOString() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `岗位雷达备份-${new Date().toISOString().slice(0, 10)}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("备份已导出；其中不包含 API Key");
}

async function restoreBackup(file) {
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed.resumes) || !Array.isArray(parsed.experiences) || !parsed.rules) throw new Error("这不是有效的岗位雷达备份");
    if (!confirm("恢复备份会替换当前资料库，是否继续？")) return;
    data = {
      ...structuredClone(DEFAULT_DATA),
      ...parsed,
      resumes: parsed.resumes,
      experiences: parsed.experiences,
      rules: { ...DEFAULT_DATA.rules, ...parsed.rules },
      ai: {
        ...DEFAULT_DATA.ai,
        ...(parsed.ai || {}),
        rememberKeys: { ...DEFAULT_DATA.ai.rememberKeys, ...(parsed.ai?.rememberKeys || {}) }
      },
      candidateProfile: { ...DEFAULT_DATA.candidateProfile, ...(parsed.candidateProfile || {}) },
      analysisCache: parsed.analysisCache || {},
      installationId: data.installationId
    };
    await persist("备份已恢复");
  } catch (error) {
    toast(error.message, true);
  }
}

async function init() {
  data = await loadData();
  await saveData(data);
  renderAll();
  const requestedView = location.hash.slice(1);
  if ($(`#view-${requestedView}`)) go(requestedView);
}

$("#nav").addEventListener("click", event => {
  const button = event.target.closest("[data-view]");
  if (button) go(button.dataset.view);
});
document.addEventListener("click", event => {
  const goButton = event.target.closest("[data-go]");
  if (goButton) go(goButton.dataset.go);
  const editButton = event.target.closest("[data-edit-id]");
  if (editButton) openEdit(editButton.dataset.editKind, editButton.dataset.editId);
  const deleteButton = event.target.closest("[data-delete-id]");
  if (deleteButton) deleteDocument(deleteButton.dataset.deleteKind, deleteButton.dataset.deleteId);
});
$("#showResumeImport").addEventListener("click", () => $("#resumeImport").classList.remove("hidden"));
$("#cancelResumeImport").addEventListener("click", () => $("#resumeImport").classList.add("hidden"));
$("#showExperienceImport").addEventListener("click", () => $("#experienceImport").classList.remove("hidden"));
$("#cancelExperienceImport").addEventListener("click", () => $("#experienceImport").classList.add("hidden"));
$("#chooseResumeFile").addEventListener("click", () => $("#resumeFile").click());
$("#chooseExperienceFile").addEventListener("click", () => $("#experienceFile").click());
$("#resumeFile").addEventListener("change", event => setSelectedFile("resume", event.target.files[0]));
$("#experienceFile").addEventListener("change", event => setSelectedFile("experience", event.target.files[0]));
$("#saveResume").addEventListener("click", addResume);
$("#saveExperience").addEventListener("click", addExperiences);
$("#saveRules").addEventListener("click", saveRules);
$("#saveProfile").addEventListener("click", saveProfile);
$("#generateProfile").addEventListener("click", generateProfile);
$("#saveAi").addEventListener("click", () => saveAi());
$("#aiProvider").addEventListener("change", event => {
  renderProvider(event.target.value).catch(error => toast(error.message, true));
});
$("#testAi").addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "正在测试…";
  try {
    if (!await saveAi("")) return;
    const result = await testAiConnection(data);
    toast(`${result.label} 连接成功 · ${result.model}`);
    await renderProvider(result.provider);
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "测试连接";
  }
});
$("#clearKey").addEventListener("click", async () => {
  const provider = normalizeProvider($("#aiProvider").value);
  const label = AI_PROVIDERS[provider].label;
  if (!await getProviderApiKey(provider)) return toast(`当前没有已保存的 ${label} Key`);
  if (!confirm(`确定清除已保存的 ${label} API Key 吗？本地筛选不受影响。`)) return;
  await clearProviderApiKey(provider);
  data.ai.rememberKeys = { ...data.ai.rememberKeys, [provider]: false };
  $("#rememberKey").checked = false;
  await persist(`${label} API Key 已清除`);
});
$("#saveEdit").addEventListener("click", saveEdit);
[$("#maxJdChars"), $("#maxResumeChars"), $("#maxExperienceChars"), $("#maxOutputTokens")].forEach(input => input.addEventListener("input", updateEstimate));
$("#exportBackup").addEventListener("click", exportBackup);
$("#importBackup").addEventListener("click", () => $("#backupFile").click());
$("#backupFile").addEventListener("change", event => restoreBackup(event.target.files[0]));
$("#clearCache").addEventListener("click", async () => {
  if (!Object.keys(data.analysisCache || {}).length) return toast("当前没有缓存");
  if (!confirm("确定清空全部 AI 分析缓存吗？")) return;
  data.analysisCache = {};
  await persist("AI 缓存已清空");
});
$("#resetData").addEventListener("click", async () => {
  if (!confirm("确定清空全部简历、经历、规则和缓存吗？此操作不能撤销。")) return;
  data = { ...structuredClone(DEFAULT_DATA), installationId: crypto.randomUUID() };
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
  await persist("资料库已重置");
  go("overview");
});

init().catch(error => toast(error.message, true));
