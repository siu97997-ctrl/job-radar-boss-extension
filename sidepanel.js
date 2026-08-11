import {
  AI_PROVIDERS,
  getProviderApiKey,
  loadData,
  localMatch,
  makeLocalGreeting,
  normalizeProvider
} from "./core.js";
import { analyzeWithAI } from "./ai.js";

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>'"]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[char]);
const PLATFORM_NAMES = { boss: "BOSS 直聘" };
let data;
let job;
let match;
let isAiRunning = false;

function show(id) {
  ["unsupported", "loading", "jobView"].forEach(name => $(`#${name}`).classList.toggle("hidden", name !== id));
}

function toast(message, error = false) {
  const node = $("#toast");
  node.textContent = message;
  node.className = error ? "show error" : "show";
  clearTimeout(node.timer);
  node.timer = setTimeout(() => node.className = "", 2800);
}

async function currentJob() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_CURRENT_JOB" });
    return response?.job || null;
  } catch {
    return null;
  }
}

function verdictClass(verdict) {
  if (/建议投递|可以尝试|较高/.test(verdict)) return "pass";
  if (/不建议|冲突|较低/.test(verdict)) return "reject";
  return "review";
}

function renderCompany() {
  const profile = job.companyProfile || {};
  const facts = [
    ["行业", profile.industry],
    ["性质", profile.nature],
    ["规模", profile.scale],
    ["融资", profile.financing]
  ].filter(([, value]) => value);
  const hasCompany = Boolean(job.company);
  $("#companyCard").classList.toggle("hidden", !hasCompany && !facts.length && !profile.summary);
  const sourceLabels = {
    "BOSS页面": "来自 BOSS 招聘页面",
    "公开常识": "AI 公开常识补充 · 建议核实",
    "两者结合": "BOSS 页面 + AI 补充 · 建议核实",
    "信息不足": "信息有限"
  };
  $("#companySource").textContent = sourceLabels[profile.basis]
    || (facts.length || profile.summary ? "来自 BOSS 招聘页面" : "等待补充");
  $("#companySummary").textContent = profile.summary
    || (hasCompany ? `${job.company}；页面暂未提供完整介绍，运行智能评估可顺带补充基础信息。` : "当前页面暂未识别到公司信息。");
  $("#companyFacts").innerHTML = facts.length
    ? facts.map(([label, value]) => `<span class="company-fact"><small>${esc(label)}</small><b>${esc(value)}</b></span>`).join("")
    : '<span class="company-fact muted">暂无页面信息；AI 评估后可能补充</span>';
}

function mergeCompanyOverview(overview) {
  if (!overview) return;
  const current = job.companyProfile || {};
  const hasPageFacts = Boolean(current.summary || current.industry || current.nature || current.scale || current.financing);
  job.companyProfile = {
    ...current,
    summary: current.summary || overview.summary || "",
    industry: current.industry || overview.industry || "",
    nature: current.nature || overview.nature || "",
    scale: current.scale || overview.scale || "",
    financing: current.financing || overview.financing || "",
    confidence: overview.confidence || current.confidence || "低",
    basis: hasPageFacts
      ? (overview.basis === "公开常识" ? "两者结合" : overview.basis || "BOSS页面")
      : overview.basis || "信息不足"
  };
  renderCompany();
}

function profileState() {
  const profile = data.candidateProfile || {};
  if (!profile.headline) return { show: true, text: "尚未生成个人能力画像，AI 会少一层全局校验。" };
  const latestDocument = [...data.resumes, ...data.experiences]
    .map(item => new Date(item.updatedAt || 0).getTime())
    .reduce((max, value) => Math.max(max, value), 0);
  if (latestDocument > new Date(profile.updatedAt || 0).getTime()) {
    return { show: true, text: "资料库有更新，建议重新生成能力画像。" };
  }
  if (!profile.confirmed) return { show: true, text: "能力画像已生成但尚未由你确认，请核对后再使用。" };
  return { show: false, text: "" };
}

function renderLocal() {
  $("#resultCard").classList.remove("hidden");
  $("#localDetails").classList.remove("hidden");
  $("#verdict").textContent = match.verdict;
  $("#verdict").className = `verdict ${match.localTone}`;
  $("#score").textContent = match.localLevel;
  $("#scoreCaption").textContent = "本地快速初筛";
  $("#resultCard").classList.remove("has-ai");
  $("#resumeName").textContent = match.bestResume?.document.name || "尚未上传简历";
  $("#resumeReason").textContent = match.bestResume
    ? `${match.localReason}；点击下方按钮后由 AI 逐条核对证据`
    : "上传简历后才能进行版本推荐";
  $("#keywordChips").innerHTML = match.jobKeywords.length
    ? match.jobKeywords.slice(0, 10).map(keyword => `<span class="chip">${esc(keyword)}</span>`).join("")
    : '<span class="chip">暂未识别出通用能力词</span>';

  const statusMap = { pass: "未见冲突", review: "有待确认项", reject: "存在明确冲突" };
  $("#hardStatus").textContent = statusMap[match.hard.status];
  $("#hardChecks").innerHTML = match.hard.checks.map(item => `
    <div class="check ${item.status}">
      <span class="check-icon">${item.status === "pass" ? "✓" : item.status === "fail" ? "×" : "?"}</span>
      <div><strong>${esc(item.name)}</strong><br>${esc(item.detail)}</div>
    </div>`).join("");

  $("#experienceCount").textContent = `${match.bestExperiences.length} 条`;
  $("#experienceList").innerHTML = match.bestExperiences.length
    ? match.bestExperiences.map(item => `<div class="experience"><strong>${esc(item.document.name)}</strong><span>本地命中：${esc(item.keywordHits.slice(0, 4).join("、") || "通用能力")}；需由 AI 核对证据强度</span></div>`).join("")
    : '<div class="experience"><strong>还没有经历资料</strong><span>上传项目、实习或校园经历后会自动推荐。</span></div>';

  $("#localGreeting").textContent = makeLocalGreeting(job, match);
  const rejected = match.hard.status === "reject";
  $("#forceRow").classList.toggle("hidden", !rejected);
  $("#forceAi").checked = false;
  $("#runAi").disabled = rejected;
  const provider = normalizeProvider(data.ai.provider);
  $("#aiHint").textContent = rejected
    ? "存在明确冲突，勾选后仍可分析"
    : `当前使用 ${AI_PROVIDERS[provider].label}；仅在点击时调用，相同岗位直接读缓存`;
  const profile = profileState();
  $("#profileNotice").classList.toggle("hidden", !profile.show);
  $("#profileNoticeText").textContent = profile.text;
}

async function renderProviderStatus() {
  const provider = normalizeProvider(data.ai.provider);
  const label = AI_PROVIDERS[provider].label;
  const hasKey = Boolean(await getProviderApiKey(provider));
  $("#apiSetupNotice").classList.toggle("hidden", hasKey);
  $("#apiSetupText").textContent = `尚未配置 ${label} API Key，智能评估暂不可用。`;
}

function dimensionCard(label, dimension) {
  const score = Number(dimension?.score) || 0;
  return `<div class="dimension"><header><strong>${esc(label)}</strong><b>${score}</b></header><div class="meter"><i style="width:${Math.max(0, Math.min(100, score))}%"></i></div><p>${esc(dimension?.summary || "暂无说明")}</p></div>`;
}

function emptyBlock(text) {
  return `<div class="empty-block">${esc(text)}</div>`;
}

function renderAi(result) {
  const ai = result.analysis;
  mergeCompanyOverview(ai.companyOverview);
  $("#aiResult").classList.remove("hidden");
  $("#aiVerdict").textContent = ai.recommendation;
  $("#aiConfidence").textContent = `置信度 ${ai.confidence}`;
  $("#verdict").textContent = ai.recommendation;
  $("#verdict").className = `verdict ${verdictClass(ai.recommendation)}`;
  $("#score").textContent = `${ai.overallScore} 分`;
  $("#scoreCaption").textContent = "AI 证据评分";
  $("#resumeName").textContent = ai.resumeChoice?.name || match.bestResume?.document.name || "推荐简历";
  $("#resumeReason").textContent = ai.resumeChoice?.reason || ai.oneLineConclusion;
  $("#resultCard").classList.add("has-ai");
  $("#aiSummaryText").textContent = `${ai.oneLineConclusion} 推荐使用“${ai.resumeChoice?.name || match.bestResume?.document.name}”：${ai.resumeChoice?.reason || "与岗位相对接近"}`;
  const dimensions = ai.dimensions || {};
  $("#dimensionGrid").innerHTML = [
    dimensionCard("投递资格", dimensions.eligibility),
    dimensionCard("职能匹配", dimensions.functionalMatch),
    dimensionCard("领域/技术", dimensions.domainMatch),
    dimensionCard("证据强度", dimensions.evidenceStrength),
    dimensionCard("成长潜力", dimensions.growthPotential)
  ].join("");

  $("#requirementList").innerHTML = ai.requirements?.length
    ? ai.requirements.map(item => `<div class="requirement">
        <header><span class="status ${esc(item.status)}">${esc(item.status)}</span><strong>${esc(item.requirement)}</strong><em>${esc(item.category)} · ${esc(item.importance)}</em></header>
        <p>${esc(item.evidence)}</p><small>${esc(item.impact)}</small>
      </div>`).join("")
    : emptyBlock("没有拆出可核对的明确要求。");

  $("#matchedPointList").innerHTML = ai.matchedPoints?.length
    ? ai.matchedPoints.map(item => `<div class="evidence"><strong>${esc(item.point)}</strong><span>${esc(item.evidence)}</span><small>来源：${esc(item.source)}</small></div>`).join("")
    : emptyBlock("没有找到足够明确的匹配证据。");

  $("#gapList").innerHTML = ai.gaps?.length
    ? ai.gaps.map(item => `<div class="gap importance-${esc(item.importance)}">
        <header><strong>${esc(item.gap)}</strong><span>${esc(item.type)} · ${esc(item.importance)}优先级</span></header>
        <p>${esc(item.why)}</p><div><b>建议：</b>${esc(item.action)}</div><small>预计：${esc(item.timeframe)}</small>
      </div>`).join("")
    : emptyBlock("暂未识别到明确缺口。");

  const terms = ai.terms || [];
  $("#termPanel").classList.toggle("hidden", !terms.length);
  $("#termList").innerHTML = terms.map(item => `<div class="term">
    <header><strong>${esc(item.term)}</strong><span>解释置信度 ${esc(item.confidence)} · 学习优先级 ${esc(item.learningPriority)}</span></header>
    <p>${esc(item.contextMeaning)}</p>
  </div>`).join("");

  $("#greetingList").innerHTML = (ai.greetings || []).map((item, index) => `<div class="greeting-option"><header><strong>${esc(item.label)}</strong><button data-copy-greeting="${index}">复制</button></header><p>${esc(item.text)}</p></div>`).join("");
  const provider = normalizeProvider(result.provider || data.ai.provider);
  const label = AI_PROVIDERS[provider].label;
  $("#aiUsage").textContent = result.cached
    ? `${label} · 已读取缓存 · 0 token`
    : `${label} · ${result.usage.totalTokens || "--"} tokens${result.retried ? " · 已自动修复格式" : ""}`;
  $("#greetingList").dataset.items = JSON.stringify(ai.greetings || []);
  $("#aiResult").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadPage() {
  show("loading");
  $("#aiResult").classList.add("hidden");
  data = await loadData();
  job = await currentJob();
  if (!job || !job.description || job.description.length < 80) {
    show("unsupported");
    return;
  }
  show("jobView");
  $("#platform").textContent = PLATFORM_NAMES[job.platform] || "当前页面";
  $("#jobTitle").textContent = job.title || "当前岗位";
  $("#company").textContent = job.company || "公司未识别";
  $("#location").textContent = job.location || "地点未识别";
  renderCompany();
  if (!data.resumes.length) {
    $("#setupCard").classList.remove("hidden");
    $("#resultCard").classList.add("hidden");
    $("#localDetails").classList.add("hidden");
    return;
  }
  $("#setupCard").classList.add("hidden");
  match = localMatch(job, data);
  renderLocal();
  await renderProviderStatus();
}

async function runAi() {
  const button = $("#runAi");
  isAiRunning = true;
  button.disabled = true;
  button.textContent = "正在逐条核对…";
  try {
    const result = await analyzeWithAI(job, match, data);
    renderAi(result);
    toast(result.cached ? "已读取缓存，没有消耗新 token" : "智能评估完成");
  } catch (error) {
    toast(error.message, true);
  } finally {
    isAiRunning = false;
    button.disabled = match?.hard.status === "reject" && !$("#forceAi").checked;
    button.textContent = $("#aiResult").classList.contains("hidden") ? "生成智能评估 + 问候语" : "重新评估这个岗位";
  }
}

$("#openLibrary").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("#openLibraryEmpty").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("#openLibrarySetup").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("#openProfile").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("library.html#profile") }));
$("#openAiSettings").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("library.html#ai") }));
$("#refresh").addEventListener("click", loadPage);
$("#runAi").addEventListener("click", runAi);
$("#forceAi").addEventListener("change", event => {
  $("#runAi").disabled = match?.hard.status === "reject" && !event.target.checked;
});
$("#copyLocalGreeting").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("#localGreeting").textContent);
  toast("已复制备用问候语");
});
$("#greetingList").addEventListener("click", async event => {
  const button = event.target.closest("[data-copy-greeting]");
  if (!button) return;
  const greetings = JSON.parse($("#greetingList").dataset.items || "[]");
  const text = greetings[Number(button.dataset.copyGreeting)]?.text;
  if (text) await navigator.clipboard.writeText(text);
  toast("已复制，可以回到招聘网站手动发送");
});
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === "PAGE_JOB_CHANGED") setTimeout(loadPage, 700);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.jobRadarDataV1 && !isAiRunning) setTimeout(loadPage, 150);
});

loadPage().catch(error => {
  show("unsupported");
  toast(error.message, true);
});
