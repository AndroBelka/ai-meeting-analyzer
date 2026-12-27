const fileInput = document.querySelector('#video-file');
const cloudForm = document.querySelector('#cloud-form');
const cloudInput = document.querySelector('#cloud-url');
const cloudButton = cloudForm.querySelector('button');
const meetingList = document.querySelector('#meeting-list');
const meetingCount = document.querySelector('#meeting-count');
const notice = document.querySelector('#notice');
let openMeetingId = location.hash.startsWith('#meeting-') ? location.hash.slice(9) : null;
let loading = false;

function showNotice(message, kind = 'info') {
  notice.textContent = message;
  notice.className = `notice${kind === 'error' ? ' error' : ''}`;
  notice.hidden = false;
}

function clearNotice() {
  notice.hidden = true;
  notice.textContent = '';
}

async function responseData(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || 'Не удалось выполнить запрос. Повторите попытку.');
  return data;
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  clearNotice();
  const body = new FormData();
  body.append('file', file);
  showNotice(`Загружаю «${file.name}»…`);
  fileInput.disabled = true;
  try {
    const data = await responseData(await fetch('/api/upload', { method: 'POST', body }));
    openMeetingId = data.id;
    location.hash = `meeting-${data.id}`;
    showNotice('Файл принят. Обработка уже началась.');
    await loadMeetings();
  } catch (error) {
    showNotice(error.message, 'error');
  } finally {
    fileInput.value = '';
    fileInput.disabled = false;
  }
});

cloudForm.addEventListener('submit', async event => {
  event.preventDefault();
  clearNotice();
  cloudButton.disabled = true;
  cloudButton.textContent = 'Добавляю…';
  try {
    const data = await responseData(await fetch('/api/cloud', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cloudInput.value })
    }));
    openMeetingId = data.id;
    location.hash = `meeting-${data.id}`;
    showNotice(data.existing && data.status !== 'Получение файла'
      ? 'Эта ссылка уже добавлена. Открыта существующая встреча.'
      : 'Ссылка принята. Началось скачивание видео.');
    await loadMeetings();
  } catch (error) {
    showNotice(error.message, 'error');
  } finally {
    cloudButton.disabled = false;
    cloudButton.textContent = 'Добавить из облака';
  }
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeMeeting(meeting) {
  const article = element('article', 'meeting');
  const top = element('div', 'meeting-top');
  const main = element('div', 'meeting-main');
  main.append(element('p', 'meeting-name', meeting.title));
  const meta = element('div', 'meeting-meta');
  meta.append(element('span', '', meeting.source === 'cloud' ? 'Dropbox' : 'С компьютера'));
  const date = new Date(meeting.created_at);
  meta.append(element('span', '', Number.isNaN(date.getTime()) ? meeting.created_at : date.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })));
  main.append(meta);
  const status = element('span', 'status', meeting.status);
  status.dataset.status = meeting.status;
  top.append(main, status);
  article.append(top);

  if (meeting.status === 'Готово' && meeting.summary) {
    const details = document.createElement('details');
    details.className = 'meeting-details';
    details.open = meeting.id === openMeetingId;
    details.addEventListener('toggle', () => {
      if (details.open) {
        openMeetingId = meeting.id;
        history.replaceState(null, '', `#meeting-${meeting.id}`);
      } else if (openMeetingId === meeting.id) {
        openMeetingId = null;
        history.replaceState(null, '', `${location.pathname}${location.search}`);
      }
    });
    const grid = element('div', 'summary-grid');
    const sections = [
      ['Краткое содержание', 'summary'],
      ['Принятые решения', 'decisions'],
      ['Задачи', 'tasks'],
      ['Открытые вопросы', 'open_questions']
    ];
    for (const [heading, key] of sections) {
      const section = element('section', 'summary-section');
      section.append(element('h3', '', heading), element('p', '', meeting.summary[key] || 'В транскрибации нет данных по этому разделу.'));
      grid.append(section);
    }
    details.append(element('summary', 'meeting-expand', 'Конспект и транскрибация'), grid);
    if (meeting.transcript) {
      const transcript = document.createElement('details');
      transcript.className = 'transcript';
      transcript.append(element('summary', '', 'Полная транскрибация'), element('p', '', meeting.transcript));
      details.append(transcript);
    }
    article.append(details);
  } else if (meeting.status === 'Ошибка' && meeting.error) {
    const message = element('div', 'meeting-details');
    message.append(element('p', 'error-message', meeting.error));
    article.append(message);
  }
  return article;
}

async function loadMeetings() {
  if (loading) return;
  loading = true;
  try {
    const meetings = await responseData(await fetch('/api/meetings', { cache: 'no-store' }));
    meetingCount.textContent = String(meetings.length);
    meetingList.replaceChildren();
    if (!meetings.length) {
      meetingList.append(element('div', 'empty-state', 'Пока нет записей. Добавьте видео, чтобы получить конспект встречи.'));
    } else {
      for (const meeting of meetings) meetingList.append(makeMeeting(meeting));
      if (openMeetingId && !meetings.some(meeting => meeting.id === openMeetingId)) openMeetingId = null;
    }
  } catch (error) {
    showNotice(error.message, 'error');
  } finally {
    loading = false;
  }
}

async function loadConfig() {
  try {
    const data = await responseData(await fetch('/api/config', { cache: 'no-store' }));
    document.querySelector('#max-size').textContent = String(data.max_upload_mb);
  } catch (_) { /* keep the default label */ }
}

loadConfig();
loadMeetings();
setInterval(loadMeetings, 2500);
