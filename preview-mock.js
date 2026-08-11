(() => {
  if (globalThis.chrome?.storage?.local) return;
  const stores = { local: {
    jobRadarDataV1: {
      version: 4,
      resumes: [{ id: "preview-resume", name: "产品运营简历", type: "产品运营", tags: ["用户运营", "产品运营", "数据分析"], text: "负责用户研究、活动运营和产品迭代，使用 Excel 完成数据分析，推进跨部门项目落地。", updatedAt: "2026-08-10" }],
      experiences: [{ id: "preview-experience", name: "用户增长项目", type: "项目", tags: ["活动运营"], text: "策划用户活动并复盘数据，推动内容和产品协作。", updatedAt: "2026-08-10" }],
      candidateProfile: {
        headline: "具备用户研究、活动策划与数据复盘经验的运营方向应届生",
        confirmed: true,
        fingerprint: "preview",
        updatedAt: "2026-08-11"
      }
    }
  }, session: { "jobRadarApiKey:deepseek": "preview-enabled" } };
  const listeners = [];
  const area = name => ({
    async get(key) {
      if (key == null) return { ...stores[name] };
      if (typeof key === "string") return { [key]: stores[name][key] };
      const keys = Array.isArray(key) ? key : Object.keys(key);
      return Object.fromEntries(keys.map(item => [item, stores[name][item]]));
    },
    async set(values) {
      const changes = {};
      for (const [key, value] of Object.entries(values)) {
        changes[key] = { oldValue: stores[name][key], newValue: value };
        stores[name][key] = value;
      }
      listeners.forEach(listener => listener(changes, name));
    },
    async remove(key) {
      for (const item of Array.isArray(key) ? key : [key]) delete stores[name][item];
    },
    async clear() { stores[name] = {}; }
  });
  const chromeApi = globalThis.chrome || {};
  chromeApi.storage = {
      local: area("local"),
      session: area("session"),
      onChanged: { addListener(listener) { listeners.push(listener); } }
    };
  chromeApi.runtime = {
      getURL(path) { return new URL(path, location.href).href; },
      openOptionsPage() { location.href = "library.html"; },
      onMessage: { addListener() {} }
    };
  chromeApi.tabs = {
      async query() { return [{ id: 1 }]; },
      async sendMessage() {
        return { ok: true, job: {
          platform: "boss",
          title: "产品运营（2026届校招）",
          company: "示例互联网公司",
          location: "北京",
          companyProfile: {
            summary: "一家面向消费者提供数字内容与在线服务的互联网企业。",
            industry: "互联网",
            nature: "民营企业",
            scale: "1000-9999人",
            financing: "已上市"
          },
          description: "面向2026届应届毕业生。负责用户研究、活动运营、产品迭代和数据分析；能够使用SQL或Excel，具备跨部门协作和项目推进能力。根据业务目标制定运营方案，跟踪用户活跃、留存与转化表现，定期复盘并提出改进建议。",
          url: "https://www.zhipin.com/job/sample"
        } };
      }
    };
  globalThis.chrome = chromeApi;
})();
