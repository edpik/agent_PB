import { calculationScope, date, defectReady, formatMoney, formatNumber, latestStage, nextUncalculatedDefect, priceReady, rowReady, stages, units } from './agent.js';
import { icon as i } from './icons.js';

export const h = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
export const money = (value) => formatMoney.format(value) + ' ₽';
export const number = (value) => value == null ? '—' : formatNumber.format(value);
const button = (label, action, { id, style = 'secondary', icon, disabled = false, extra = '' } = {}) =>
  '<button type="button" class="button ' + style + '" data-action="' + action + '"' +
  (id !== undefined ? ' data-id="' + h(id) + '"' : '') + (disabled ? ' disabled' : '') + ' ' + extra + '>' +
  (icon ? i(icon, 17) : '') + h(label) + '</button>';
const iconButton = (label, action, icon, id) => '<button type="button" class="icon-button" data-action="' + action +
  '"' + (id !== undefined ? ' data-id="' + h(id) + '"' : '') + ' aria-label="' + h(label) + '" title="' + h(label) + '">' + i(icon) + '</button>';
const pill = (text, tone = 'neutral', icon) => '<span class="pill ' + tone + '">' + (icon ? i(icon, 14) : '') + h(text) + '</span>';
const options = (values, selected) => values.map((value) => '<option' + (value === selected ? ' selected' : '') + '>' + h(value) + '</option>').join('');
const check = (name, label, checked = false) => '<label class="check"><input type="checkbox" name="' + name + '"' + (checked ? ' checked' : '') + '>' + h(label) + '</label>';
const inlineError = '<p class="form-error" data-error role="alert" hidden></p>';

const primaryNav = [
  ['task', 'Текущая задача', 'grid'], ['journal', 'Журнал задач', 'archive'], ['templates', 'Типовые задания', 'layers']
];
const referenceNav = [['method', 'Методика', 'book'], ['regions', 'Региональные данные', 'coins']];

function navItem(state, [key, label, icon]) {
  return '<button type="button" class="nav-item' + (state.page === key ? ' selected' : '') +
    '" data-action="page" data-id="' + key + '"' + (state.page === key ? ' aria-current="page"' : '') + (key === 'task' && !state.task ? ' disabled' : '') + '>' +
    i(icon, 18) + '<span>' + label + '</span></button>';
}

function sidebar(state) {
  return `<aside class="sidebar${state.menu ? ' menu-open' : ''}" aria-label="Навигация">
    <div class="brand"><span class="brand-mark">${i('brand', 23)}</span><div><strong>Агент ПБ</strong><small>Промышленная безопасность</small></div>
      <button class="icon-button close-menu" type="button" data-action="menu" aria-label="Закрыть меню">${i('x')}</button>
    </div>
    ${button('Новая задача', 'new', { style: 'new-task', icon: 'plus' })}
    <nav>
      <div class="nav-group"><p class="nav-label">Работа</p>${primaryNav.map((entry) => navItem(state, entry)).join('')}</div>
      <div class="nav-group"><p class="nav-label">Справочники</p>${referenceNav.map((entry) => navItem(state, entry)).join('')}</div>
    </nav>
    <div class="sidebar-foot">
      <button type="button" class="nav-item" data-action="help">${i('help')} <span>Руководство</span></button>
      ${state.demo ? '<div class="mode-note"><span class="mode-light"></span><span>Учебный режим</span></div>' : ''}
    </div>
    <div class="account"><span class="account-avatar">${i('target', 19)}</span><div><strong>Сметное подразделение</strong><small>Рабочее место специалиста</small></div></div>
  </aside>`;
}

function topbar(state) {
  const page = [...primaryNav, ...referenceNav].find((item) => item[0] === state.page);
  return `<header class="topbar">
    <div class="crumbs">${iconButton('Открыть меню', 'menu', 'menu')}
      ${state.page === 'task' ? `<button class="breadcrumb" data-action="page" data-id="journal">Журнал задач</button>${i('right', 13)}<span aria-current="page">${h(state.task.id)}</span>` : `<span aria-current="page">${page[1]}</span>`}
    </div>
    ${state.page === 'task' ? `<div class="top-actions">
      <span class="saved">${i('check', 15)} ${state.busy ? 'Сохраняем…' : 'Сохранено'}</span>
      ${state.demo ? button('Демо', 'demo-scenarios', { icon: 'spark', style: 'compact demo-trigger' }) : ''}
      ${button('Экспорт', 'export-menu', { icon: 'download', style: 'compact' })}
      ${iconButton('Действия с задачей', 'actions', 'more')}
    </div>` : ''}</header>`;
}

function taskHeader(state) {
  const { task, stage } = state;
  const max = latestStage(task, state.scope);
  const scope = calculationScope(task, state.scope);
  const active = scope.versions.find((item) => item.id === scope.activeVersion);
  const defect = state.scope && (scope.defects[0] ?? chosenDefect(state));
  return `<header class="task-header">
    <div class="title-line"><h1 id="page-title">${h(task.title)}</h1>${pill(active?.reviewed ? 'Проверено' : 'Черновик', active?.reviewed ? 'success' : 'draft')}</div>
    <div class="task-meta">${i('building', 17)} <span>${h(task.object || 'Объект не указан')}</span>
      ${task.settings.region ? `<span class="meta-dot"></span><span>${h(task.settings.region)}</span>` : ''}
    </div>
    ${defect && stage > 0 ? `<div class="scope-line"><span>${i('target', 17)} <strong>Дефект:</strong> ${h(defect.title)}</span>
      ${button('К списку дефектов', 'task-defects', { style: 'quiet compact' })}</div>` : ''}
    <nav class="stepper" aria-label="Этапы задачи">
      ${stages.map((label, index) => {
        const current = index === stage;
        const done = index < max;
        return `<button type="button" class="step${current ? ' current' : ''}${done ? ' done' : ''}" data-action="stage" data-id="${index}" ${current ? 'aria-current="step"' : ''} ${index > max && !(index === 4 && scope.versions.length) ? 'disabled' : ''}>
          <span class="step-index">${done && !current ? i('check', 14) : index + 1}</span><span>${label}</span>
        </button>`;
      }).join('')}
    </nav>
  </header>`;
}

function sourceForm(task, demo) {
  return `<section class="workspace-section">
    <div class="section-title"><div><h2>Исходные данные</h2><p>Добавьте замечание или акт осмотра.</p></div></div>
    <form class="card fields" data-form="source">
      <div class="field-grid">
        <label>Название задачи<input name="title" value="${h(task.title)}" maxlength="160" required></label>
        <label>Объект<input name="object" value="${h(task.object)}" placeholder="Например, корпус № 2…" required></label>
      </div>
      <label>Подразделение<input name="department" value="${h(task.department)}" placeholder="Укажите подразделение…"></label>
      <label>Замечание<textarea name="remark" rows="4" placeholder="Укажите дефект, место и известные обмеры…">${h(task.remark)}</textarea></label>
      <label class="upload-zone">${i('upload', 22)}<span><strong>Прикрепить исходные документы</strong><small>PDF, DOCX, TXT, XLSX · до 20 МБ каждый</small></span><input type="file" name="files" multiple accept=".pdf,.docx,.txt,.xlsx"></label>
      ${task.needsReparse ? '<p class="notice">Исходное замечание или объект изменились. Повторите разбор перед уточнением.</p>' : ''}
      ${inlineError}
      <div class="form-actions"><button class="button secondary" type="submit" name="intent" value="save">Сохранить</button>
        <button class="button primary" type="submit" name="intent" value="parse">Разобрать замечание</button></div>
      ${demo ? '<p class="muted small">В учебном режиме разбор по тексту ведёт к ручному сценарию. Для примера разбора акта откройте «Типовые задания».</p>' : ''}
    </form>
    ${task.files.length ? `<div class="card attached"><h3>Документы задачи</h3>${task.files.map((file) => `<div class="list-line"><span>${i('file')} ${h(file.name)}</span><div>${button('Фрагмент', 'fragment', { id: file.id, style: 'compact' })}${button('Открыть', 'open-file', { id: file.id, style: 'compact', icon: 'ext' })}</div></div>`).join('')}</div>` : ''}
  </section>`;
}

function defectStatus(defect) {
  if (defect.activeVersion) return ['Рассчитано', 'success', 'check'];
  if (defect.deferred) return ['Нужно заключение', 'warning', 'alert'];
  if (defect.confirmed) return ['Уточнено', 'success', 'check'];
  return defect.qty ? ['Подтвердить', 'warning', 'target'] : ['Нужен обмер', 'neutral', 'ruler'];
}

function defectsView(state, defect) {
  const { task } = state;
  const calculated = task.defects.filter((item) => item.activeVersion).length;
  const done = calculated || task.defects.filter(defectReady).length;
  return `<section class="workspace-section defects-section">
    <div class="section-title defects-title"><h2>Дефекты задачи <span class="count">${task.defects.length}</span></h2>
      <div class="completion"><span class="meter" aria-hidden="true"><span style="width:${100 * done / task.defects.length}%"></span></span><span>${calculated ? 'Рассчитано' : 'Уточнено'} ${done} из ${task.defects.length}</span></div>
    </div>
    <div class="defect-list" role="group" aria-label="Дефекты задачи">
      ${task.defects.map((item, index) => {
        const [label, tone, glyph] = defectStatus(item);
        const selected = item.id === defect.id;
        return `<button type="button" class="defect-card${selected ? ' selected' : ''}" aria-pressed="${selected}" data-action="defect" data-id="${h(item.id)}">
          <span class="defect-index">${String(index + 1).padStart(2, '0')}</span>
          <strong>${h(item.title)}</strong><small>${h(item.location)}</small>
          ${pill(label, tone, glyph)}
        </button>`;
      }).join('')}
    </div>
    <div class="dialog-heading"><div class="agent-mark">${i('spark', 20)}</div><div><h2>Диалог по дефекту</h2><p>${h(defect.title)}</p></div>
      ${button('История', 'history', { style: 'quiet compact', icon: 'history' })}
    </div>
    ${clarification(state, defect)}
    ${task.messages.length ? `<div class="chat-thread">${task.messages.slice(-2).map((item) => `<div class="user-message">${h(item.text)}</div><div class="agent-message">${i('spark', 16)}<p>${h(item.answer)}</p></div>`).join('')}</div>` : ''}
    <form class="composer" data-form="message">
      <textarea name="text" rows="2" placeholder="Уточните условие работ или задайте вопрос…" aria-label="Сообщение агенту"></textarea>
      <div class="composer-actions">${iconButton('Прикрепить документ', 'attach', 'clip')}
        <span class="composer-note">Сообщение по выбранному дефекту</span>
        <button class="button send" type="submit" aria-label="Отправить сообщение">${i('send', 20)}</button>
      </div>${inlineError}
    </form>
  </section>`;
}

function clarification(state, defect) {
  const { task } = state;
  const allDone = task.defects.every(defectReady);
  const canCalculateDefect = task.defectWorkflow && task.defects.length > 1 && defectReady(defect);
  const onFile = defect.sourceId && task.files.find((file) => file.id === defect.sourceId);
  const source = onFile && `<button type="button" class="inline-source" data-action="source-evidence" data-id="${h(onFile.id)}">${i('file', 15)} Стр. ${h(defect.page)} акта ${i('ext', 13)}</button>`;
  return `<article class="card clarification">
    <div class="question-label"><span></span>${defect.confirmed ? 'Обмер подтверждён' : defect.deferred ? 'Ожидается заключение' : 'Требуется уточнение'}</div>
    <h3>${defect.confirmed ? 'Исходные параметры проверены' : defect.qty ? 'Подтвердите площадь повреждения' : 'Укажите обмер и способ ремонта'}</h3>
    <p>${defect.confirmed ? h(defect.basis) : defect.qty ? 'Сверьте значение из акта осмотра. Оно будет использовано для расчёта объёмов работ.' : 'Добавьте измеренное значение и основание. При недостатке данных запросите заключение специалиста.'}</p>
    <div class="measure">
      <span class="measure-icon">${i('ruler', 21)}</span>
      <div><small>${defect.unit === 'м²' ? 'Площадь повреждения' : 'Объём работ'}</small><strong>${defect.qty ? number(defect.qty) + ' <span>' + h(defect.unit) + '</span>' : 'Нет данных'}</strong></div>
      ${source || ''}
    </div>
    ${defect.solution ? `<div class="solution"><span>Способ ремонта</span><strong>${h(defect.solution)}</strong></div>` : ''}
    <div class="clarification-actions">
      ${canCalculateDefect ? button(defect.activeVersion ? 'Результат по дефекту' : 'Рассчитать дефект', 'defect-calculation', { id: defect.id, style: 'primary', icon: 'table' }) : ''}
      ${allDone && !state.scope ? button('Открыть ВОР', 'stage', { id: 2, style: canCalculateDefect ? 'secondary' : 'primary', icon: 'table' }) : ''}
      ${!defect.confirmed && defect.qty && defect.solution && !defect.deferred ? button('Подтвердить значение', 'confirm-measure', { id: defect.id, style: 'primary', icon: 'check' }) : ''}
      ${button(defect.qty ? 'Уточнить обмер' : 'Ввести обмер', 'measure', { id: defect.id, style: defect.qty ? 'secondary' : 'primary', icon: 'edit' })}
      ${!defect.qty && !defect.deferred ? button('Нужно заключение', 'defer', { id: defect.id, style: 'quiet' }) : ''}
      ${!state.scope && defect.confirmed && !allDone ? button('К следующему уточнению', 'next-defect', { style: 'quiet' }) : ''}
    </div>
  </article>`;
}

function tableBody(rows, cols) {
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="Строки документа"><table><thead><tr>${cols.map((name) => '<th scope="col">' + name + '</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function worView(state) {
  const task = calculationScope(state.task, state.scope);
  const ready = task.rows.length > 0 && task.rows.every(rowReady) && task.defects.every(defectReady);
  return `<section class="workspace-section">
    <div class="section-title"><div><h2>Ведомость объёмов работ</h2><p>Сверьте состав, количество и основание по каждой позиции.</p></div>
      ${button('Добавить работу', 'work', { icon: 'plus' })}</div>
    ${task.rows.length ? tableBody(task.rows.map((row) => `<tr><td><strong>${h(row.title || 'Работа не выбрана')}</strong><small>${h(task.defects.find((item) => item.id === row.defectId)?.title)}</small></td>
      <td class="numeric">${number(row.qty)} ${h(row.unit)}</td><td>${h(row.basis) || pill('Уточнить', 'warning')}</td>
      <td><div class="row-actions">${iconButton('Изменить позицию', 'work', 'edit', row.id)}${iconButton('Исключить позицию', 'remove-work', 'x', row.id)}</div></td></tr>`),
      ['Работа', 'Объём', 'Основание', 'Действия']) : '<p class="card empty">Добавьте хотя бы одну работу.</p>'}
    <div class="card stage-submit"><div><strong>${task.worConfirmed ? 'ВОР подтверждена' : ready ? 'Позиции готовы к подтверждению' : 'В ВОР есть незаполненные позиции'}</strong>
      <p>${ready ? 'После подтверждения можно проверить нормы и цены.' : 'Заполните объём, единицу и основание всех строк.'}</p></div>
      ${task.worConfirmed ? button('К расценкам', 'stage', { id: 3, style: 'primary' }) : button('Подтвердить ВОР', 'confirm-wor', { style: 'primary', icon: 'check', disabled: !ready })}</div>
  </section>`;
}

function rateView(state) {
  const task = calculationScope(state.task, state.scope);
  const confirmed = task.rows.filter(priceReady).length;
  const ready = task.settings.checked && task.rows.length > 0 && confirmed === task.rows.length && !task.activeVersion;
  return `<section class="workspace-section">
    <div class="section-title"><div><h2>Нормы и цены</h2><p>Подтверждено ${confirmed} из ${task.rows.length} позиций</p></div>${button('Условия расчёта', 'profile', { icon: 'settings' })}</div>
    <div class="card rate-profile"><span class="measure-icon">${i('coins', 21)}</span><div><strong>${h(task.settings.base)} · ${h(task.settings.method)}</strong><small>${h(task.settings.region)} · ${h(task.settings.period)}</small></div>
      ${task.settings.checked ? pill('Профиль проверен', 'success', 'check') : pill('Проверить профиль', 'warning', 'alert')}</div>
    ${tableBody(task.rows.map((row) => `<tr><td><strong>${h(row.title)}</strong><small>${number(row.qty)} ${h(row.unit)}</small></td>
      <td class="numeric">${row.price ? money(row.price) : '—'}</td>
      <td>${priceReady(row) ? pill('Подтверждена', 'success', 'check') : pill(row.price ? 'На проверке' : 'Нужна цена', 'warning')}</td>
      <td>${button(row.priceConfirmed ? 'Изменить' : 'Проверить', 'price', { id: row.id, style: 'compact' })}</td></tr>`), ['Работа', 'За единицу', 'Статус', 'Действия'])}
    <div class="card stage-submit"><div><strong>Проект сметы</strong><p>${task.activeVersion ? 'Актуальный расчёт сохранён.' : ready ? 'Подтвердите условия перед расчётом.' : 'Проверьте профиль и подтвердите цены всех работ.'}</p></div>
      ${task.activeVersion ? button('Открыть результат', 'stage', { id: 4, style: 'primary' }) : button('Рассчитать смету', 'calculate', { style: 'primary', disabled: !ready })}</div>
  </section>`;
}

export function shownVersion(state) {
  const scope = calculationScope(state.task, state.scope);
  return scope.versions.find((item) => item.id === state.version) ??
    scope.versions.find((item) => item.id === scope.activeVersion) ?? scope.versions[0];
}

function nextCalculationCard(task, defectId) {
  const next = nextUncalculatedDefect(task, defectId);
  const done = task.defects.filter((defect) => defect.activeVersion).length;
  return `<div class="card next-calculation">
    <span class="agent-mark">${i('check', 20)}</span>
    <div><strong>Расчёт дефекта сохранён</strong>
    <p>${next ? `Следующий: ${h(next.title)} · рассчитано ${done} из ${task.defects.length}` : 'Все дефекты рассчитаны. Можно сформировать общую смету.'}</p></div>
    ${next ? button('Следующий дефект', 'next-calculation', { style: 'primary' }) :
      button('К общей смете', 'task-calculation', { style: 'primary' })}
  </div>`;
}

function resultView(state) {
  const task = calculationScope(state.task, state.scope);
  const version = shownVersion(state);
  if (!version) return '<section class="workspace-section empty"><h2>Расчётов пока нет</h2></section>';
  const current = version.id === task.activeVersion;
  const isEstimate = state.resultTab === 'estimate';
  const resources = version.resources ?? [];
  return `<section class="workspace-section">
    <div class="section-title"><div><h2>Результат расчёта</h2><p>Версия ${version.number} · ${date(version.date)}</p></div>
      <label class="version-select"><span class="sr-only">Версия расчёта</span><select name="version">${task.versions.map((item) => `<option value="${h(item.id)}" ${item.id === version.id ? 'selected' : ''}>Версия ${item.number}${item.id === task.activeVersion ? ' · актуальная' : ''}</option>`).join('')}</select></label></div>
    ${!current ? `<div class="notice">${i('info')} <span>${task.activeVersion ? 'Архивная версия доступна для просмотра и экспорта.' : 'После расчёта данные изменились. Для новой проверки пересчитайте смету.'}</span></div>` : ''}
    ${current && version.defectId && state.task.defectWorkflow ? nextCalculationCard(state.task, version.defectId) : ''}
    <div class="card result-summary"><div><span>Сумма проекта сметы</span><strong>${money(version.total)}</strong></div>
      ${pill(version.reviewed ? 'Проверено специалистом' : 'Черновик', version.reviewed ? 'success' : 'draft', version.reviewed ? 'check' : undefined)}</div>
    <div class="tab-strip" aria-label="Листы результата" role="group">${[['estimate','Проект сметы'],['dv','Дефектная ведомость'],['resources','Ресурсный расчёт']].map(([key, text]) => `<button type="button" data-action="result-tab" data-id="${key}" aria-pressed="${state.resultTab === key}">${text}</button>`).join('')}</div>
    ${state.resultTab === 'resources'
      ? resources.length
        ? tableBody(resources.map((row) => `<tr><td>${h(row.title)}</td><td>${number(row.qty)} ${h(row.unit)}</td><td>${money(row.price)}</td><td>${h(row.basis)}</td></tr>`), ['Ресурс', 'Расход', 'Цена', 'Основание'])
        : '<div class="card empty">В этой версии нет подтверждённого ресурсного расчёта.</div>'
      : tableBody(version.rows.map((row) => `<tr><td><strong>${h(row.title)}</strong></td><td class="numeric">${number(row.qty)} ${h(row.unit)}</td>
        <td>${button(isEstimate ? money(row.amount) : 'Обоснование', 'basis', { id: row.id, style: 'link' })}</td></tr>`), ['Работа', 'Объём', isEstimate ? 'Сумма' : 'Основание'])}
    <div class="card stage-submit"><div><strong>${version.reviewed ? 'Проверка зафиксирована' : 'Проверка специалистом'}</strong>
      <p>${version.reviewed ? 'Выгрузка включает отметку о проверке.' : 'Сверьте состав работ, обмеры, источники цен и профиль.'}</p></div>
      ${current && !version.reviewed ? button('Зафиксировать проверку', 'review', { style: 'primary', icon: 'check' }) : button('Скачать Excel', 'export-menu', { icon: 'download' })}</div>
  </section>`;
}

export function fileExcerpt(task, defect, file, page) {
  if (file.demo) {
    const sample = task.defects.find((item) => item.page === page);
    return sample ? { page, quote: sample.quote, title: sample.title } : { page, quote: 'Акт осмотра производственного корпуса № 2. Материалы обследования фасада.', title: 'Общие сведения' };
  }
  return { page, quote: defect?.quote || file.excerpt, title: defect?.title || file.name };
}

function docPreview(task, defect, file, page) {
  const excerpt = fileExcerpt(task, defect, file, page);
  return `<div class="paper">
    <div class="paper-meta"><span>${file.demo ? 'АКТ ОСМОТРА' : h(file.kind)}</span><span>${file.demo ? '№ 041 / 26' : h(page || '')}</span></div>
    <div class="paper-rule"></div>
    <strong>${file.demo ? 'Результаты обследования' : h(excerpt.title)}</strong>
    <p>${h(task.object || file.name)}</p>
    ${excerpt.quote ? `<div class="paper-highlight"><span>${h(excerpt.title)}</span><p>${h(excerpt.quote)}</p></div>` : ''}
    <div class="paper-footer"><span>${file.demo ? 'Учебный документ' : 'Извлечённый фрагмент'}</span><span>${h(page || '')}</span></div>
  </div>`;
}

function inspector(state, defect) {
  const { task } = state;
  const scope = calculationScope(task, state.scope);
  const result = state.stage === 4 && shownVersion(state);
  const context = result ? { ...task, ...result } : task;
  const file = (defect && context.files.find((file) => file.id === defect.sourceId)) ?? context.files[0];
  const page = state.previewPage ?? defect?.page ?? file?.from ?? 1;
  return `<aside class="inspector" aria-label="Основания и документы">
    <div class="inspector-head"><span class="inspector-icon">${i('layers', 18)}</span><h2>Контекст задачи</h2></div>
    <div class="tab-strip inspector-tabs" role="group" aria-label="Контекст задачи">${[['source','Источник'],['docs','Документы']].map(([key, text]) => `<button type="button" data-action="inspector" data-id="${key}" aria-pressed="${state.inspector === key}">${text}</button>`).join('')}</div>
    <div class="inspector-body">
      ${state.inspector === 'docs' ? `
        <h3>Готовность документов</h3>
        <div class="doc-status"><span>Дефектная ведомость</span>${pill(scope.worConfirmed ? 'Готова' : 'Черновик', scope.worConfirmed ? 'success' : 'draft')}</div>
        <div class="doc-status"><span>Проект сметы</span>${pill(result || scope.activeVersion ? 'Сохранён' : 'Ожидает расчёта', result || scope.activeVersion ? 'success' : 'neutral')}</div>
        <div class="doc-status"><span>Ресурсный расчёт</span>${pill(result?.resources?.length ? 'Готов' : 'Нет данных', result?.resources?.length ? 'success' : 'neutral')}</div>
        ${button('Версии и изменения', 'history', { icon: 'history' })}
      ` : file ? `
        <div class="file-card">
          <div class="file-heading"><span class="file-icon">${i('file', 20)}</span><div><strong>${h(file.name)}</strong><small>${h(file.kind)}${file.pages ? ' · ' + file.pages + ' стр.' : ''}</small></div>${iconButton('Открыть источник', 'open-file', 'ext', file.id)}</div>
          <div class="paper-wrap">${docPreview(context, defect, file, page)}</div>
          ${file.pages ? `<div class="pagination"><button type="button" class="icon-button" data-action="preview-page" data-id="${page - 1}" aria-label="Предыдущая страница" ${page <= 1 ? 'disabled' : ''}>${i('left', 16)}</button><span>Страница ${page} из ${file.pages}</span><button type="button" class="icon-button" data-action="preview-page" data-id="${page + 1}" aria-label="Следующая страница" ${page >= file.pages ? 'disabled' : ''}>${i('right', 16)}</button></div>` : ''}
        </div>
        ${defect?.quote ? `<div class="excerpt"><h3>${i('quote', 16)} Фрагмент из замечания</h3><blockquote>«${h(defect.quote)}»</blockquote></div>` : ''}
      ` : '<div class="empty inspector-empty">Прикрепите акт или добавьте текст замечания в исходных данных.</div>'}
      <div class="context-base"><span class="base-icon">${i('book', 17)}</span><div><strong>Расчётная база</strong><span>${h((result?.profile || task.settings).base)} · ${h((result?.profile || task.settings).period)}</span></div></div>
    </div>
  </aside>`;
}

function journal(state) {
  return `<section class="subpage">
    <div class="section-title"><div><h1>Журнал задач</h1><p>Найдите задачу и продолжите работу с последней версии.</p></div>${button('Новая задача', 'new', { style: 'primary', icon: 'plus' })}</div>
    <div class="journal-filter"><label class="search-field">${i('search')}<input type="search" name="journal-search" aria-label="Поиск по задачам" placeholder="Номер, название, объект или подразделение…" value="${h(state.query)}"></label>
      <label><span class="sr-only">Статус задач</span><select name="journal-status">${options(['Все статусы', 'В работе', 'Готов расчёт', 'Проверено'], state.filter)}</select></label></div>
    <div id="journal-list">${journalRows(state)}</div>
  </section>`;
}

export function journalRows(state) {
  const query = state.query.trim().toLocaleLowerCase('ru');
  const tasks = state.tasks.map((task) => {
    const active = task.versions.find((item) => item.id === task.activeVersion);
    return { task, status: active?.reviewed ? 'Проверено' : active ? 'Готов расчёт' : 'В работе' };
  }).filter(({ task, status }) => {
    const haystack = [task.id, task.title, task.object, task.department, task.remark].join(' ').toLocaleLowerCase('ru');
    return haystack.includes(query) && (state.filter === 'Все статусы' || state.filter === status);
  });
  return tasks.length ? tableBody(tasks.map(({ task, status }) => `<tr><td><button class="task-link" type="button" data-action="open-task" data-id="${h(task.id)}">${h(task.title)}</button><small>${h(task.id)} · ${h(task.object || 'Объект не указан')}</small></td>
    <td>${pill(status, status === 'В работе' ? 'draft' : 'success')}</td><td>${date(task.updatedAt)}</td><td>${task.versions.length}</td></tr>`), ['Задача', 'Статус', 'Обновлено', 'Версии'])
    : '<div class="card empty">Задачи по этим параметрам не найдены.</div>';
}

function referencePage(state) {
  const region = state.page === 'regions';
  if (region && !state.task) return '<section class="subpage"><h1>Региональные данные</h1><p class="empty">Создайте задачу, чтобы выбрать базу, регион и период.</p></section>';
  return `<section class="subpage">
    <div class="section-title"><div><h1>${region ? 'Региональные данные' : 'Методика'}</h1>
      <p>${region ? 'Параметры, применяемые в текущей задаче.' : 'Основания и проверки на этапах подготовки документов.'}</p></div></div>
    ${region ? `<div class="card fields"><div class="field-grid"><div><strong>Нормативная база</strong><p>${h(state.task.settings.base)}</p></div><div><strong>Регион и период</strong><p>${h(state.task.settings.region)} · ${h(state.task.settings.period)}</p></div></div>
      ${state.demo ? '<p class="muted">В учебном режиме отображаются параметры примера. Нормы, цены и редакции предоставляет действующий агент.</p>' : ''}</div>`
      : `<div class="card fields"><h2>Проверки перед расчётом</h2><details open><summary>Обмер и основание</summary><p>Каждый объём связан с замечанием, обмером и правилом. Обязательные поля подтверждает специалист.</p></details>
      <details><summary>Расценки и индексы</summary><p>Проверьте применимость нормы, источник цены, регион и период. Неподтверждённая цена требует уточнения.</p></details>
      <details><summary>Коэффициент стеснённости</summary><p>Применимость коэффициента требует основания и отдельного подтверждения специалиста.</p></details></div>`}
  </section>`;
}

function templates(state) {
  return `<section class="subpage"><div class="section-title"><div><h1>Типовые задания</h1><p>Начните с близкого по составу работ случая.</p></div></div>
    ${state.demo ? `<article class="card template-card"><span class="agent-mark">${i('building', 22)}</span><div><h2>Повреждения фасада</h2><p>Учебный акт с тремя дефектами, обмерами и черновиком ВОР.</p></div>${button('Сценарии демо', 'demo-scenarios', { style: 'primary' })}</article>`
      : '<p class="card empty">Подключите каталог утверждённых типовых заданий действующего агента.</p>'}
  </section>`;
}

export const chosenDefect = (state) => {
  if (!state.task) return undefined;
  const version = state.stage === 4 && shownVersion(state);
  const defects = version?.defects ?? state.task.defects;
  return defects.find((item) => item.id === state.defect) ?? defects[0];
};

export function renderApp(state) {
  const defect = chosenDefect(state);
  const workspace = [
    () => sourceForm(state.task, state.demo), () => defectsView(state, defect), () => worView(state),
    () => rateView(state), () => resultView(state)
  ];
  const content = {
    task: () => taskHeader(state) + '<div class="workspace">' + workspace[state.stage]() + inspector(state, defect) + '</div>',
    journal: () => journal(state),
    templates: () => templates(state),
    method: () => referencePage(state),
    regions: () => referencePage(state)
  };
  return sidebar(state) + (state.menu ? '<button class="menu-scrim" data-action="menu" aria-label="Закрыть меню"></button>' : '') +
    '<div class="shell">' + topbar(state) + '<main tabindex="-1" id="main">' + content[state.page]() + '</main></div>';
}
