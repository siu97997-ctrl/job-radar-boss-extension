export const APP_KEY = "jobRadarDataV1";
export const SESSION_KEY = "jobRadarApiKey";
export const AI_PROVIDERS = {
  deepseek: {
    label: "DeepSeek",
    defaultModel: "deepseek-v4-pro",
    endpoint: "https://api.deepseek.com/chat/completions"
  },
  openai: {
    label: "OpenAI",
    defaultModel: "gpt-5.6",
    endpoint: "https://api.openai.com/v1/responses"
  }
};

export const KEYWORD_GROUPS = {
  "用户运营": ["用户运营", "用户增长", "用户分层", "用户生命周期", "社群运营", "留存", "召回", "活跃"],
  "内容运营": ["内容运营", "内容策划", "选题", "编辑", "文案", "公众号", "小红书", "短视频", "内容生态"],
  "活动运营": ["活动运营", "活动策划", "营销活动", "拉新", "促活", "转化", "裂变", "复盘"],
  "产品运营": ["产品运营", "策略运营", "产品推广", "需求分析", "产品迭代", "运营策略"],
  "产品经理": ["产品经理", "产品策划", "需求文档", "PRD", "原型", "用户研究", "竞品分析", "功能设计"],
  "数据分析": ["数据分析", "SQL", "Excel", "Python", "Tableau", "Power BI", "指标体系", "数据看板", "A/B测试", "AB测试"],
  "市场营销": ["市场营销", "营销策划", "市场推广", "整合营销", "媒介", "投放", "增长营销"],
  "品牌": ["品牌", "品牌策划", "品牌传播", "品牌营销", "公关", "PR", "舆情", "传播策略"],
  "商业分析": ["商业分析", "行业研究", "市场研究", "战略分析", "经营分析", "商业策略"],
  "项目管理": ["项目管理", "项目推进", "排期", "里程碑", "风险管理", "资源协调"],
  "跨部门协作": ["跨部门", "沟通协调", "协同", "对接", "多方沟通", "资源整合"],
  "用户研究": ["用户研究", "用户调研", "深度访谈", "问卷", "可用性测试", "用户洞察"],
  "视觉与创意": ["创意策划", "视觉", "设计", "海报", "视频剪辑", "摄影", "Adobe", "Canva"],
  "渠道运营": ["渠道运营", "渠道拓展", "商务拓展", "BD", "异业合作", "合作伙伴"],
  "电商运营": ["电商运营", "店铺运营", "直播运营", "商品运营", "淘宝", "天猫", "京东", "抖音电商"],
  "国际化": ["海外", "国际化", "英语", "英文", "跨境", "出海", "全球化"],
  "办公能力": ["Office", "PPT", "Word", "Excel", "飞书", "钉钉"],
  "领导力": ["领导力", "团队管理", "组织协调", "带领团队", "负责人", "管培生"],
  "文案表达": ["文案", "写作", "报告撰写", "方案撰写", "提案", "表达能力"],
  "研究策划": ["策划", "研究", "调研", "方案", "策略", "洞察"]
};

export const DEFAULT_DATA = {
  version: 4,
  installationId: "",
  resumes: [],
  experiences: [],
  candidateProfile: {
    headline: "",
    degree: "",
    major: "",
    graduationYear: "",
    targetRoles: [],
    strengths: [],
    skills: [],
    tools: [],
    industries: [],
    transferableCapabilities: [],
    evidenceHighlights: [],
    explicitGaps: [],
    summary: "",
    confirmed: false,
    fingerprint: "",
    updatedAt: ""
  },
  rules: {
    locations: [],
    graduationYear: "",
    graduationPolicy: "flexible",
    degree: "",
    directions: [],
    companyTypes: [],
    requiredKeywords: [],
    blockedKeywords: [],
    considerExperienceYears: 3,
    hardBlockExperienceYears: 5,
    missingHardRule: "review"
  },
  ai: {
    provider: "deepseek",
    deepseekModel: "deepseek-v4-pro",
    openaiModel: "gpt-5.6",
    deepseekThinking: false,
    reasoningEffort: "none",
    maxJdChars: 4200,
    maxResumeChars: 2200,
    maxExperienceChars: 1800,
    maxOutputTokens: 6000,
    rememberKey: false,
    rememberKeys: { deepseek: false, openai: false }
  },
  analysisCache: {},
  lastUpdated: ""
};

export async function loadData() {
  const stored = (await chrome.storage.local.get(APP_KEY))[APP_KEY] || {};
  const storedAi = stored.ai || {};
  const data = {
    ...structuredClone(DEFAULT_DATA),
    ...stored,
    version: 4,
    rules: { ...DEFAULT_DATA.rules, ...(stored.rules || {}) },
    ai: {
      ...DEFAULT_DATA.ai,
      ...storedAi,
      rememberKeys: { ...DEFAULT_DATA.ai.rememberKeys, ...(storedAi.rememberKeys || {}) }
    },
    candidateProfile: { ...DEFAULT_DATA.candidateProfile, ...(stored.candidateProfile || {}) },
    resumes: stored.resumes || [],
    experiences: stored.experiences || [],
    analysisCache: stored.analysisCache || {},
    installationId: stored.installationId || crypto.randomUUID()
  };
  if ((stored.version || 1) < 2 && Number(data.ai.maxOutputTokens) < 1600) {
    data.ai.maxOutputTokens = DEFAULT_DATA.ai.maxOutputTokens;
  }
  if ((stored.version || 1) < 3) {
    data.ai.provider = "deepseek";
    data.ai.openaiModel = /^gpt-5\.6(?:$|-)/.test(storedAi.model || "") ? "gpt-5.6" : DEFAULT_DATA.ai.openaiModel;
    data.ai.deepseekModel = DEFAULT_DATA.ai.deepseekModel;
    data.ai.rememberKeys.openai = Boolean(storedAi.rememberKey);
  }
  if ((stored.version || 1) < 4) {
    data.ai.deepseekThinking = false;
    data.ai.maxOutputTokens = Math.max(6000, Number(data.ai.maxOutputTokens) || 0);
  }
  return data;
}

export async function saveData(data) {
  const next = { ...data, lastUpdated: new Date().toISOString() };
  await chrome.storage.local.set({ [APP_KEY]: next });
  return next;
}

export function normalizeProvider(provider) {
  return Object.hasOwn(AI_PROVIDERS, provider) ? provider : DEFAULT_DATA.ai.provider;
}

export function getActiveModel(data) {
  const provider = normalizeProvider(data?.ai?.provider);
  return provider === "deepseek"
    ? String(data?.ai?.deepseekModel || AI_PROVIDERS.deepseek.defaultModel).trim()
    : String(data?.ai?.openaiModel || AI_PROVIDERS.openai.defaultModel).trim();
}

function providerStorageKey(provider, remembered = false) {
  const suffix = normalizeProvider(provider);
  return `${SESSION_KEY}:${suffix}${remembered ? ":remembered" : ""}`;
}

export async function setProviderApiKey(provider, key, remember = false) {
  const normalizedProvider = normalizeProvider(provider);
  const cleanKey = String(key || "").trim();
  const sessionKey = providerStorageKey(normalizedProvider);
  const rememberedKey = providerStorageKey(normalizedProvider, true);
  if (cleanKey) await chrome.storage.session.set({ [sessionKey]: cleanKey });
  else await chrome.storage.session.remove(sessionKey);
  if (remember && cleanKey) await chrome.storage.local.set({ [rememberedKey]: cleanKey });
  else await chrome.storage.local.remove(rememberedKey);
  if (normalizedProvider === "openai") {
    await chrome.storage.session.remove(SESSION_KEY);
    await chrome.storage.local.remove(`${SESSION_KEY}Remembered`);
  }
}

export async function getProviderApiKey(provider) {
  const normalizedProvider = normalizeProvider(provider);
  const sessionKey = providerStorageKey(normalizedProvider);
  const rememberedKey = providerStorageKey(normalizedProvider, true);
  const session = (await chrome.storage.session.get(sessionKey))[sessionKey];
  if (session) return session;
  const remembered = (await chrome.storage.local.get(rememberedKey))[rememberedKey];
  if (remembered) await chrome.storage.session.set({ [sessionKey]: remembered });
  if (remembered || normalizedProvider !== "openai") return remembered || "";

  const legacySession = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY];
  const legacyRememberedKey = `${SESSION_KEY}Remembered`;
  const legacyRemembered = (await chrome.storage.local.get(legacyRememberedKey))[legacyRememberedKey];
  const legacy = legacySession || legacyRemembered || "";
  if (legacy) await setProviderApiKey("openai", legacy, Boolean(legacyRemembered));
  return legacy;
}

export async function clearProviderApiKey(provider) {
  await setProviderApiKey(provider, "", false);
}

export async function setApiKey(key, remember = false) {
  await setProviderApiKey("openai", key, remember);
}

export async function getApiKey() {
  const remembered = await getProviderApiKey("openai");
  return remembered || "";
}

export function normalizeText(value) {
  return String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function splitTerms(value) {
  if (Array.isArray(value)) return value.map(x => String(x).trim()).filter(Boolean);
  return String(value || "").split(/[\n,，、;；|]+/).map(x => x.trim()).filter(Boolean);
}

export function extractKeywords(text) {
  const lower = normalizeText(text).toLowerCase();
  return Object.entries(KEYWORD_GROUPS)
    .filter(([, aliases]) => aliases.some(alias => lower.includes(alias.toLowerCase())))
    .map(([canonical]) => canonical);
}

export function deriveDocumentTags(text, name = "") {
  const tags = new Set(extractKeywords(`${name}\n${text}`));
  for (const direction of ["运营", "产品", "策划", "管培生", "品牌", "策略", "市场", "职能"]) {
    if (`${name}\n${text}`.includes(direction)) tags.add(direction);
  }
  return [...tags].slice(0, 12);
}

export function findExperienceRequirement(text) {
  const normalized = normalizeText(text);
  if (/经验不限|不限经验|无经验要求|应届生可投|接受应届|校招生/.test(normalized)) {
    return { min: 0, max: 0, preferredOnly: false, evidence: "接受应届或经验不限" };
  }
  const found = [];
  const patterns = [
    /(\d+)\s*(?:[-—~至]\s*(\d+))?\s*年\s*(以上|及以上)?[\s\S]{0,80}?(?:工作)?(?:经验|经历)/g,
    /(?:经验|经历)[^\n。；]{0,18}?(\d+)\s*(?:[-—~至]\s*(\d+))?\s*年\s*(以上|及以上)?/g
  ];
  for (const pattern of patterns) {
    for (const match of normalized.matchAll(pattern)) {
      const min = Number(match[1]) || 0;
      if (min > 20) continue;
      const max = match[2] ? Number(match[2]) : match[3] ? null : min;
      const start = Math.max(0, (match.index || 0) - 24);
      const end = Math.min(normalized.length, (match.index || 0) + match[0].length + 24);
      const context = normalized.slice(start, end);
      found.push({
        min,
        max,
        preferredOnly: /优先|加分|更佳|有则/.test(context),
        evidence: match[0].replace(/\s+/g, " ").slice(0, 120)
      });
    }
  }
  if (!found.length) {
    const tag = normalized.match(/(?:^|[\s｜|,，])(\d{1,2})\s*(?:[-—~至]\s*(\d{1,2}))?\s*年\s*(以上|及以上)?(?=\s|$|本科|硕士|大专)/);
    if (tag) {
      const min = Number(tag[1]) || 0;
      found.push({
        min,
        max: tag[2] ? Number(tag[2]) : tag[3] ? null : min,
        preferredOnly: false,
        evidence: tag[0].trim()
      });
    }
  }
  if (!found.length) {
    if (/应届|校招|在校生|毕业生/.test(normalized)) {
      return { min: 0, max: 0, preferredOnly: false, evidence: "面向应届生或校招生" };
    }
    return null;
  }
  return found.sort((a, b) => b.min - a.min || Number(a.preferredOnly) - Number(b.preferredOnly))[0];
}

function findMentionedGraduationYears(text) {
  return [...new Set([...text.matchAll(/20\d{2}(?:\s*年)?(?:\s*届|\s*毕业)?/g)].map(m => m[0].match(/20\d{2}/)?.[0]).filter(Boolean))];
}

function findMinimumDegree(text) {
  const ranks = { "大专": 1, "专科": 1, "本科": 2, "学士": 2, "硕士": 3, "研究生": 3, "博士": 4 };
  const found = [...text.matchAll(/(大专|专科|本科|学士|硕士|研究生|博士)(?:及以上|以上)?(?:学历|学位)?/g)]
    .filter(match => !/^[\s,，、]*(?:研究生)?优先/.test(text.slice(match.index + match[0].length, match.index + match[0].length + 10)))
    .map(match => ({ name: match[1], rank: ranks[match[1]] }))
    .filter(item => item.rank);
  if (!found.length) return null;
  return found.sort((a, b) => a.rank - b.rank)[0];
}

function findCities(text) {
  const cities = ["北京", "上海", "广州", "深圳", "杭州", "成都", "南京", "武汉", "天津", "苏州", "西安", "重庆", "长沙", "青岛", "厦门", "郑州", "合肥", "济南", "福州", "宁波"];
  return cities.filter(city => text.includes(city));
}

export function evaluateHardRules(job, rules) {
  const text = normalizeText(`${job.title}\n${job.company}\n${job.location}\n${job.metadata || ""}\n${job.description}`);
  const checks = [];
  const blockers = [];
  const warnings = [];
  const unknown = rules.missingHardRule || "review";
  const add = (name, status, detail) => {
    checks.push({ name, status, detail });
    if (status === "fail") blockers.push(detail);
    if (status === "review") warnings.push(detail);
  };

  const desiredLocations = splitTerms(rules.locations);
  const cities = findCities(`${job.location}\n${job.description.slice(0, 1200)}`);
  if (!desiredLocations.length) add("工作地点", "pass", "未设置地点限制");
  else if (desiredLocations.some(x => `${job.location}\n${job.description.slice(0, 800)}`.includes(x))) add("工作地点", "pass", `包含 ${desiredLocations.join("/")}`);
  else if (cities.length) add("工作地点", "fail", `岗位地点为 ${cities.join("/")}，不符合 ${desiredLocations.join("/")}`);
  else add("工作地点", unknown === "block" ? "fail" : unknown === "ignore" ? "pass" : "review", "页面没有明确工作地点");

  const years = findMentionedGraduationYears(text);
  const targetYear = String(rules.graduationYear || "").match(/20\d{2}/)?.[0];
  if (!targetYear) add("毕业年份", "pass", "未设置毕业年份限制");
  else if (years.includes(targetYear) || /应届|校招|毕业生/.test(text) && !years.length) add("毕业年份", "pass", `接受 ${targetYear} 届或应届生`);
  else if (years.length && rules.graduationPolicy === "strict") add("毕业年份", "fail", `岗位提及 ${years.join("/")} 届，未包含 ${targetYear} 届`);
  else if (years.length && /(?:仅限|只限|只招|仅面向)[^\n。；]{0,18}20\d{2}/.test(text)) add("毕业年份", "fail", `岗位明确仅面向 ${years.join("/")} 届`);
  else if (years.length) add("毕业年份", "review", `岗位提及 ${years.join("/")} 届，但当前为弹性届别规则；需结合经验要求和能力证据判断`);
  else add("毕业年份", unknown === "block" ? "fail" : unknown === "ignore" ? "pass" : "review", `未说明是否接受 ${targetYear} 届`);

  const experience = findExperienceRequirement(text);
  const considerYears = Number(rules.considerExperienceYears ?? 3);
  const blockYears = Math.max(considerYears + 1, Number(rules.hardBlockExperienceYears ?? 5));
  if (experience?.min === 0) add("工作经验", "pass", experience.evidence);
  else if (!experience) add("工作经验", unknown === "block" ? "fail" : unknown === "ignore" ? "pass" : "review", "未找到明确工作年限要求");
  else if (experience.preferredOnly) add("工作经验", "review", `${experience.evidence}属于优先项，不直接排除；需核对可迁移证据`);
  else if (experience.min >= blockYears) add("工作经验", "fail", `岗位明确要求至少 ${experience.min} 年经验，达到你设置的默认不建议线 ${blockYears} 年`);
  else if (experience.min <= considerYears) add("工作经验", "review", `岗位要求 ${experience.min}${experience.max && experience.max !== experience.min ? `-${experience.max}` : "+"} 年，处于“可以考虑”范围；由 AI 判断实际能力证据`);
  else add("工作经验", "review", `岗位要求至少 ${experience.min} 年，属于跨级尝试；只有核心经历高度匹配时才值得投递`);

  const degreeRanks = { "大专": 1, "专科": 1, "本科": 2, "学士": 2, "硕士": 3, "研究生": 3, "博士": 4 };
  const applicantDegree = rules.degree || "";
  const requiredDegree = findMinimumDegree(text);
  if (!applicantDegree) add("学历要求", "pass", "未设置个人学历");
  else if (!requiredDegree) add("学历要求", unknown === "block" ? "fail" : unknown === "ignore" ? "pass" : "review", "未找到明确学历要求");
  else if ((degreeRanks[applicantDegree] || 0) < requiredDegree.rank) add("学历要求", "fail", `岗位最低要求${requiredDegree.name}，高于你设置的${applicantDegree}`);
  else add("学历要求", "pass", `岗位最低要求${requiredDegree.name}，符合你的${applicantDegree}学历`);

  const required = splitTerms(rules.requiredKeywords);
  const missingRequired = required.filter(x => !text.toLowerCase().includes(x.toLowerCase()));
  if (!required.length) add("必须包含", "pass", "未设置必须关键词");
  else if (missingRequired.length) add("必须包含", "fail", `缺少关键词：${missingRequired.join("、")}`);
  else add("必须包含", "pass", `包含：${required.join("、")}`);

  const blocked = splitTerms(rules.blockedKeywords).filter(x => text.toLowerCase().includes(x.toLowerCase()));
  if (blocked.length) add("排除条件", "fail", `出现排除词：${blocked.join("、")}`);
  else add("排除条件", "pass", "未触发排除词");

  return {
    status: blockers.length ? "reject" : warnings.length ? "review" : "pass",
    checks,
    blockers,
    warnings
  };
}

function textContainsKeyword(text, keyword) {
  const aliases = KEYWORD_GROUPS[keyword] || [keyword];
  const lower = text.toLowerCase();
  return aliases.some(alias => lower.includes(alias.toLowerCase()));
}

function documentScore(document, job, jobKeywords, preferredDirections) {
  const text = normalizeText(`${document.name}\n${document.type}\n${(document.tags || []).join(" ")}\n${document.text}`);
  const keywordHits = jobKeywords.filter(keyword => textContainsKeyword(text, keyword));
  const titleText = `${job.title} ${job.description.slice(0, 1200)}`;
  const directionHits = splitTerms(preferredDirections).filter(direction => titleText.includes(direction) && text.includes(direction));
  const numericEvidence = (text.match(/\d+(?:\.\d+)?%|\d+[万千百]?\+?/g) || []).length;
  const coverage = jobKeywords.length ? keywordHits.length / jobKeywords.length : 0;
  const score = Math.min(100, Math.round(30 + coverage * 50 + Math.min(12, directionHits.length * 8) + Math.min(8, numericEvidence * 2)));
  return { document, score, keywordHits, directionHits, numericEvidence };
}

export function localMatch(job, data) {
  const jobText = normalizeText(`${job.title}\n${job.company}\n${job.location}\n${job.metadata || ""}\n${job.description}`);
  const jobKeywords = extractKeywords(jobText);
  const hard = evaluateHardRules(job, data.rules);
  const resumes = data.resumes
    .map(doc => documentScore(doc, job, jobKeywords, data.rules.directions))
    .sort((a, b) => b.score - a.score);
  const experiences = data.experiences
    .map(doc => documentScore(doc, job, jobKeywords, data.rules.directions))
    .sort((a, b) => b.score - a.score);
  const bestResume = resumes[0] || null;
  const bestExperiences = experiences.slice(0, 3);
  const resumeScore = bestResume?.score || 0;
  const experienceScore = bestExperiences[0]?.score || 0;
  const evidenceScore = bestResume ? Math.round(resumeScore * .75 + experienceScore * .25) : 0;
  const keywordHits = bestResume?.keywordHits.length || 0;
  let localLevel = "较低";
  let localTone = "low";
  if (hard.status === "reject") {
    localLevel = "有冲突";
    localTone = "reject";
  } else if (evidenceScore >= 70 && keywordHits >= 3) {
    localLevel = "较高";
    localTone = "high";
  } else if (evidenceScore >= 52 || keywordHits >= 2) {
    localLevel = "中等";
    localTone = "medium";
  }
  const hardNote = hard.status === "review" ? "，但有条件需要确认" : hard.status === "reject" ? "，且存在明确硬性冲突" : "";
  const localReason = bestResume
    ? `简历命中 ${keywordHits} 项岗位能力${hardNote}`
    : `尚未上传简历${hardNote}`;
  return {
    score: null,
    verdict: "本地匹配度",
    localLevel,
    localTone,
    localReason,
    preliminary: true,
    hard,
    jobKeywords,
    bestResume,
    bestExperiences
  };
}

function paragraphs(text) {
  return normalizeText(text).split(/\n+|(?<=[。！？；])/).map(x => x.trim()).filter(x => x.length >= 8);
}

export function compactRelevantText(text, keywords, limit) {
  const parts = paragraphs(text);
  const scored = parts.map((part, index) => {
    const hits = keywords.filter(keyword => textContainsKeyword(part, keyword)).length;
    const numbers = (part.match(/\d+(?:\.\d+)?%|\d+[万千百]?\+?/g) || []).length;
    const headings = /职责|要求|项目|成果|经历|技能/.test(part) ? 1 : 0;
    return { part, index, score: hits * 5 + numbers * 2 + headings };
  });
  const relevant = scored.filter(item => item.score > 0);
  const chosen = (relevant.length ? relevant : scored).sort((a, b) => b.score - a.score || a.index - b.index);
  const keep = [];
  let size = 0;
  for (const item of chosen) {
    if (size + item.part.length + 1 > limit) continue;
    keep.push(item);
    size += item.part.length + 1;
    if (size >= limit * .9) break;
  }
  return keep.sort((a, b) => a.index - b.index).map(x => x.part).join("\n").slice(0, limit);
}

export async function hashText(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function makeCacheSignature(job, data) {
  const libraryVersion = [...data.resumes, ...data.experiences].map(x => `${x.id}:${x.updatedAt}`).join("|");
  return JSON.stringify({
    schemaVersion: 3,
    job: `${job.id}|${job.url}|${job.title}|${job.company}|${job.metadata}|${job.description}|${JSON.stringify(job.companyProfile || {})}`,
    rules: data.rules,
    libraryVersion,
    profileVersion: `${data.candidateProfile?.fingerprint}|${data.candidateProfile?.updatedAt}|${data.candidateProfile?.confirmed}`,
    provider: normalizeProvider(data.ai.provider),
    model: getActiveModel(data)
  });
}

export function makeLocalGreeting(job, match) {
  const resume = match.bestResume?.document;
  const experience = match.bestExperiences[0]?.document;
  const strengths = [...new Set([...(match.bestResume?.keywordHits || []), ...(match.bestExperiences[0]?.keywordHits || [])])].slice(0, 2);
  const role = job.title || "该岗位";
  const evidence = experience?.name ? `我在“${experience.name}”中积累了${strengths.join("、") || "相关项目"}经验` : `我的经历与岗位需要的${strengths.join("、") || "相关能力"}较为匹配`;
  return `您好，我正在关注贵司的${role}。${evidence}，并已准备${resume?.name ? `“${resume.name}”` : "对应方向简历"}。希望有机会进一步沟通，谢谢！`;
}
