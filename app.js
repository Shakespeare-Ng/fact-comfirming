(function () {
  const TABS = [
    { id: 'archive', view: 'view-archive' },
    { id: 'check', view: 'view-check' },
    { id: 'subscriptions', view: 'view-subscriptions' },
  ];

  // 模拟数据：观点与结论
  /** @type {Array<{id:string,title:string,category:string,label:'真实'|'部分真实'|'虚假'|'无法证伪', confidence:number, updatedAt:string, tags:string[]}>} */
  const MOCK_CLAIMS = [
    { id: 'c1', title: '每天喝柠檬水能治疗感冒？', category: '健康', label: '部分真实', confidence: 74, updatedAt: '2025-08-12', tags: ['健康','营养'] },
    { id: 'c2', title: '手机辐射会导致脱发。', category: '科技', label: '虚假', confidence: 88, updatedAt: '2025-07-30', tags: ['科技','辟谣'] },
    { id: 'c3', title: '喝咖啡会阻碍长个子。', category: '健康', label: '虚假', confidence: 81, updatedAt: '2025-07-21', tags: ['健康'] },
    { id: 'c4', title: '深夜吃东西更容易长胖。', category: '健康', label: '部分真实', confidence: 62, updatedAt: '2025-06-15', tags: ['健康','生活'] },
    { id: 'c5', title: '台风将直扑本市，囤水囤粮。', category: '社会', label: '无法证伪', confidence: 40, updatedAt: '2025-08-20', tags: ['应急','天气'] },
    { id: 'c6', title: '某明星已被警方逮捕。', category: '娱乐', label: '虚假', confidence: 90, updatedAt: '2025-08-18', tags: ['娱乐'] },
    { id: 'c7', title: '适量喝茶有助于降低心血管风险。', category: '健康', label: '真实', confidence: 68, updatedAt: '2025-05-10', tags: ['健康','研究'] },
  ];

  const HOT_CATEGORIES = ['健康','科技','社会','娱乐','教育','经济','公共政策'];

  // 本地存储键
  const LS_KEYS = {
    SUBSCRIPTIONS: 'cgjj.subscriptions'
  };

  function $(id) { return document.getElementById(id); }

  function switchTab(nextId) {
    for (const { id, view } of TABS) {
      const tabEl = $(`tab-${id}`);
      const viewEl = $(view);
      const isActive = id === nextId;
      tabEl.classList.toggle('active', isActive);
      tabEl.setAttribute('aria-selected', String(isActive));
      viewEl.classList.toggle('active', isActive);
    }
  }

  function labelToBadgeClass(label) {
    switch (label) {
      case '真实': return 'success';
      case '部分真实': return 'warning';
      case '虚假': return 'danger';
      default: return 'neutral';
    }
  }

  function renderChips() {
    const wrap = $('hotChips');
    wrap.innerHTML = '';
    HOT_CATEGORIES.forEach(cat => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = cat;
      b.addEventListener('click', () => {
        document.querySelectorAll('.chip').forEach(x=>x.classList.remove('active'));
        b.classList.add('active');
        renderClaims(MOCK_CLAIMS.filter(c => c.category === cat));
      });
      wrap.appendChild(b);
    });
  }

  function renderClaims(list) {
    const mount = $('claimList');
    mount.innerHTML = '';
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'empty-tip';
      p.textContent = '未找到相关观点。试试其它关键词或分类。';
      mount.appendChild(p);
      return;
    }
    list.forEach(item => {
      const card = document.createElement('article');
      card.className = 'card';
      card.innerHTML = `
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(item.title)}</h3>
          <span class="badge ${labelToBadgeClass(item.label)}">${item.label} · 置信度 ${item.confidence}</span>
        </div>
        <div class="meta">
          <span>分类：${item.category}</span>
          <span>更新时间：${item.updatedAt}</span>
          <span>标签：${item.tags.join(' / ')}</span>
        </div>
        <div class="actions">
          <button class="btn" data-action="follow" data-id="${item.id}">关注</button>
          <button class="btn" data-action="share" data-id="${item.id}">分享</button>
        </div>
      `;
      mount.appendChild(card);
    });

    // 绑定卡片按钮事件
    mount.querySelectorAll('button[data-action="follow"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const claim = MOCK_CLAIMS.find(x => x.id === id);
        if (claim) {
          upsertSubscription(claim);
          renderSubscriptions();
          btn.textContent = '已关注';
          btn.disabled = true;
        }
      });
    });
    mount.querySelectorAll('button[data-action="share"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const claim = MOCK_CLAIMS.find(x => x.id === id);
        const text = `【查个究竟】${claim.title}｜结论：${claim.label}（置信度${claim.confidence}）`;
        if (navigator.share) {
          try { await navigator.share({ title: '查个究竟', text }); } catch {}
        } else {
          await navigator.clipboard.writeText(text);
          btn.textContent = '已复制';
          setTimeout(()=>btn.textContent='分享', 1200);
        }
      });
    });
  }

  function onSearch() {
    const q = $('searchInput').value.trim();
    const base = document.querySelector('.chip.active')?.textContent;
    let list = [...MOCK_CLAIMS];
    if (base) list = list.filter(c => c.category === base);
    if (q) {
      const s = q.toLowerCase();
      list = list.filter(c => c.title.toLowerCase().includes(s));
    }
    renderClaims(list);

    // 触发线上模型服务进行事实核查
    if (q) {
      callOnlineModel(q).catch(err => {
        const box = $('aiResult');
        box.hidden = false;
        box.innerHTML = `<div class="meta">AI 查询失败：${escapeHtml(String(err))}</div>`;
      });
    }
  }

  function onSubmitForm(ev) {
    ev.preventDefault();
    const payload = $('payload').value.trim();
    if (!payload) return;
    const category = $('category').value;
    const anonymous = $('anonymous').checked;
    const follow = $('follow').checked;
    const allowPublic = $('public').checked;

    const id = `s_${Date.now()}`;
    const feedback = {
      id,
      label: '初步判断',
      confidence: Math.floor(50 + Math.random()*20),
      needReview: Math.random() > 0.5,
      eta: `${30 + Math.floor(Math.random()*40)} 分钟`,
    };

    const box = $('submitFeedback');
    box.hidden = false;
    box.innerHTML = `
      <div><strong>已接收：</strong>${escapeHtml(payload).slice(0,180)}${payload.length>180?'…':''}</div>
      <div>分类：${category}｜匿名：${anonymous?'是':'否'}｜公开：${allowPublic?'是':'否'}</div>
      <div>AI 初判：${feedback.label}（置信度 ${feedback.confidence}）</div>
      <div>${feedback.needReview ? '已进入核查队列' : '预计很快给出结论'}，预计完成：${feedback.eta}</div>
    `;

    if (follow) {
      const pseudoClaim = {
        id: id,
        title: payload.slice(0, 30) + (payload.length>30?'…':''),
        category,
        label: '无法证伪',
        confidence: feedback.confidence,
        updatedAt: new Date().toISOString().slice(0,10),
        tags: ['用户提交']
      };
      upsertSubscription(pseudoClaim);
      renderSubscriptions();
    }

    $('submitForm').reset();
  }

  function getSubscriptions() {
    try {
      const raw = localStorage.getItem(LS_KEYS.SUBSCRIPTIONS);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  function saveSubscriptions(list) {
    try { localStorage.setItem(LS_KEYS.SUBSCRIPTIONS, JSON.stringify(list)); } catch {}
  }

  function upsertSubscription(claim) {
    const list = getSubscriptions();
    if (!list.find(x => x.id === claim.id)) {
      list.unshift(claim);
      saveSubscriptions(list);
    }
  }

  function removeSubscription(id) {
    const list = getSubscriptions().filter(x => x.id !== id);
    saveSubscriptions(list);
  }

  function renderSubscriptions() {
    const mount = $('subsList');
    const list = getSubscriptions();
    mount.innerHTML = '';
    if (!list.length) {
      mount.classList.add('empty-tip');
      mount.innerHTML = '<p>还没有订阅内容。去“观点档案馆”关注你感兴趣的观点吧。</p>';
      return;
    }
    mount.classList.remove('empty-tip');
    list.forEach(item => {
      const card = document.createElement('article');
      card.className = 'card';
      card.innerHTML = `
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(item.title)}</h3>
          <span class="badge ${labelToBadgeClass(item.label)}">${item.label} · 置信度 ${item.confidence}</span>
        </div>
        <div class="meta">
          <span>分类：${item.category}</span>
          <span>关注于：${new Date().toISOString().slice(0,10)}</span>
        </div>
        <div class="actions">
          <button class="btn" data-action="unfollow" data-id="${item.id}">取消关注</button>
        </div>
      `;
      mount.appendChild(card);
    });
    mount.querySelectorAll('button[data-action="unfollow"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        removeSubscription(id);
        renderSubscriptions();
      });
    });
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function bindEvents() {
    // tabs
    for (const { id } of TABS) {
      $(`tab-${id}`).addEventListener('click', () => switchTab(id));
    }
    // search
    $('searchBtn').addEventListener('click', onSearch);
    $('searchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') onSearch();
    });
    // submit
    $('submitForm').addEventListener('submit', onSubmitForm);
    // digest
    $('digestNow').addEventListener('click', () => {
      const subs = getSubscriptions();
      const count = subs.length;
      if (!count) return alert('暂无订阅可汇总');
      alert(`今日摘要：${count} 条关注项暂无重要变更。`);
    });
  }

  /**
   * 仅调用线上 API，不允许任何本地端口/非 HTTPS
   * @param {string} query
   */
  async function callOnlineModel(query) {
    const apiKey = '059beb08-0008-4152-bd42-b9a08dafa0f0';
    const baseUrl = 'https://ark.cn-beijing.volces.com/api/v3';

    if (!/^https:\/\//i.test(baseUrl)) {
      throw new Error('禁止使用非 HTTPS 或本地地址');
    }
    if (/localhost|127\.0\.0\.1|^http:\/\//i.test(baseUrl)) {
      throw new Error('检测到本地或非 HTTPS 地址，已中止');
    }

    const url = `${baseUrl}/chat/completions`;

    const body = {
      model: 'doubao-1-5-pro-32k-250115',
      messages: [
        { role: 'system', content: '你是人工智能助手，擅长事实核查，请基于公开可信来源给出简洁判断，并标注置信度与参考要点。' },
        { role: 'user', content: query }
      ]
    };

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`HTTP ${resp.status}: ${text}`);
    }
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content || '（无返回内容）';

    const box = $('aiResult');
    box.hidden = false;
    box.innerHTML = `
      <div class="card-header">
        <h3 class="card-title">AI 事实核查结果</h3>
        <span class="badge neutral">线上 · Doubao</span>
      </div>
      <div class="meta"><span>查询：${escapeHtml(query)}</span></div>
      <div style="margin-top:8px; white-space:pre-wrap; line-height:1.6;">${escapeHtml(content)}</div>
    `;
  }

  // 初始化
  function init() {
    renderChips();
    renderClaims(MOCK_CLAIMS);
    renderSubscriptions();
    bindEvents();
  }

  document.addEventListener('DOMContentLoaded', init);
})();


