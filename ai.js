import {
  AI_PROVIDERS,
  compactRelevantText,
  getActiveModel,
  getProviderApiKey,
  hashText,
  makeCacheSignature,
  normalizeProvider,
  normalizeText,
  saveData
} from "./core.js";

const LEVEL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "summary"],
  properties: {
    score: { type: "integer", minimum: 0, maximum: 100 },
    summary: { type: "string", maxLength: 100 }
  }
};

const JOB_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "recommendation", "overallScore", "confidence", "oneLineConclusion", "dimensions",
    "requirements", "matchedPoints", "gaps", "terms", "resumeChoice", "greetings", "companyOverview"
  ],
  properties: {
    recommendation: {
      type: "string",
      enum: ["建议投递", "可以尝试", "低成本试投", "谨慎投递", "不建议"]
    },
    overallScore: { type: "integer", minimum: 0, maximum: 100 },
    confidence: { type: "string", enum: ["高", "中", "低"] },
    oneLineConclusion: { type: "string", maxLength: 180 },
    dimensions: {
      type: "object",
      additionalProperties: false,
      required: ["eligibility", "functionalMatch", "domainMatch", "evidenceStrength", "growthPotential"],
      properties: {
        eligibility: LEVEL_SCHEMA,
        functionalMatch: LEVEL_SCHEMA,
        domainMatch: LEVEL_SCHEMA,
        evidenceStrength: LEVEL_SCHEMA,
        growthPotential: LEVEL_SCHEMA
      }
    },
    requirements: {
      type: "array",
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["requirement", "category", "importance", "status", "evidence", "impact"],
        properties: {
          requirement: { type: "string", maxLength: 90 },
          category: { type: "string", enum: ["硬性", "优先", "岗位语境"] },
          importance: { type: "string", enum: ["核心", "重要", "加分"] },
          status: { type: "string", enum: ["符合", "可迁移", "可学习", "明显缺口", "未知"] },
          evidence: { type: "string", maxLength: 150 },
          impact: { type: "string", maxLength: 90 }
        }
      }
    },
    matchedPoints: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["point", "evidence", "source"],
        properties: {
          point: { type: "string", maxLength: 70 },
          evidence: { type: "string", maxLength: 150 },
          source: { type: "string", maxLength: 70 }
        }
      }
    },
    gaps: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["gap", "type", "importance", "why", "action", "timeframe"],
        properties: {
          gap: { type: "string", maxLength: 80 },
          type: { type: "string", enum: ["可学习", "经验门槛", "学历专业", "信息未知"] },
          importance: { type: "string", enum: ["高", "中", "低"] },
          why: { type: "string", maxLength: 120 },
          action: { type: "string", maxLength: 150 },
          timeframe: { type: "string", maxLength: 50 }
        }
      }
    },
    terms: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["term", "contextMeaning", "confidence", "learningPriority"],
        properties: {
          term: { type: "string", maxLength: 35 },
          contextMeaning: { type: "string", maxLength: 180 },
          confidence: { type: "string", enum: ["高", "中", "低"] },
          learningPriority: { type: "string", enum: ["高", "中", "低"] }
        }
      }
    },
    resumeChoice: {
      type: "object",
      additionalProperties: false,
      required: ["name", "reason"],
      properties: {
        name: { type: "string", maxLength: 60 },
        reason: { type: "string", maxLength: 150 }
      }
    },
    greetings: {
      type: "array",
      minItems: 2,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "text"],
        properties: {
          label: { type: "string", maxLength: 12 },
          text: { type: "string", minLength: 45, maxLength: 220 }
        }
      }
    },
    companyOverview: {
      type: "object",
      additionalProperties: false,
      required: ["summary", "industry", "nature", "scale", "financing", "confidence", "basis"],
      properties: {
        summary: { type: "string", maxLength: 180 },
        industry: { type: "string", maxLength: 36 },
        nature: { type: "string", maxLength: 36 },
        scale: { type: "string", maxLength: 36 },
        financing: { type: "string", maxLength: 36 },
        confidence: { type: "string", enum: ["高", "中", "低"] },
        basis: { type: "string", enum: ["BOSS页面", "公开常识", "两者结合", "信息不足"] }
      }
    }
  }
};

const PROFILE_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "headline", "degree", "major", "graduationYear", "targetRoles", "strengths", "skills",
    "tools", "industries", "transferableCapabilities", "evidenceHighlights", "explicitGaps", "summary"
  ],
  properties: {
    headline: { type: "string", maxLength: 90 },
    degree: { type: "string", maxLength: 20 },
    major: { type: "string", maxLength: 40 },
    graduationYear: { type: "string", maxLength: 12 },
    targetRoles: { type: "array", maxItems: 8, items: { type: "string", maxLength: 24 } },
    strengths: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "level", "evidence", "sources"],
        properties: {
          name: { type: "string", maxLength: 36 },
          level: { type: "string", enum: ["强证据", "中等证据", "初步证据"] },
          evidence: { type: "array", maxItems: 3, items: { type: "string", maxLength: 100 } },
          sources: { type: "array", maxItems: 3, items: { type: "string", maxLength: 60 } }
        }
      }
    },
    skills: { type: "array", maxItems: 16, items: { type: "string", maxLength: 36 } },
    tools: { type: "array", maxItems: 12, items: { type: "string", maxLength: 30 } },
    industries: { type: "array", maxItems: 10, items: { type: "string", maxLength: 36 } },
    transferableCapabilities: { type: "array", maxItems: 10, items: { type: "string", maxLength: 60 } },
    evidenceHighlights: {
      type: "array",
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["claim", "evidence", "source"],
        properties: {
          claim: { type: "string", maxLength: 70 },
          evidence: { type: "string", maxLength: 150 },
          source: { type: "string", maxLength: 60 }
        }
      }
    },
    explicitGaps: { type: "array", maxItems: 10, items: { type: "string", maxLength: 80 } },
    summary: { type: "string", maxLength: 260 }
  }
};

function openAiResponseText(payload) {
  if (payload.output_text) return payload.output_text;
  for (const item of payload.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) return content.text;
    }
  }
  return "";
}

export function parseJsonText(text) {
  const clean = String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  if (!clean) throw new Error("返回内容为空");
  try {
    return JSON.parse(clean);
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(clean.slice(start, end + 1));
    throw new Error("返回内容不是有效 JSON");
  }
}

export function validateStructuredValue(value, schema, path = "$") {
  const errors = [];
  const fail = message => errors.push(`${path} ${message}`);
  if (schema.enum && !schema.enum.includes(value)) fail("不在允许值中");
  if (schema.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      fail("应为对象");
      return errors;
    }
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}.${key} 缺失`);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties || {}, key)) errors.push(`${path}.${key} 不应出现`);
      }
    }
    for (const [key, childSchema] of Object.entries(schema.properties || {})) {
      if (Object.hasOwn(value, key)) errors.push(...validateStructuredValue(value[key], childSchema, `${path}.${key}`));
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(value)) {
      fail("应为数组");
      return errors;
    }
    if (schema.minItems != null && value.length < schema.minItems) fail(`至少需要 ${schema.minItems} 项`);
    if (schema.maxItems != null && value.length > schema.maxItems) fail(`最多允许 ${schema.maxItems} 项`);
    value.forEach((item, index) => errors.push(...validateStructuredValue(item, schema.items || {}, `${path}[${index}]`)));
  } else if (schema.type === "string") {
    if (typeof value !== "string") fail("应为文字");
    else {
      if (schema.minLength != null && value.length < schema.minLength) fail(`长度不能少于 ${schema.minLength}`);
      if (schema.maxLength != null && value.length > schema.maxLength) fail(`长度不能超过 ${schema.maxLength}`);
    }
  } else if (schema.type === "integer") {
    if (!Number.isInteger(value)) fail("应为整数");
    else {
      if (schema.minimum != null && value < schema.minimum) fail(`不能小于 ${schema.minimum}`);
      if (schema.maximum != null && value > schema.maximum) fail(`不能大于 ${schema.maximum}`);
    }
  } else if (schema.type === "number" && typeof value !== "number") fail("应为数字");
  else if (schema.type === "boolean" && typeof value !== "boolean") fail("应为布尔值");
  return errors;
}

function providerUsage(provider, body) {
  if (provider === "deepseek") {
    return {
      inputTokens: body.usage?.prompt_tokens || 0,
      outputTokens: body.usage?.completion_tokens || 0,
      totalTokens: body.usage?.total_tokens || 0
    };
  }
  return {
    inputTokens: body.usage?.input_tokens || 0,
    outputTokens: body.usage?.output_tokens || 0,
    totalTokens: body.usage?.total_tokens || 0
  };
}

function addUsage(total, next) {
  total.inputTokens += next.inputTokens || 0;
  total.outputTokens += next.outputTokens || 0;
  total.totalTokens += next.totalTokens || 0;
}

function errorMessage(provider, status, body) {
  const label = AI_PROVIDERS[provider].label;
  if (status === 401 || status === 403) return `${label} API Key 无效或没有调用权限`;
  if (status === 402) return `${label} 账户余额不足，请先充值`;
  if (status === 429) return `${label} 请求过于频繁，请稍后重试`;
  return body.error?.message || `${label} 请求失败（${status}）`;
}

function deepSeekSystemPrompt(developer, schema, retryReason) {
  return [
    developer,
    "",
    "必须只输出一个合法的 JSON 对象，不要输出 Markdown、解释或代码围栏。",
    "表达务必精炼，避免重复，每个字段在满足要求的前提下尽量短。",
    "JSON 必须严格符合下面的 JSON Schema，所有 required 字段都要提供，不得增加额外字段：",
    JSON.stringify(schema),
    retryReason ? `上一次结果失败：${retryReason}。这次不要展开思考，压缩措辞并逐项检查 JSON 完整性后再输出。` : ""
  ].filter(Boolean).join("\n");
}

export function deepSeekOutputBudget(maxOutputTokens, attempt = 0, thinking = false) {
  const requested = Number(maxOutputTokens) || 6000;
  return attempt > 0
    ? Math.min(12000, Math.max(8000, requested * 2))
    : Math.min(12000, Math.max(thinking ? 8000 : 6000, requested));
}

function buildStructuredRequest({ provider, data, name, schema, developer, context, maxOutputTokens, attempt, retryReason }) {
  const model = getActiveModel(data);
  if (provider === "deepseek") {
    const thinking = attempt === 0 && data.ai.deepseekThinking === true;
    const outputBudget = deepSeekOutputBudget(maxOutputTokens, attempt, thinking);
    return {
      url: AI_PROVIDERS.deepseek.endpoint,
      model,
      payload: {
        model,
        messages: [
          { role: "system", content: deepSeekSystemPrompt(developer, schema, retryReason) },
          { role: "user", content: `请根据下面输入生成 JSON：\n${JSON.stringify(context)}` }
        ],
        response_format: { type: "json_object" },
        thinking: { type: thinking ? "enabled" : "disabled" },
        ...(thinking ? { reasoning_effort: "high" } : {}),
        max_tokens: outputBudget,
        stream: false
      }
    };
  }
  return {
    url: AI_PROVIDERS.openai.endpoint,
    model,
    payload: {
      model,
      input: [
        { role: "developer", content: developer },
        { role: "user", content: JSON.stringify(context) }
      ],
      reasoning: { effort: data.ai.reasoningEffort || "none" },
      text: {
        verbosity: "low",
        format: { type: "json_schema", name, strict: true, schema }
      },
      max_output_tokens: maxOutputTokens,
      store: false,
      safety_identifier: data.installationId
    }
  };
}

export function deepSeekIssue(body, output, parseError) {
  const choice = body.choices?.[0] || {};
  const finishReason = choice.finish_reason || "unknown";
  const reasoningLength = String(choice.message?.reasoning_content || "").length;
  if (finishReason === "length") return "输出达到 token 上限，JSON 被截断";
  if (!output && reasoningLength) return "思考内容占用了输出额度，未生成最终 JSON";
  if (!output && finishReason === "content_filter") return "最终内容被服务商过滤";
  if (!output && finishReason === "insufficient_system_resource") return "DeepSeek 推理资源临时不足";
  if (!output) return "DeepSeek 返回了空的最终内容";
  return `JSON 不完整或格式错误（${parseError}）`;
}

async function postProvider(provider, apiKey, request) {
  const response = await fetch(request.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify(request.payload)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorMessage(provider, response.status, body));
  return body;
}

async function callStructured({ data, name, schema, developer, context, maxOutputTokens }) {
  const provider = normalizeProvider(data.ai.provider);
  const apiKey = await getProviderApiKey(provider);
  if (!apiKey) throw new Error(`请先在资料库的“AI 与隐私”中填写 ${AI_PROVIDERS[provider].label} API Key`);
  const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let lastIssue = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const request = buildStructuredRequest({
      provider, data, name, schema, developer, context, maxOutputTokens, attempt, retryReason: lastIssue
    });
    const body = await postProvider(provider, apiKey, request);
    addUsage(usage, providerUsage(provider, body));
    const output = provider === "deepseek"
      ? body.choices?.[0]?.message?.content || ""
      : openAiResponseText(body);
    try {
      const value = parseJsonText(output);
      const errors = validateStructuredValue(value, schema);
      if (errors.length) throw new Error(errors.slice(0, 3).join("；"));
      return { value, usage, provider, model: request.model, retried: attempt > 0 };
    } catch (error) {
      lastIssue = provider === "deepseek" ? deepSeekIssue(body, output, error.message) : error.message;
    }
  }
  throw new Error(`${AI_PROVIDERS[provider].label} 连续两次未返回完整结果：${lastIssue}。请稍后重试，或在“AI 与隐私”中改用其他模型。`);
}

export async function testAiConnection(data) {
  const provider = normalizeProvider(data.ai.provider);
  const apiKey = await getProviderApiKey(provider);
  const label = AI_PROVIDERS[provider].label;
  if (!apiKey) throw new Error(`请先填写 ${label} API Key`);
  const model = getActiveModel(data);
  const request = provider === "deepseek"
    ? {
        url: AI_PROVIDERS.deepseek.endpoint,
        payload: {
          model,
          messages: [
            { role: "system", content: "只输出合法 JSON，不要输出其他内容。JSON 示例：{\"ok\":true}" },
            { role: "user", content: "请输出 JSON，表示连接成功。" }
          ],
          response_format: { type: "json_object" },
          thinking: { type: "disabled" },
          max_tokens: 128,
          stream: false
        }
      }
    : {
        url: AI_PROVIDERS.openai.endpoint,
        payload: {
          model,
          input: "Reply with OK.",
          reasoning: { effort: "none" },
          max_output_tokens: 16,
          store: false
        }
      };
  const body = await postProvider(provider, apiKey, request);
  const output = provider === "deepseek" ? body.choices?.[0]?.message?.content : openAiResponseText(body);
  if (!String(output || "").trim()) throw new Error(`${label} 已响应，但没有返回可读取内容`);
  if (provider === "deepseek") {
    try {
      parseJsonText(output);
    } catch {
      throw new Error("DeepSeek 已连接，但 JSON 输出异常，请稍后再试");
    }
  }
  return { provider, label, model, usage: providerUsage(provider, body) };
}

function conciseHardChecks(checks) {
  return checks.map(item => `${item.name}:${item.status}:${item.detail}`).join("；");
}

function documentFingerprint(data) {
  return [...data.resumes, ...data.experiences]
    .map(item => `${item.id}:${item.updatedAt}:${item.text?.length || 0}`)
    .sort()
    .join("|");
}

function fitDocuments(documents, totalLimit, perDocumentLimit) {
  let remaining = totalLimit;
  const selected = [];
  for (const document of documents) {
    if (remaining < 300) break;
    const limit = Math.min(perDocumentLimit, remaining);
    const text = normalizeText(document.text).slice(0, limit);
    if (!text) continue;
    selected.push({ name: document.name, type: document.type, tags: document.tags || [], text });
    remaining -= text.length;
  }
  return selected;
}

export async function generateCandidateProfile(data, { force = false } = {}) {
  if (!data.resumes.length) throw new Error("请先上传至少一份简历");
  const fingerprint = await hashText(documentFingerprint(data));
  if (!force && data.candidateProfile?.fingerprint === fingerprint && data.candidateProfile?.headline) {
    return { profile: data.candidateProfile, cached: true, usage: { totalTokens: 0 } };
  }
  const resumes = fitDocuments(data.resumes, 10000, 4500);
  const experiences = fitDocuments(data.experiences, 12000, 3500);
  const declaredNotes = data.candidateProfile?.explicitGaps || [];
  const developer = [
    "你是中国求职场景的候选人能力画像分析师。只依据候选人材料和本人声明提取事实。",
    "关键词出现不等于具备能力；能力必须附具体证据与来源。职责描述不能自动当作成果。",
    "必须区分“材料没有证据”和“候选人明确表示不会/没有经历”。不要把材料未提及的内容写成确定缺口。",
    "画像用于后续重复匹配岗位，应短、稳定、可核对，不写求职建议，不夸大。"
  ].join("\n");
  const result = await callStructured({
    data,
    name: "candidate_capability_profile",
    schema: PROFILE_OUTPUT_SCHEMA,
    developer,
    context: {
      declaredNotes,
      preferredDirections: data.rules.directions,
      educationSettings: {
        degree: data.rules.degree,
        graduationYear: data.rules.graduationYear
      },
      resumes,
      experiences
    },
    maxOutputTokens: Math.max(1800, Number(data.ai.maxOutputTokens) || 2200)
  });
  const profile = {
    ...data.candidateProfile,
    ...result.value,
    explicitGaps: [...new Set([...(result.value.explicitGaps || []), ...declaredNotes])],
    confirmed: false,
    fingerprint,
    updatedAt: new Date().toISOString()
  };
  data.candidateProfile = profile;
  await saveData(data);
  return { profile, cached: false, usage: result.usage };
}

export async function analyzeWithAI(job, local, data, { force = false } = {}) {
  const signature = await hashText(makeCacheSignature(job, data));
  const cached = data.analysisCache[signature];
  if (cached && !force) return { ...cached, cached: true };
  if (!local.bestResume) throw new Error("请先上传至少一份简历");

  const keywords = local.jobKeywords;
  const jd = compactRelevantText(
    `${job.title}\n${job.company}\n${job.location}\n${job.metadata || ""}\n${job.description}`,
    keywords,
    Number(data.ai.maxJdChars) || 4200
  );
  const resume = local.bestResume.document;
  const resumeText = compactRelevantText(resume.text, keywords, Number(data.ai.maxResumeChars) || 2200);
  const experienceBudget = Number(data.ai.maxExperienceChars) || 1800;
  const selectedExperiences = local.bestExperiences.slice(0, 3).map((item, index, list) => ({
    name: item.document.name,
    text: compactRelevantText(item.document.text, keywords, Math.floor(experienceBudget / Math.max(1, list.length)))
  }));

  const developer = [
    "你是面向中国应届生招聘的证据型岗位匹配分析师。只依据输入事实，不补写、不猜测、不把岗位职责当成候选人经历。",
    "逐条拆解岗位要求，区分硬性要求、优先项和岗位语境。普通关键词重合不能作为高分证据，必须核对候选人做过什么、做到什么程度。",
    "届别采用弹性判断：除非岗位明确“仅限/只招”其他届别，否则届别不同不是自动否决。",
    "经验采用弹性判断：0-3年可以考虑但需证据；3-5年属于跨级尝试；明确5年以上通常是强门槛。若写的是“优先”而非必须，不直接否决。",
    "专业“优先”不是硬门槛。对算力、云计算、大模型、风控等领域经验必须核实具体证据，不能由“产品运营/数据分析”等通用词推断。",
    "识别 JD 中候选人可能不熟悉的术语，例如 VVR、漏放率、误杀率；只解释该 JD 语境下可能的含义。不确定时将置信度标低，禁止装作确定。",
    "差距要区分可短期学习、需要真实工作经验、学历专业限制和信息未知，并给出务实行动。分数表示是否值得投入投递时间，不衡量个人价值。",
    "同时生成简短公司速览：优先采用输入中的 BOSS 页面公司信息；页面不足时可基于广为人知的公开常识谨慎补充。无法确认的字段必须留空，禁止虚构精确规模、融资轮次或企业性质，并如实标注 basis 和 confidence。",
    "问候语自然、具体、克制，不写虚假成果，不掩盖明显硬伤，不承诺未提供的到岗时间。"
  ].join("\n");
  const context = {
    candidateProfile: data.candidateProfile,
    job: {
      title: job.title,
      company: job.company,
      companyProfile: job.companyProfile,
      location: job.location,
      metadata: job.metadata,
      description: jd
    },
    localPreScreen: {
      status: local.hard.status,
      checks: conciseHardChecks(local.hard.checks)
    },
    selectedResume: { name: resume.name, tags: resume.tags || [], text: resumeText },
    relevantExperiences: selectedExperiences,
    detectedGeneralKeywords: keywords
  };
  const response = await callStructured({
    data,
    name: "evidence_based_job_match_v3",
    schema: JOB_OUTPUT_SCHEMA,
    developer,
    context,
    maxOutputTokens: Number(data.ai.maxOutputTokens) || 2200
  });
  const result = {
    analysis: response.value,
    usage: response.usage,
    createdAt: new Date().toISOString(),
    provider: response.provider,
    model: response.model,
    retried: response.retried,
    cached: false
  };
  data.analysisCache[signature] = result;
  const entries = Object.entries(data.analysisCache)
    .sort((a, b) => new Date(b[1].createdAt) - new Date(a[1].createdAt));
  data.analysisCache = Object.fromEntries(entries.slice(0, 50));
  await saveData(data);
  return result;
}
