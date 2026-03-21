const statsGrid = document.querySelector('#statsGrid');
const taskList = document.querySelector('#taskList');
const eventList = document.querySelector('#eventList');
const candidateList = document.querySelector('#candidateList');
const notificationList = document.querySelector('#notificationList');
const taskForm = document.querySelector('#taskForm');
const notificationButton = document.querySelector('#notificationButton');
const streamStatus = document.querySelector('#streamStatus');
const emptyStateTemplate = document.querySelector('#emptyStateTemplate');

const sourceLabels = {
  'google-news-rss': 'Google News RSS',
  'duckduckgo-search': '网页搜索',
  'twitterapi.io': 'X / Twitter',
  'official-ai-news': '官方 AI Newsroom',
  'openai-newsroom': 'OpenAI Newsroom',
  'anthropic-newsroom': 'Anthropic Newsroom',
  'google-deepmind-news': 'Google DeepMind News',
};

const state = {
  tasks: [],
  events: [],
  candidates: [],
  notifications: [],
  stats: {
    activeTasks: 0,
    totalTasks: 0,
    totalEvents: 0,
    deliveredNotifications: 0,
  },
};

function renderEmpty(target, message = '当前没有数据。') {
  const node = emptyStateTemplate.content.firstElementChild.cloneNode(true);
  node.textContent = message;
  target.replaceChildren(node);
}

function createCard(className = 'item-card') {
  const element = document.createElement('article');
  element.className = className;
  return element;
}

function formatDate(value) {
  if (!value) {
    return '未执行';
  }

  return new Date(value).toLocaleString('zh-CN', {
    hour12: false,
  });
}

function showToast(title, message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<strong>${title}</strong><p>${message}</p>`;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4200);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || '请求失败');
  }

  return payload;
}

function renderStats() {
  const cards = [
    ['Active tasks', state.stats.activeTasks, '正在执行中的监控任务'],
    ['Total tasks', state.stats.totalTasks, '累计配置过的任务数'],
    ['New hotspots', state.stats.totalEvents, '最近入库的热点事件'],
    ['Delivered alerts', state.stats.deliveredNotifications, '已成功发送的通知'],
  ].map(([label, value, hint]) => {
    const card = createCard('glass-card stat-card');
    card.innerHTML = `<span class="section-kicker">${label}</span><strong>${value}</strong><span>${hint}</span>`;
    return card;
  });

  statsGrid.replaceChildren(...cards);
}

function renderTasks() {
  if (!state.tasks.length) {
    renderEmpty(taskList, '还没有监控任务。');
    return;
  }

  const cards = state.tasks.map((task) => {
    const card = createCard('item-card task-card');
    const statusClass = task.lastRunStatus === 'failed' ? 'fail' : 'ok';
    card.innerHTML = `
      <button class="task-delete-button" data-action="delete-task" data-task-id="${task.id}" aria-label="删除任务 ${task.name}">
        删除
      </button>
      <div class="task-meta">${task.type === 'keyword' ? '关键词监控' : '范围热点发现'} / ${task.enabled ? '启用' : '暂停'}</div>
      <h3>${task.name}</h3>
      <p>${task.query}</p>
      <div class="task-tags">
        ${task.sources.map((source) => `<span class="tag">${sourceLabels[source]}</span>`).join('')}
      </div>
      <div class="card-actions">
        <span class="status-pill ${statusClass}">${task.lastRunStatus || 'idle'}</span>
        <span class="status-pill">${task.intervalMinutes} 分钟</span>
      </div>
      <div class="meta-strip">上次执行 ${formatDate(task.lastRunAt)}</div>
      <div class="card-actions">
        <button class="ghost-button" data-action="run-task" data-task-id="${task.id}">立即扫描</button>
        <button class="ghost-button" data-action="toggle-task" data-task-id="${task.id}">
          ${task.enabled ? '暂停' : '恢复'}
        </button>
      </div>
    `;
    return card;
  });

  taskList.replaceChildren(...cards);
}

function renderEvents() {
  if (!state.events.length) {
    renderEmpty(eventList, '暂无热点命中。');
    return;
  }

  const cards = state.events.map((event) => {
    const card = createCard();
    card.innerHTML = `
      <div class="event-meta">${event.source} / ${formatDate(event.detectedAt)}</div>
      <h4>${event.title}</h4>
      <p>${event.summary}</p>
      <div class="event-tags">
        <span class="tag">可信度 ${(event.confidence * 100).toFixed(0)}%</span>
        <span class="tag">${event.authenticity}</span>
        ${(event.tags || []).slice(0, 3).map((tag) => `<span class="tag">${tag}</span>`).join('')}
      </div>
      <p>${event.reason}</p>
      <a class="ghost-button" href="${event.sourceUrl}" target="_blank" rel="noreferrer">查看来源</a>
    `;
    return card;
  });

  eventList.replaceChildren(...cards);
}

function renderCandidates() {
  if (!state.candidates.length) {
    renderEmpty(candidateList, '最近还没有进入 AI 审查的候选。');
    return;
  }

  const cards = state.candidates.map((candidate) => {
    const card = createCard();
    const evaluation = candidate.evaluation || {};
    const outcome = evaluation.relevant ? '通过' : evaluation.authenticity === 'unclear' ? '待人工' : '已拒绝';
    const outcomeClass = evaluation.relevant ? 'ok' : evaluation.authenticity === 'unclear' ? 'warn' : 'fail';
    card.innerHTML = `
      <div class="event-meta">${sourceLabels[candidate.source] || candidate.source} / ${formatDate(candidate.detectedAt)}</div>
      <h4>${candidate.title}</h4>
      <p>${candidate.summary || candidate.contentSnippet || '暂无摘要'}</p>
      <div class="event-tags">
        <span class="status-pill ${outcomeClass}">${outcome}</span>
        <span class="tag">可信度 ${((evaluation.confidence || 0) * 100).toFixed(0)}%</span>
        <span class="tag">${evaluation.authenticity || '未评估'}</span>
      </div>
      <p>${evaluation.reason || 'AI 还没有给出评语。'}</p>
      <div class="event-tags">
        ${(evaluation.tags || []).slice(0, 5).map((tag) => `<span class="tag">${tag}</span>`).join('')}
      </div>
      <a class="ghost-button" href="${candidate.url}" target="_blank" rel="noreferrer">查看原文</a>
    `;
    return card;
  });

  candidateList.replaceChildren(...cards);
}

function renderNotifications() {
  if (!state.notifications.length) {
    renderEmpty(notificationList, '暂无通知记录。');
    return;
  }

  const cards = state.notifications.map((item) => {
    const card = createCard();
    card.innerHTML = `
      <div class="notification-meta">${item.type} / ${formatDate(item.createdAt)}</div>
      <h4>${item.status === 'delivered' ? '发送成功' : '发送失败'}</h4>
      <p>${item.target}</p>
      <pre class="meta-strip">${JSON.stringify(item.payload, null, 2)}</pre>
    `;
    return card;
  });

  notificationList.replaceChildren(...cards);
}

function renderAll() {
  renderStats();
  renderTasks();
  renderEvents();
  renderCandidates();
  renderNotifications();
}

async function refreshDashboard() {
  const payload = await requestJson('/api/dashboard');
  state.tasks = payload.tasks;
  state.events = payload.events;
  state.candidates = payload.candidates;
  state.notifications = payload.notifications;
  state.stats = payload.stats;
  renderAll();
}

function collectFormData(formElement) {
  const formData = new FormData(formElement);
  return {
    name: formData.get('name').trim(),
    type: formData.get('type'),
    query: formData.get('query').trim(),
    description: formData.get('description').trim(),
    intervalMinutes: Number(formData.get('intervalMinutes')),
    webhookUrl: formData.get('webhookUrl').trim(),
    sources: formData.getAll('sources'),
  };
}

async function createTask(event) {
  event.preventDefault();
  const payload = collectFormData(taskForm);

  if (payload.sources.length < 2) {
    showToast('至少两个信息源', '请至少选择两个信息源，降低误判概率。');
    return;
  }

  await requestJson('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  taskForm.reset();
  taskForm.querySelector('select[name="intervalMinutes"]').value = '20';
  taskForm.querySelectorAll('input[name="sources"]').forEach((element) => {
    element.checked = true;
  });
  showToast('任务已创建', '新的监控任务已经加入调度队列。');
  await refreshDashboard();
}

async function handleTaskActions(event) {
  const button = event.target.closest('button[data-action]');

  if (!button) {
    return;
  }

  const taskId = button.dataset.taskId;
  const action = button.dataset.action;

  if (action === 'run-task') {
    button.disabled = true;
    try {
      await requestJson(`/api/tasks/${taskId}/run`, { method: 'POST' });
      showToast('扫描已启动', '任务已经立即执行，稍后会刷新结果。');
      await refreshDashboard();
    } finally {
      button.disabled = false;
    }
    return;
  }

  if (action === 'toggle-task') {
    const task = state.tasks.find((item) => item.id === taskId);
    await requestJson(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !task.enabled }),
    });
    await refreshDashboard();
    return;
  }

  if (action === 'delete-task') {
    const task = state.tasks.find((item) => item.id === taskId);
    const confirmed = window.confirm(`确认删除任务“${task?.name || ''}”？相关热点、候选和通知记录也会一起清理。`);

    if (!confirmed) {
      return;
    }

    await requestJson(`/api/tasks/${taskId}`, {
      method: 'DELETE',
    });
    showToast('任务已删除', '监控任务和关联记录已清理。');
    await refreshDashboard();
  }
}

function connectStream() {
  const stream = new EventSource('/api/stream');

  stream.addEventListener('connected', () => {
    streamStatus.textContent = '已连接';
  });

  stream.addEventListener('hotspot', async (message) => {
    const payload = JSON.parse(message.data);
    showToast('发现新热点', `${payload.taskName}: ${payload.event.title}`);

    if (window.Notification && Notification.permission === 'granted') {
      new Notification(`热点命中: ${payload.taskName}`, {
        body: payload.event.title,
      });
    }

    await refreshDashboard();
  });

  stream.addEventListener('task-run', async (message) => {
    const payload = JSON.parse(message.data);
    showToast(`任务${payload.status === 'success' ? '完成' : '失败'}`, payload.taskName || '监控任务');
    await refreshDashboard();
  });

  stream.onerror = () => {
    streamStatus.textContent = '重连中';
  };
}

async function enableBrowserNotifications() {
  if (!window.Notification) {
    showToast('浏览器不支持', '当前浏览器不支持系统通知。');
    return;
  }

  const result = await Notification.requestPermission();
  showToast('通知权限', `当前状态: ${result}`);
}

notificationButton.addEventListener('click', enableBrowserNotifications);
taskForm.addEventListener('submit', createTask);
taskList.addEventListener('click', handleTaskActions);

refreshDashboard().catch((error) => {
  showToast('初始化失败', error.message);
});
connectStream();
