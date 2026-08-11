import test from "node:test";
import assert from "node:assert/strict";
import { compactRelevantText, evaluateHardRules, findExperienceRequirement, localMatch } from "../core.js";

const rules = {
  locations: ["北京"],
  graduationYear: "2026",
  graduationPolicy: "flexible",
  degree: "本科",
  directions: ["运营", "产品"],
  companyTypes: ["互联网"],
  requiredKeywords: [],
  blockedKeywords: ["电话销售"],
  considerExperienceYears: 3,
  hardBlockExperienceYears: 5,
  missingHardRule: "review"
};

test("明确的异地会排除，但三年经验只进入弹性复核", () => {
  const result = evaluateHardRules({
    title: "用户运营",
    company: "示例公司",
    location: "上海",
    description: "岗位位于上海，要求3年以上用户运营经验。"
  }, rules);
  assert.equal(result.status, "reject");
  assert.ok(result.blockers.some(x => x.includes("岗位地点")));
  assert.ok(result.warnings.some(x => x.includes("可以考虑")));
});

test("北京校招岗位通过硬性条件", () => {
  const result = evaluateHardRules({
    title: "产品运营校招生",
    company: "示例公司",
    location: "北京",
    description: "面向2026届应届毕业生，本科及以上学历，负责产品运营与数据分析。"
  }, rules);
  assert.equal(result.status, "pass");
});

test("高于个人学历的明确要求会触发排除", () => {
  const result = evaluateHardRules({
    title: "策略分析校招生",
    company: "示例公司",
    location: "北京",
    description: "面向2026届毕业生，要求硕士及以上学历。"
  }, rules);
  assert.equal(result.status, "reject");
  assert.ok(result.blockers.some(x => x.includes("硕士")));
});

test("硕士优先不会被误判为硕士硬性要求", () => {
  const result = evaluateHardRules({
    title: "品牌运营校招生",
    company: "示例公司",
    location: "北京",
    description: "面向2026届毕业生，本科及以上学历，硕士优先。"
  }, rules);
  assert.equal(result.status, "pass");
});

test("一到三年经验和不同届别不会被弹性规则一刀切排除", () => {
  const result = evaluateHardRules({
    title: "产品运营",
    company: "示例公司",
    location: "北京",
    metadata: "1-3年 本科",
    description: "面向2025届，负责用户研究与产品迭代。"
  }, rules);
  assert.equal(result.status, "review");
  assert.equal(result.blockers.length, 0);
  assert.ok(result.warnings.some(x => x.includes("弹性届别")));
  assert.ok(result.warnings.some(x => x.includes("可以考虑")));
});

test("能识别长句中的五年以上领域经验并作为强冲突", () => {
  const requirement = findExperienceRequirement("要求5年以上 To B或To G云计算产品/解决方案规划咨询与架构设计经验，熟悉云服务。");
  assert.equal(requirement.min, 5);
  const result = evaluateHardRules({
    title: "算力产品运营专家",
    company: "示例公司",
    location: "北京",
    description: "本科及以上学历，要求5年以上 To B或To G云计算产品/解决方案规划咨询与架构设计经验。"
  }, rules);
  assert.equal(result.status, "reject");
  assert.ok(result.blockers.some(x => x.includes("5 年")));
});

test("五年经验如果明确写作优先项则复核而非直接排除", () => {
  const result = evaluateHardRules({
    title: "行业运营",
    company: "示例公司",
    location: "北京",
    description: "本科及以上学历，有5年以上相关行业经验优先。"
  }, rules);
  assert.equal(result.status, "review");
  assert.equal(result.blockers.length, 0);
});

test("从多份简历中选择关键词证据更强的版本", () => {
  const job = {
    title: "产品运营",
    company: "示例公司",
    location: "北京",
    description: "面向2026届应届生，负责用户研究、需求分析、产品迭代和数据分析。"
  };
  const result = localMatch(job, {
    rules,
    resumes: [
      { id: "r1", name: "品牌简历", type: "品牌", tags: ["品牌"], text: "品牌传播与内容策划", updatedAt: "1" },
      { id: "r2", name: "产品简历", type: "产品", tags: ["产品经理", "用户研究"], text: "完成用户调研、需求分析、PRD和产品迭代，使用SQL进行数据分析。", updatedAt: "1" }
    ],
    experiences: []
  });
  assert.equal(result.bestResume.document.id, "r2");
  assert.ok(result.bestResume.keywordHits.includes("用户研究"));
  assert.equal(result.score, null);
  assert.equal(result.verdict, "本地匹配度");
  assert.match(result.localLevel, /较高|中等/);
  assert.match(result.localReason, /简历命中/);
});

test("本地初筛只展示等级，明确硬性冲突仍优先提示", () => {
  const result = localMatch({
    title: "用户运营",
    company: "示例公司",
    location: "上海",
    description: "要求本科，负责用户运营和数据分析。"
  }, {
    rules,
    resumes: [{ id: "r1", name: "运营简历", type: "运营", tags: [], text: "用户运营、数据分析", updatedAt: "1" }],
    experiences: []
  });
  assert.equal(result.score, null);
  assert.equal(result.localLevel, "有冲突");
  assert.equal(result.localTone, "reject");
});

test("压缩资料时优先保留与岗位相关且含数字的句子", () => {
  const text = [
    "我喜欢阅读和旅行。",
    "在用户增长项目中完成用户分层，活动转化率提升18%。",
    "负责每周例会记录。",
    "通过SQL搭建数据看板并完成数据分析。"
  ].join("\n");
  const compact = compactRelevantText(text, ["用户运营", "数据分析"], 45);
  assert.match(compact, /18%|SQL/);
  assert.doesNotMatch(compact, /阅读和旅行/);
});
