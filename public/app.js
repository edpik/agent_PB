import { calculationScope, createHttpAgent, date, defectReady, latestStage, nextUncalculatedDefect, units } from './agent.js';
import { createDemoAgent } from './demo-agent.js';
import { icon as i } from './icons.js';
import { chosenDefect, fileExcerpt, h, journalRows, money, number, renderApp, shownVersion } from './views.js';

const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const announcement = document.querySelector('#announcement');
const demo = document.documentElement.dataset.agentMode !== 'http';
const agent = demo ? createDemoAgent() : createHttpAgent(document.documentElement.dataset.apiBase);
const state = {
  demo, task: null, tasks: [], page: 'task', stage: 0, defect: null, scope: null, inspector: 'source',
  resultTab: 'estimate', previewPage: null, version: null, menu: false, query: '', filter: 'Все статусы', busy: false
};
let announceTimer;
let dialogReturn;
let busy = false;

function render({ focusMain = false } = {}) {
  const active = document.activeElement;
  const action = active?.dataset.action;
  const id = active?.dataset.id;
  const name = active?.name;
  const position = root.querySelector('.defect-list')?.scrollLeft;
  root.innerHTML = renderApp(state);
  const list = root.querySelector('.defect-list');
  if (list && position) list.scrollLeft = position;
  if (focusMain) document.querySelector('#main').focus({ preventScroll: true });
  else if (action) root.querySelector(`[data-action="${CSS.escape(action)}"]${id != null ? `[data-id="${CSS.escape(id)}"]` : ''}`)?.focus({ preventScroll: true });
  else if (name) root.querySelector(`[name="${CSS.escape(name)}"]`)?.focus({ preventScroll: true });
}
function notify(text) {
  clearTimeout(announceTimer);
  announcement.textContent = text;
  announceTimer = setTimeout(() => { announcement.textContent = ''; }, 4500);
}
function label(text, field) { return '<label>' + h(text) + field + '</label>'; }
function input(name, value = '', attributes = '') {
  return '<input name="' + name + '" value="' + h(value) + '" ' + attributes + '>';
}
function select(name, values, selected) {
  return '<select name="' + name + '">' + values.map((value) => '<option' + (value === selected ? ' selected' : '') + '>' + h(value) + '</option>').join('') + '</select>';
}
function checkbox(name, text) {
  return '<label class="check"><input type="checkbox" name="' + name + '" required> ' + h(text) + '</label>';
}
const actionButton = (text, action, id, icon) => `<button type="button" class="button secondary" data-action="${action}"${id !== undefined ? ' data-id="' + h(id) + '"' : ''}>${icon ? i(icon, 17) : ''}${h(text)}</button>`;

function modal(title, content) {
  if (!dialog.open) dialogReturn = document.activeElement;
  dialog.innerHTML = `<header class="dialog-title"><h2 id="dialog-title">${h(title)}</h2><button class="icon-button" type="button" data-action="close" aria-label="Закрыть">${i('x')}</button></header>
    <div class="dialog-body">${content}</div>`;
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('[autofocus]') || dialog.querySelector('.dialog-title button'))?.focus();
}
function form(title, type, content, submit, id) {
  modal(title, `<form class="dialog-fields" data-form="${type}"${id ? ' data-id="' + h(id) + '"' : ''} autocomplete="off">
    ${content}<p class="form-error" data-error role="alert" hidden></p>
    <div class="form-actions"><button type="button" class="button secondary" data-action="close">Отмена</button><button type="submit" class="button primary">${h(submit)}</button></div></form>`);
}
dialog.addEventListener('close', () => {
  if (dialogReturn?.isConnected) dialogReturn.focus({ preventScroll: true });
});

function openTask(task, { focusMain = true, scope = null } = {}) {
  state.task = task;
  state.page = 'task';
  state.scope = scope;
  state.stage = latestStage(task, scope);
  state.defect = scope ?? (task.defects.find((item) => !defectReady(item)) ?? task.defects[0])?.id;
  state.inspector = 'source';
  state.resultTab = 'estimate';
  state.previewPage = null;
  state.version = null;
  state.menu = false;
  render({ focusMain });
  window.scrollTo(0, 0);
}
function changeStage(index) {
  if (index > latestStage(state.task, state.scope) && !(index === 4 && calculationScope(state.task, state.scope).versions.length)) return;
  state.stage = index;
  state.previewPage = null;
  state.page = 'task';
  render({ focusMain: true });
  window.scrollTo(0, 0);
}
function selectDefect(id) {
  if (state.scope && id !== state.scope) {
    state.scope = id;
    state.version = null;
  }
  state.defect = id;
  state.inspector = 'source';
  state.previewPage = null;
  render();
  root.querySelector(`.defect-card[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
function nextDefect() {
  const item = state.task.defects.find((entry) => !defectReady(entry) && entry.id !== state.defect);
  if (item) selectDefect(item.id);
  else if (state.task.defects.every(defectReady)) changeStage(2);
}
function openDefectCalculation(id) {
  if (!state.task.defectWorkflow || !state.task.defects.some((defect) => defect.id === id)) return;
  state.scope = id;
  state.defect = id;
  state.version = null;
  state.inspector = 'source';
  state.resultTab = 'estimate';
  changeStage(latestStage(state.task, id));
}
function syncTask(task) {
  state.task = task;
  state.tasks = [task, ...state.tasks.filter((item) => item.id !== task.id)];
  if (task.needsReparse || !task.defects.some((defect) => defect.id === state.scope)) state.scope = null;
  state.stage = Math.min(state.stage, latestStage(task, state.scope));
}
const scopedCommands = new Set(['measure', 'defer', 'work', 'removeWork', 'confirmWor', 'price', 'checkProfile', 'calculate']);
function fieldsForCommand(type, data) {
  return state.scope && scopedCommands.has(type) ? { ...data, scopeDefectId: state.scope } : data;
}
async function runCommand(type, values, files, goTo) {
  const task = await agent.command(state.task, type, fieldsForCommand(type, values), files);
  syncTask(task);
  if (goTo !== undefined) state.stage = Math.min(goTo, latestStage(task, state.scope));
  if (dialog.open) dialog.close();
  render({ focusMain: goTo !== undefined || !document.activeElement?.dataset.action });
  return task;
}

function download(blob, name) {
  const address = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 15_000);
}
function getRecord(records, id) { return records.find((item) => item.id === id); }
function openMeasure(defect) {
  form('Обмер и способ ремонта', 'measure',
    label('Способ ремонта', input('solution', defect.solution, 'required autofocus')) +
    '<div class="field-grid">' + label('Объём', input('qty', defect.qty, 'inputmode="decimal" required')) +
    label('Единица', select('unit', units, defect.unit)) + '</div>' +
    label('Основание обмера', `<textarea name="basis" rows="2" required placeholder="Укажите страницу акта, обмер или заключение…">${h(defect.basis)}</textarea>`) +
    `<details><summary>Посчитать по размерам участка</summary><div class="field-grid calculator">${label('Длина, м', input('length', '', 'inputmode="decimal"'))}
    ${label('Ширина, м', input('width', '', 'inputmode="decimal"'))}</div>${actionButton('Подставить площадь', 'area')}</details>`,
    'Подтвердить обмер', defect.id);
}
function openWork(task, row) {
  form(row ? 'Изменить работу' : 'Добавить работу', 'work',
    label('Дефект', `<select name="defectId">${task.defects.map((entry) => `<option value="${h(entry.id)}" ${entry.id === (row?.defectId ?? state.defect) ? 'selected' : ''}>${h(entry.title)}</option>`).join('')}</select>`) +
    label('Наименование работы', input('title', row?.title, 'autofocus required')) +
    '<div class="field-grid">' + label('Объём', input('qty', row?.qty, 'inputmode="decimal" required')) +
    label('Единица', select('unit', units, row?.unit)) + '</div>' +
    label('Основание объёма', input('basis', row?.basis, 'required')) +
    (row ? '<p class="muted small">После правки потребуется заново подтвердить ВОР и проверить цену этой позиции.</p>' : ''),
    row ? 'Сохранить работу' : 'Добавить в ВОР', row?.id);
}
function openPrice(row) {
  form('Цена позиции', 'price', `<p><b>${h(row.title)}</b> · ${number(row.qty)} ${h(row.unit)}</p>` +
    label('Цена за единицу, ₽', input('price', row.price, 'inputmode="decimal" required autofocus')) +
    label('Документ, расценка или основание', `<textarea rows="3" name="basis" required>${h(row.priceBasis)}</textarea>`) +
    checkbox('confirmed', 'Подтверждаю цену и её основание'),
    'Подтвердить цену', row.id);
}
function openProfile(profile) {
  form('Метод и условия расчёта', 'checkProfile',
    '<div class="field-grid">' + label('Расчётная база', select('base', ['ФСНБ-2022', 'ТЕР-2001', 'Ручные цены'], profile.base)) +
    label('Метод', select('method', ['Текущие цены', 'Базисно-индексный', 'Ресурсный', 'Ресурсно-индексный'], profile.method)) + '</div>' +
    label('Регион', input('region', profile.region, 'required')) +
    label('Период', input('period', profile.period, 'required')) +
    `<div class="field-grid" data-index-fields ${profile.method === 'Базисно-индексный' ? '' : 'hidden'}>${label('Индекс', input('index', profile.index, 'inputmode="decimal"'))}
      ${label('Основание индекса', input('indexBasis', profile.indexBasis))}</div>` +
    label('Коэффициент условий работ', input('coefficient', profile.coefficient, 'inputmode="decimal" required')) +
    `<div class="dialog-fields" data-coefficient-fields ${Number(profile.coefficient) === 1 ? 'hidden' : ''}>
      ${label('Основание коэффициента', input('coefficientBasis', profile.coefficientBasis))}
      <label class="check"><input type="checkbox" name="coefficientConfirmed" ${profile.checked && profile.coefficient !== 1 ? 'checked' : ''}> Подтверждаю применимость коэффициента</label></div>`,
    'Проверить профиль');
}
function openHistory(task) {
  modal('Уточнения и версии', `
    ${task.versions.length ? '<div class="dialog-list">' + task.versions.map((item) => actionButton(
      'Версия ' + item.number + ' · ' + (item.defectId ? item.defects.find((defect) => defect.id === item.defectId)?.title || 'Дефект' : 'Общая смета') +
      ' · ' + date(item.date) + (item.reviewed ? ' · проверено' : ''), 'open-version', item.id, 'file'
    )).join('') + '</div>' : '<p class="muted">Сохранённых расчётов пока нет.</p>'}
    ${task.events.length ? '<ol class="event-list">' + task.events.map((event) => `<li><time datetime="${h(event.date)}">${date(event.date)}</time>${h(event.label)}</li>`).join('') + '</ol>' : ''}
    ${task.messages.length ? '<h3>Сообщения</h3>' + task.messages.map((item) => `<p><b>Вы</b> · ${h(item.text)}</p><p><b>Агент</b> · ${h(item.answer)}</p>`).join('') : ''}`);
}
function exportMenu(task) {
  const scope = calculationScope(task, state.scope);
  const version = state.stage === 4 ? shownVersion(state) : scope.versions.find((item) => item.id === scope.activeVersion);
  const enabled = version || scope.rows.some((row) => row.title);
  modal('Экспорт документов', enabled ? `<div class="dialog-list">
    ${version ? actionButton('Скачать ДВ, ЛСР и ЛРСР · XLSX', 'download', 'all', 'download') : ''}
    ${version ? actionButton('Скачать ДВ и ЛСР · XLSX', 'download', 'dv-lsr', 'download') : ''}
    ${actionButton(scope.worConfirmed || version ? 'Скачать ДВ · XLSX' : 'Скачать черновик ДВ · XLSX', 'download', 'dv', 'download')}</div>
    ${demo ? '<p class="muted small">Учебные файлы содержат данные примера. Для действующих шаблонов используется экспорт агента.</p>' : ''}` :
    '<p>После добавления работ появится экспорт черновика ведомости.</p>');
}
async function openFile(task, id) {
  const version = state.stage === 4 && shownVersion(state);
  const source = version ?? task;
  const file = getRecord(source.files ?? task.files, id);
  const defect = chosenDefect(state);
  if (!file) return;
  if (file.url) {
    const url = new URL(file.url, location.href);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Ссылка на источник недоступна.');
    modal(file.name, `<p>${h(defect?.quote ?? file.excerpt ?? '')}</p><a class="button secondary" href="${h(url.href)}" target="_blank" rel="noopener noreferrer">Открыть оригинал ${i('ext', 15)}</a>`);
    return;
  }
  if (file.demo) {
    const page = state.previewPage ?? defect?.page ?? file.from ?? 1;
    const excerpt = fileExcerpt(source, defect, file, page);
    modal(file.name, `<p class="muted small">Учебный документ · страница ${page} из ${file.pages}</p>
      <article class="paper"><div class="paper-meta"><span>АКТ ОСМОТРА</span><span>№ 041 / 26</span></div><div class="paper-rule"></div>
      <h3>${h(excerpt.title)}</h3><div class="paper-highlight"><p>${h(excerpt.quote)}</p></div></article>`);
    return;
  }
  const blob = await agent.openFile?.(file);
  if (blob) download(blob, file.name);
  else modal(file.name, '<p>В учебном режиме оригинал доступен в сеансе загрузки. Прикрепите файл повторно.</p>');
}

function showBasis(version, row) {
  const defect = getRecord(version.defects, row.defectId);
  modal('Обоснование позиции', `<p><strong>${h(row.title)}</strong></p><dl>
    <dt>Замечание</dt><dd>${h(defect?.quote || version.remark || '—')}${defect?.page ? ' (стр. ' + h(defect.page) + ')' : ''}</dd>
    <dt>Объём и основание</dt><dd>${number(row.qty)} ${h(row.unit)} · ${h(row.basis)}</dd>
    <dt>Цена и источник</dt><dd>${money(row.price)} · ${h(row.priceBasis)}</dd>
    <dt>Расчёт</dt><dd>${h(row.formula ?? (number(row.qty) + ' × ' + number(row.price) + ' × ' + number(version.profile.index) + ' × ' + number(version.profile.coefficient)))} = ${money(row.amount)}</dd>
    </dl>`);
}

const actions = {
  async page(id) {
    if (id === 'journal') state.tasks = await agent.list();
    state.page = id;
    state.menu = false;
    render({ focusMain: true });
    window.scrollTo(0, 0);
  },
  menu() {
    state.menu = !state.menu;
    render();
    if (state.menu) root.querySelector('.close-menu')?.focus();
    else root.querySelector('.crumbs > .icon-button')?.focus();
  },
  close() { dialog.close(); },
  new() {
    form('Новая задача', 'new', label('Название задачи', input('title', '', 'autofocus required maxlength="160"')) +
      label('Объект', input('object', '', 'required')), 'Создать задачу');
  },
  'demo-scenarios'() {
    modal('Сценарии демо', `<p class="muted">Выберите этап. Каждый сценарий откроется в отдельной учебной задаче.</p>
      <div class="demo-scenarios">
        ${[['defects', 'ruler', 'Уточнение дефектов', 'Сверьте обмер с фрагментом акта и подтвердите значение.'],
           ['work', 'table', 'Ведомость работ', 'Посмотрите состав, объёмы и основания для каждой позиции.'],
           ['result', 'coins', 'Проект сметы', 'Откройте формулу позиции, проверьте результат и скачайте Excel.'],
           ['defect-result', 'check', 'Следующий дефект', 'Откройте расчёт штукатурки и продолжите работу с трещинами в цоколе.']]
          .map(([id, icon, title, detail]) => `<button type="button" class="demo-choice" data-action="sample" data-id="${id}">
            <span class="demo-choice-icon">${i(icon, 21)}</span><span><strong>${title}</strong><small>${detail}</small></span>
          </button>`).join('')}
      </div>`);
  },
  async sample(checkpoint) {
    const task = await agent.create({ sample: true, checkpoint });
    if (dialog.open) dialog.close();
    openTask(task, { scope: checkpoint === 'defect-result' ? task.defects[0].id : null });
    notify('Учебный пример открыт');
  },
  async 'open-task'(id) { openTask(await agent.get(id)); },
  stage(id) { changeStage(Number(id)); },
  defect(id) { selectDefect(id); },
  'next-defect': nextDefect,
  'defect-calculation': openDefectCalculation,
  'next-calculation'() {
    const next = nextUncalculatedDefect(state.task, state.scope);
    if (next) openDefectCalculation(next.id);
  },
  'task-defects'() {
    state.scope = null;
    state.version = null;
    state.inspector = 'source';
    changeStage(1);
  },
  'task-calculation'() {
    state.scope = null;
    state.version = null;
    changeStage(latestStage(state.task));
  },
  inspector(id) { state.inspector = id; render(); },
  'preview-page'(id) { state.previewPage = Number(id); render(); },
  'result-tab'(id) { state.resultTab = id; render(); },
  'open-file'(id) { return openFile(state.task, id); },
  'source-evidence'(id) {
    state.previewPage = chosenDefect(state)?.page ?? null;
    state.inspector = 'source';
    return openFile(state.task, id);
  },
  fragment(id) {
    const file = getRecord(state.task.files, id);
    const kind = file.kind;
    const axis = kind === 'PDF' ? ['Со страницы', 'По страницу'] : kind === 'DOCX' ? ['С абзаца', 'По абзац'] : ['Со строки', 'По строку'];
    form('Выбрать фрагмент', 'fragment', `<p>${h(file.name)}</p>` +
      (kind === 'XLSX' || kind === 'DOCX' ? label(kind === 'XLSX' ? 'Лист' : 'Раздел', input('section', file.section, kind === 'XLSX' ? 'required' : '')) : '') +
      '<div class="field-grid">' + label(axis[0], input('from', file.from ?? 1, 'type="number" min="1" required')) +
      label(axis[1], input('to', file.to ?? 1, 'type="number" min="1" required')) + '</div>', 'Применить фрагмент', id);
  },
  async 'confirm-measure'(id) {
    const defect = getRecord(state.task.defects, id);
    await runCommand('measure', { id, basis: 'Обмер подтверждён по акту, стр. ' + defect.page });
    notify('Обмер подтверждён');
  },
  measure(id) { openMeasure(getRecord(state.task.defects, id)); },
  area() {
    const fields = dialog.querySelector('form').elements;
    const length = Number(fields.namedItem('length').value.replace(',', '.'));
    const width = Number(fields.namedItem('width').value.replace(',', '.'));
    if (!Number.isFinite(length) || !Number.isFinite(width) || length <= 0 || width <= 0) {
      fields.namedItem('length').focus();
      showError(dialog.querySelector('form'), 'Введите положительные длину и ширину.');
      return;
    }
    fields.qty.value = Math.round(length * width * 10000) / 10000;
    fields.unit.value = 'м²';
    fields.basis.value = 'Обмер участка: ' + number(length) + ' × ' + number(width) + ' м';
    dialog.querySelector('[data-error]').hidden = true;
    fields.qty.focus();
  },
  async defer(id) { await runCommand('defer', { id }); notify('Дефект оставлен на уточнение'); },
  work(id) {
    const task = calculationScope(state.task, state.scope);
    openWork(task, getRecord(task.rows, id));
  },
  'remove-work'(id) {
    const item = getRecord(state.task.rows, id);
    form('Исключить позицию?', 'removeWork', `<p>${h(item.title)}</p><p class="muted">После исключения подтвердите ведомость заново.</p>`, 'Исключить позицию', id);
  },
  async 'confirm-wor'() { await runCommand('confirmWor', {}, [], 3); notify('ВОР подтверждена'); },
  price(id) { openPrice(getRecord(state.task.rows, id)); },
  profile() { openProfile(state.task.settings); },
  calculate() {
    form('Подтвердить и рассчитать смету', 'calculate',
      '<p>Расчёт сохранится в новой версии. Её можно будет проверить и выгрузить.</p>' +
      checkbox('confirmed', 'Подтверждаю цены и условия расчёта'), 'Рассчитать смету');
  },
  review() {
    form('Проверка результата', 'review', checkbox('confirmed', 'Я сверил состав работ, обмеры, источники цен и профиль расчёта.'), 'Зафиксировать проверку', shownVersion(state).id);
  },
  basis(id) { const version = shownVersion(state); showBasis(version, getRecord(version.rows, id)); },
  history() { openHistory(state.task); },
  'open-version'(id) {
    const version = getRecord(state.task.versions, id);
    state.scope = version.defectId ?? null;
    state.defect = state.scope ?? state.defect;
    state.version = id;
    state.resultTab = 'estimate';
    dialog.close();
    changeStage(4);
  },
  actions() {
    modal('Действия с задачей', '<div class="dialog-list">' + actionButton('Исходные данные', 'open-source', undefined, 'file') +
      actionButton('Уточнения и версии', 'history', undefined, 'history') + actionButton('Экспорт документов', 'export-menu', undefined, 'download') + '</div>');
  },
  'open-source'() { if (dialog.open) dialog.close(); changeStage(0); },
  attach() { changeStage(0); root.querySelector('[name="files"]')?.focus(); },
  'export-menu'() { exportMenu(state.task); },
  async download(format) {
    const scope = calculationScope(state.task, state.scope);
    const version = state.stage === 4 ? shownVersion(state) : scope.versions.find((item) => item.id === scope.activeVersion);
    const blob = await agent.export(state.task, format, version?.id, state.scope);
    download(blob, state.task.id + (version ? '-v' + version.number : '') + '-' + format + '.xlsx');
    dialog.close();
    notify('Файл подготовлен');
  },
  help() {
    modal('Как работать с агентом ПБ', `<ol class="help-list">
      <li>Создайте задачу и добавьте акт или текст замечания.</li><li>Проверьте предложенные обмеры по источнику. Введите недостающие данные.</li>
      <li>Сверьте и подтвердите ведомость работ.</li><li>Подтвердите цены и профиль расчёта.</li>
      <li>Проверьте сохранённую версию и скачайте Excel.</li></ol>`);
  },
  async 'refresh-conflict'() {
    const task = await agent.get(state.task.id);
    dialog.close();
    openTask(task);
    notify('Открыта сохранённая задача');
  }
};

function showError(formElement, text) {
  const box = formElement?.querySelector('[data-error]');
  if (!box) { notify(text); return; }
  box.textContent = text;
  box.hidden = false;
}

function handleError(error, formElement, changes = {}) {
  if (error.status === 409 || error.status === 412) {
    const snapshot = JSON.stringify({ taskId: state.task.id, revision: state.task.revision, ...changes }, null, 2);
    modal('Задача изменена в другом окне', '<p>Скачайте введённые данные, затем откройте сохранённую задачу.</p>' +
      '<div class="dialog-list">' + actionButton('Скачать мои изменения', 'save-conflict', undefined, 'download') +
      actionButton('Открыть сохранённую задачу', 'refresh-conflict') + '</div>');
    actions['save-conflict'] = () => download(new Blob([snapshot], { type: 'application/json' }), 'pb-izmeneniya.json');
  } else showError(formElement, error.message || 'Не удалось сохранить изменения.');
}

document.addEventListener('click', async (event) => {
  const control = event.target.closest('[data-action]');
  const action = control?.dataset.action;
  if (!action || !Object.hasOwn(actions, action) || busy || control.disabled) return;
  event.preventDefault();
  busy = true;
  try {
    await actions[action](control.dataset.id);
  } catch (error) {
    handleError(error);
  } finally {
    busy = false;
  }
});

document.addEventListener('submit', async (event) => {
  const element = event.target;
  const type = element.dataset.form;
  if (!type) return;
  event.preventDefault();
  if (busy) return;
  const data = Object.fromEntries(new FormData(element));
  for (const field of element.querySelectorAll('input[type="checkbox"][name]')) data[field.name] = field.checked;
  if (element.dataset.id) data.id = element.dataset.id;
  const files = Array.from(element.elements.namedItem('files')?.files ?? []);
  delete data.files;
  const submitter = event.submitter;
  if (submitter) submitter.disabled = true;
  busy = true;
  state.busy = true;
  let completed = false;
  try {
    if (type === 'new') {
      const task = await agent.create(data);
      dialog.close();
      openTask(task);
    } else if (type === 'source') {
      const saved = await agent.command(state.task, 'source', data, files);
      syncTask(saved);
      if (submitter?.value === 'parse') {
        const parsed = await agent.command(saved, 'parse');
        syncTask(parsed);
        state.defect = (parsed.defects.find((item) => !defectReady(item)) ?? parsed.defects[0])?.id;
        state.stage = Math.min(1, latestStage(parsed));
        state.previewPage = null;
      }
    } else if (type === 'message') {
      syncTask(await agent.command(state.task, type, { ...data, defectId: chosenDefect(state)?.id }));
    } else {
      delete data.length;
      delete data.width;
      const task = await agent.command(state.task, type, fieldsForCommand(type, data));
      syncTask(task);
      if (type === 'calculate') {
        state.version = calculationScope(task, state.scope).activeVersion;
        state.stage = latestStage(task, state.scope);
        state.resultTab = 'estimate';
      }
      dialog.close();
    }
    completed = true;
    if (type !== 'message') notify(type === 'calculate' ? 'Новая версия расчёта сохранена' : 'Изменения сохранены');
  } catch (error) {
    handleError(error, element, { action: type, data, files: files.map((item) => item.name) });
  } finally {
    state.busy = false;
    busy = false;
    if (submitter) submitter.disabled = false;
    if (completed) {
      render({ focusMain: type !== 'message' });
      if (type === 'calculate' && state.scope) {
        root.querySelector('[data-action="next-calculation"], [data-action="task-calculation"]')?.focus();
      } else if (type === 'message') root.querySelector('[name="text"]')?.focus({ preventScroll: true });
    }
  }
});

document.addEventListener('input', (event) => {
  const control = event.target;
  if (control.name === 'journal-search') {
    state.query = control.value;
    document.querySelector('#journal-list').innerHTML = journalRows(state);
  }
  if (control.name === 'coefficient') {
    const fields = dialog.querySelector('[data-coefficient-fields]');
    fields.hidden = Number(control.value.replace(',', '.')) === 1;
    fields.querySelector('[type="checkbox"]').checked = false;
  }
});
document.addEventListener('change', (event) => {
  const control = event.target;
  if (control.name === 'journal-status') {
    state.filter = control.value;
    document.querySelector('#journal-list').innerHTML = journalRows(state);
  }
  if (control.name === 'version') {
    state.version = control.value;
    render();
  }
  if (control.name === 'method') {
    dialog.querySelector('[data-index-fields]').hidden = control.value !== 'Базисно-индексный';
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.menu && !dialog.open) actions.menu();
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target.name === 'text') {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
});

try {
  state.tasks = await agent.list();
  if (state.tasks.length) openTask(state.tasks[0], { focusMain: false });
  else {
    state.page = 'journal';
    render({ focusMain: true });
  }
} catch (error) {
  root.innerHTML = '<p class="boot" role="alert">' + h(error.message || 'Не удалось открыть рабочее место.') + '</p>';
}
