(() => {
  const CARD_SELECTORS = [
    ".job-card-wrapper",
    ".job-card-box",
    ".job-list-box li",
    "[class*='job-card']",
    "[class*='job-list'] li"
  ];
  const DETAIL_SELECTORS = [
    ".job-detail-box",
    ".job-detail-container",
    ".job-detail-content",
    ".job-detail",
    ".job-detail-section",
    ".job-sec-text",
    ".detail-content",
    "[class*='job-detail']"
  ];
  const ANCHORS = ["职位描述", "岗位职责", "工作职责", "任职要求", "岗位要求", "招聘条件"];
  let lastClickedCard = null;
  let previousSignature = "";
  let notifyTimer = 0;

  const clean = value => String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  function isVisible(node) {
    if (!(node instanceof Element)) return false;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 2 && rect.height > 2;
  }

  function nodeText(node, max = 16000) {
    return clean(node?.innerText || node?.textContent).slice(0, max);
  }

  function firstScopedText(root, selectors, max = 300) {
    if (!root) return "";
    for (const selector of selectors) {
      for (const node of root.querySelectorAll(selector)) {
        if (!isVisible(node)) continue;
        const text = nodeText(node, max);
        if (text) return text;
      }
    }
    return "";
  }

  function activeCard() {
    if (lastClickedCard?.isConnected && isVisible(lastClickedCard)) return lastClickedCard;
    const activeSelectors = [
      ".job-card-wrapper.active",
      ".job-card-wrapper.selected",
      ".job-card-box.active",
      ".job-card-box.selected",
      ".job-list-box li.active",
      "[class*='job-card'][class*='active']",
      "[class*='job-card'][class*='selected']",
      "[aria-selected='true']"
    ];
    for (const selector of activeSelectors) {
      const node = [...document.querySelectorAll(selector)].find(isVisible);
      if (node) return node;
    }
    return null;
  }

  function detailNode() {
    const candidates = [];
    const seen = new Set();
    for (const selector of DETAIL_SELECTORS) {
      for (const node of document.querySelectorAll(selector)) {
        if (seen.has(node) || !isVisible(node)) continue;
        seen.add(node);
        const text = nodeText(node);
        const anchorHits = ANCHORS.filter(anchor => text.includes(anchor)).length;
        if (text.length < 220 || (!anchorHits && text.length < 500)) continue;
        candidates.push({ node, text, score: anchorHits * 10000 + Math.min(text.length, 12000) });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.node || null;
  }

  function detailContainer(descriptionNode) {
    if (!descriptionNode) return null;
    const titleSelector = "h1,h2,[class*='job-name'],[class*='job-title'],[class*='position-name']";
    let node = descriptionNode;
    for (let depth = 0; node && depth < 7; depth++, node = node.parentElement) {
      const text = nodeText(node, 30000);
      const hasUsefulTitle = [...node.querySelectorAll(titleSelector)].some(candidate => {
        const value = nodeText(candidate, 120);
        return isVisible(candidate) && value.length >= 2 && value.length <= 90 && !ANCHORS.includes(value);
      });
      if (hasUsefulTitle && text.length < 30000) return node;
    }
    return descriptionNode.closest(".job-detail-box,.job-detail-container,.job-box") || descriptionNode.parentElement || descriptionNode;
  }

  function titleFrom(root, card) {
    const selectors = ["h1", "h2", "[class*='job-title']", "[class*='position-name']", ".job-name", "[class*='job-name']"];
    const genericHeading = /^(职位描述|岗位职责|工作职责|任职要求|岗位要求|招聘条件|公司介绍|工商信息|工作地址|职位详情)[：:]?$/;
    const recruiterName = /(?:先生|女士|招聘者|招聘专员|人事|HR)$/i;
    const cardTitle = firstScopedText(card, [".job-name", ".job-title", "[class*='job-name']", "[class*='job-title']", "[class*='position-name']", "h3"], 120)
      .split("\n")[0].trim();
    if (cardTitle && cardTitle.length <= 90 && !genericHeading.test(cardTitle)) return cardTitle;
    const candidates = [];
    if (root) {
      for (const selector of selectors) {
        for (const node of root.querySelectorAll(selector)) {
          if (!isVisible(node)) continue;
          const text = nodeText(node, 120).split("\n")[0].trim();
          if (text.length < 2 || text.length > 90 || genericHeading.test(text) || recruiterName.test(text)) continue;
          const tagBonus = /H1|H2/.test(node.tagName) ? 20 : 0;
          const classBonus = /job|position/i.test(node.className || "") ? 12 : 0;
          candidates.push({ text, score: tagBonus + classBonus - Math.min(10, text.length / 20) });
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    if (candidates[0]) return candidates[0].text;
    return cardTitle || clean(document.title.split(/[-_|]/)[0]);
  }

  function cardCompanyFrom(card, title) {
    if (!card) return "";
    const direct = firstScopedText(card, [
      ".company-name", ".company-text .name", ".company-text h3", ".info-company h3",
      "[class*='company-name']", "[class*='company-text'] a", "[class*='company-info'] a"
    ], 160).split("\n")[0].trim();
    if (direct && direct !== title) return direct;
    const lines = nodeText(card, 1200).split("\n").map(clean).filter(Boolean);
    const invalid = /(?:\d+(?:-\d+)?K|\d+薪|经验不限|\d+-\d+年|本科|硕士|博士|大专|学历不限|应届|实习|猎头|急聘|居家办公|C端产品|B端产品|工具类|平台类)$/i;
    const cities = /^(?:北京|上海|广州|深圳|杭州|成都|南京|武汉|天津|苏州|西安|重庆|长沙|青岛|厦门|郑州|合肥|济南|福州|宁波)(?:[·\s]|$)/;
    const candidates = lines.filter(line => line !== title && line.length >= 2 && line.length <= 80 && !invalid.test(line) && !cities.test(line));
    return candidates.at(-1) || "";
  }

  function findCompanyBlock(company) {
    const selectors = [
      ".company-info-box", ".company-sider", ".sider-company", ".company-card", ".company-info",
      ".company-box", ".company-intro", ".company-desc", ".job-company",
      "[class*='company-info']", "[class*='company-card']", "[class*='company-detail']", "[class*='company-sider']",
      "[class*='company-intro']", "[class*='company-desc']", "[class*='company-profile']", "[class*='job-company']"
    ];
    const seen = new Set();
    const candidates = [];
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (seen.has(node) || !isVisible(node) || node.matches(CARD_SELECTORS.join(","))) continue;
        seen.add(node);
        const text = nodeText(node, 4000);
        if (text.length < 4 || text.length > 4000) continue;
        const factHits = (text.match(/公司介绍|企业类型|行业|规模|融资|上市|国企|央企|民营|外企|\d+(?:-\d+)?人/g) || []).length;
        const score = (company && text.includes(company) ? 40 : 0) + factHits * 12 - Math.max(0, text.length - 1600) / 100;
        if (score > 0) candidates.push({ text, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.text || "";
  }

  function companyBodyContext(company) {
    const text = nodeText(document.body, 60000);
    if (!text) return "";
    const anchors = [company, "公司介绍", "公司简介", "企业介绍", "工商信息", "公司规模", "企业类型"].filter(Boolean);
    const parts = [];
    for (const anchor of anchors) {
      let index = text.indexOf(anchor);
      let count = 0;
      while (index >= 0 && count < 2) {
        parts.push(text.slice(Math.max(0, index - 180), Math.min(text.length, index + 1500)));
        index = text.indexOf(anchor, index + anchor.length);
        count += 1;
      }
    }
    return [...new Set(parts)].join("\n").slice(0, 5000);
  }

  function companyProfile(company, root, card) {
    const sourceText = clean(`${findCompanyBlock(company)}\n${firstScopedText(root, ["[class*='company']"], 1600)}\n${companyBodyContext(company)}\n${nodeText(card, 800)}`).slice(0, 6000);
    if (!sourceText && !company) return null;
    const nature = sourceText.match(/(?:中央企业|央企|国有企业|国企|民营企业|民营|外商独资|外企|中外合资|合资企业|合资|股份制企业|事业单位|政府机关|非营利组织)/)?.[0] || "";
    const scale = sourceText.match(/(?:少于\s*)?\d{1,6}(?:-\d{1,6})?人|\d{1,6}人以上/)?.[0]?.replace(/\s/g, "") || "";
    const financing = sourceText.match(/(?:不需要融资|未融资|天使轮|Pre-A轮|A轮|B轮|C轮|D轮及以上|战略融资|已上市)/i)?.[0] || "";
    const industry = sourceText.match(/(?:移动互联网|互联网|网络游戏|游戏|人工智能|计算机软件|软件|电子商务|企业服务|在线教育|教育|金融|文化传媒|广告营销|消费品|汽车|物流|医疗健康|旅游|房地产|能源|通信|制造业|咨询服务|公共事业)/)?.[0] || "";
    let summary = "";
    const intro = sourceText.match(/(?:公司介绍|企业介绍)[：:]?\s*([\s\S]{20,600}?)(?=工商信息|企业信息|工作地址|职位招聘|$)/)?.[1];
    if (intro) summary = clean(intro).slice(0, 180);
    if (!summary && company && (industry || nature || scale || financing)) {
      const facts = [industry ? `所属${industry}行业` : "", nature ? `企业性质为${nature}` : "", scale ? `规模${scale}` : "", financing ? `融资阶段为${financing}` : ""].filter(Boolean);
      summary = `${company}，招聘页面显示${facts.join("，")}。`;
    }
    const hasFacts = Boolean(summary || nature || industry || scale || financing);
    return { summary, nature, industry, scale, financing, basis: hasFacts ? "BOSS页面" : "信息不足", sourceText: sourceText.slice(0, 1800) };
  }

  function usefulBodyText() {
    const text = clean(document.body?.innerText).slice(0, 60000);
    const starts = ANCHORS.map(anchor => text.indexOf(anchor)).filter(index => index >= 0);
    if (!starts.length) return "";
    const start = Math.min(...starts);
    return text.slice(Math.max(0, start - 350), Math.min(text.length, start + 16000));
  }

  function inferLocation(raw) {
    const value = clean(raw).slice(0, 400);
    const cities = ["北京", "上海", "广州", "深圳", "杭州", "成都", "南京", "武汉", "天津", "苏州", "西安", "重庆", "长沙", "青岛", "厦门", "郑州", "合肥", "济南", "福州", "宁波"];
    return cities.find(city => value.includes(city)) || value.split("\n")[0].slice(0, 60);
  }

  function extractJob() {
    const descriptionNode = detailNode();
    const root = detailContainer(descriptionNode);
    const card = activeCard();
    const description = nodeText(descriptionNode) || usefulBodyText();
    const title = titleFrom(root, card);
    const company = cardCompanyFrom(card, title)
      || firstScopedText(root, [".company-name", ".company-info .name", ".company-text h3", ".info-company h3", "[class*='company-name']", "[class*='company-info'] a"], 160).split("\n")[0].trim();
    const locationText = firstScopedText(root, [".job-address", "[class*='job-address']", "[class*='location']", ".job-primary p"], 300)
      || firstScopedText(card, [".job-area", "[class*='job-area']", "[class*='location']"], 160);
    const cardText = nodeText(card, 1200);
    const rootText = nodeText(root, 1800);
    const link = card?.querySelector("a[href]")?.href || root?.querySelector("a[href*='/job_detail/']")?.href || "";
    const identity = link || `${title}|${company}|${cardText.slice(0, 240)}`;
    return {
      id: `boss:${identity}`,
      platform: "boss",
      title,
      company,
      location: inferLocation(`${locationText}\n${cardText.slice(0, 400)}`),
      metadata: clean(`${cardText}\n${rootText.slice(0, 1000)}`).slice(0, 1800),
      description: clean(description).slice(0, 18000),
      companyProfile: companyProfile(company, root, card),
      url: location.href,
      capturedAt: new Date().toISOString()
    };
  }

  function signature(job) {
    return clean([
      job.id,
      job.title,
      job.company,
      job.location,
      job.metadata?.slice(0, 450),
      job.description?.slice(0, 900),
      job.description?.slice(-300),
      JSON.stringify(job.companyProfile || {})
    ].join("|"));
  }

  function detectChange() {
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
      const job = extractJob();
      const next = signature(job);
      if (!previousSignature) {
        previousSignature = next;
        return;
      }
      if (!next || next === previousSignature) return;
      previousSignature = next;
      chrome.runtime.sendMessage({ type: "ACTIVE_JOB_CHANGED", url: location.href, jobId: job.id }).catch(() => {});
    }, 650);
  }

  document.addEventListener("click", event => {
    for (const selector of CARD_SELECTORS) {
      const card = event.target.closest(selector);
      if (card) {
        lastClickedCard = card;
        detectChange();
        break;
      }
    }
  }, true);

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GET_CURRENT_JOB") {
      const job = extractJob();
      previousSignature = signature(job);
      sendResponse({ ok: true, job });
    }
  });

  new MutationObserver(detectChange).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  setTimeout(detectChange, 900);
})();
