import { AgentError, calculationScope, defectReady, priceReady, rowReady, units } from './agent.js';
import { workbook } from './workbook.js';

const storageKey = 'pb-agent-ui-v1';
const stamp = '2026-11-18T10:42:00+07:00';
const title = 'Ремонт фасада корпуса № 2';
const object = 'Производственный корпус № 2';
const remark = 'На фасаде в осях Б–В выявлено отслоение штукатурного слоя на участке 1,20 м². На цоколе имеются трещины. В проёме обнаружена коррозия металлического обрамления.';
export const sampleFilename = 'Акт осмотра № 041.pdf';
const profileDefaults = { base: 'ФСНБ-2022', region: 'Кемеровская область — Кузбасс', period: 'III квартал 2026', method: 'Текущие цены', index: 1, coefficient: 1, indexBasis: '', coefficientBasis: '', checked: false };

const row = (id, defectId, title, qty, unit, basis, price, priceBasis) => ({
  id, defectId, title, qty, unit, basis, price, priceBasis, priceConfirmed: false
});

function sampleTask(id = 'ПБ-041', date = stamp) {
  return {
    id, revision: 1, title, object, department: 'Отдел капитального строительства', remark,
    updatedAt: date, worConfirmed: false, activeVersion: null, versions: [], events: [],
    settings: { ...profileDefaults },
    files: [{ id: 'act', name: sampleFilename, kind: 'PDF', pages: 4, from: 1, to: 4, demo: true }],
    messages: [],
    defects: [
      { id: 'd1', title: 'Отслоение штукатурки', location: 'Наружная стена · оси Б–В', solution: 'Локальное восстановление штукатурного слоя', qty: 1.2, unit: 'м²', page: 2, sourceId: 'act', quote: 'На фасаде в осях Б–В выявлено отслоение штукатурного слоя. Площадь повреждённого участка — 1,20 м².', confirmed: false, deferred: false, basis: '' },
      { id: 'd2', title: 'Трещины в цоколе', location: 'Цоколь · ось Б', solution: 'Расшивка и заделка трещин', qty: 2.4, unit: 'м', page: 3, sourceId: 'act', quote: 'Суммарная длина раскрытых трещин по цоколю — 2,40 м.', confirmed: true, deferred: false, basis: 'Обмер подтверждён по акту, стр. 3' },
      { id: 'd3', title: 'Коррозия металла', location: 'Обрамление проёма · ось В', solution: 'Очистка и защитная обработка металла', qty: null, unit: 'м²', page: 4, sourceId: 'act', quote: 'На металлическом обрамлении обнаружены следы коррозии. Площадь поражения не указана.', confirmed: false, deferred: false, basis: '' }
    ],
    rows: [
      row('r1', 'd1', 'Очистка поверхности от отслоившейся штукатурки', 1.2, 'м²', 'Площадь повреждённого участка', 185, 'Учебный сборник · позиция ДЕМО-01'),
      row('r2', 'd1', 'Восстановление штукатурного слоя', 1.2, 'м²', 'Площадь повреждённого участка', null, ''),
      row('r3', 'd2', 'Расшивка и заделка трещин в цоколе', 2.4, 'м', 'Длина раскрытых трещин', 310, 'Учебный сборник · позиция ДЕМО-02'),
      row('r4', 'd3', 'Очистка и защитная обработка металла', null, 'м²', 'Площадь металлического обрамления', 445, 'Учебный сборник · позиция ДЕМО-03')
    ]
  };
}

function blankTask(id, input) {
  return {
    id, revision: 1, title: input.title?.trim() || 'Новая задача', object: input.object?.trim() ?? '',
    department: '', remark: '', updatedAt: new Date().toISOString(), worConfirmed: false,
    activeVersion: null, versions: [], events: [], settings: { ...profileDefaults },
    files: [], messages: [], defects: [], rows: []
  };
}

function required(text, message) {
  if (typeof text !== 'string' || !text.trim()) throw new AgentError(message);
  return text.trim();
}
function positive(value, message) {
  const num = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) throw new AgentError(message);
  return num;
}
function unit(value) {
  if (!units.includes(value)) throw new AgentError('Выберите единицу измерения.');
  return value;
}
function find(items, id) {
  const item = items.find((entry) => entry.id === id);
  if (!item) throw new AgentError('Запись не найдена.', 404);
  return item;
}

function invalidate(task, { defectIds, wor = false, prices = false, recheckProfile = false } = {}) {
  const affected = (id) => !defectIds || defectIds.includes(id);
  if (wor) task.worConfirmed = false;
  if (prices) for (const row of task.rows.filter((item) => affected(item.defectId))) row.priceConfirmed = false;
  if (recheckProfile) task.settings.checked = false;
  task.activeVersion = null;
  for (const defect of task.defects.filter((item) => affected(item.id))) {
    defect.activeVersion = null;
    if (wor) defect.worConfirmed = false;
  }
}

function commandScope(task, data) {
  if (data.scopeDefectId) find(task.defects, data.scopeDefectId);
  return calculationScope(task, data.scopeDefectId);
}

function upsertWork(task, data) {
  const defect = find(task.defects, data.defectId);
  const old = data.id ? find(task.rows, data.id) : null;
  if (data.scopeDefectId && (defect.id !== data.scopeDefectId || (old && old.defectId !== data.scopeDefectId))) {
    throw new AgentError('Работа относится к другому дефекту.');
  }
  const defectIds = old ? [old.defectId, defect.id] : [defect.id];
  const updated = {
    title: required(data.title, 'Укажите наименование работы.'),
    defectId: defect.id, unit: unit(data.unit),
    qty: positive(data.qty, 'Объём должен быть больше нуля.'),
    basis: required(data.basis, 'Укажите основание объёма.')
  };
  if (old) Object.assign(old, updated, { price: null, priceBasis: '', priceConfirmed: false, custom: true });
  else task.rows.push({ ...updated, id: crypto.randomUUID(), price: null, priceBasis: '', priceConfirmed: false, custom: true });
  invalidate(task, { defectIds, wor: true, recheckProfile: !data.scopeDefectId });
  return old ? 'Изменена позиция ВОР' : 'Добавлена позиция ВОР';
}

const commands = {
  source(task, data, files, blobs) {
    const object = required(data.object, 'Укажите объект.');
    const remark = data.remark?.trim() ?? '';
    if (task.defects.length && (task.object !== object || task.remark !== remark)) {
      invalidate(task, { wor: true, prices: true, recheckProfile: true });
      task.needsReparse = true;
    }
    task.title = required(data.title, 'Укажите название задачи.');
    task.object = object;
    task.department = data.department?.trim() ?? '';
    task.remark = remark;
    for (const file of files) {
      const kind = file.name.split('.').at(-1).toUpperCase();
      if (!['PDF', 'DOCX', 'TXT', 'XLSX'].includes(kind)) throw new AgentError('Выберите PDF, DOCX, TXT или XLSX.');
      if (file.size > 20 * 1024 * 1024) throw new AgentError('Размер одного файла должен быть до 20 МБ.');
      const id = crypto.randomUUID();
      task.files.push({ id, name: file.name, kind, pages: null, from: null, to: null });
      blobs.set(id, file);
    }
    return 'Обновлены исходные данные';
  },
  fragment(task, data) {
    const file = find(task.files, data.id);
    const from = positive(data.from, 'Укажите начальную границу.');
    const to = positive(data.to, 'Укажите конечную границу.');
    if (!Number.isInteger(from) || !Number.isInteger(to) || to < from || (file.pages && to > file.pages)) {
      throw new AgentError('Укажите допустимый диапазон целых чисел.');
    }
    Object.assign(file, { from, to, section: data.section?.trim() ?? '' });
    return 'Выбран фрагмент документа';
  },
  parse(task) {
    if (!task.remark.trim()) throw new AgentError('В демо для разбора добавьте текст замечания или откройте учебный пример.');
    if (task.defects.length && !task.needsReparse) return 'Исходные данные сохранены';
    task.needsReparse = false;
    task.defects = [{
      id: 'manual', title: 'Дефект из замечания', location: task.object, solution: '',
      qty: null, unit: 'м²', page: null, sourceId: null, quote: task.remark, confirmed: false, deferred: false, basis: ''
    }];
    task.rows = [row('manual-1', 'manual', '', null, 'м²', '', null, '')];
    return 'Замечание передано на ручное уточнение';
  },
  measure(task, data) {
    const defect = find(commandScope(task, data).defects, data.id);
    defect.solution = required(data.solution ?? defect.solution, 'Укажите выбранный способ ремонта.');
    defect.qty = positive(data.qty ?? defect.qty, 'Укажите объём больше нуля.');
    defect.unit = unit(data.unit ?? defect.unit);
    defect.basis = required(data.basis ?? defect.basis, 'Укажите основание обмера.');
    Object.assign(defect, { confirmed: true, deferred: false });
    for (const item of task.rows.filter((item) => item.defectId === defect.id && !item.custom)) {
      Object.assign(item, { qty: defect.qty, unit: defect.unit, basis: defect.basis, priceConfirmed: false });
      if (!item.title) item.title = defect.solution;
    }
    invalidate(task, { defectIds: [defect.id], wor: true, recheckProfile: !data.scopeDefectId });
    return 'Подтверждён обмер · ' + defect.title;
  },
  defer(task, data) {
    const defect = find(commandScope(task, data).defects, data.id);
    defect.deferred = true;
    defect.confirmed = false;
    invalidate(task, { defectIds: [defect.id], wor: true, recheckProfile: !data.scopeDefectId });
    return 'Запрошено заключение · ' + defect.title;
  },
  work: upsertWork,
  removeWork(task, data) {
    const item = find(commandScope(task, data).rows, data.id);
    task.rows = task.rows.filter((row) => row.id !== data.id);
    invalidate(task, { defectIds: [item.defectId], wor: true, recheckProfile: !data.scopeDefectId });
    return 'Исключена позиция ВОР';
  },
  confirmWor(task, data = {}) {
    const scope = commandScope(task, data);
    if (task.needsReparse || !scope.defects.length || !scope.defects.every(defectReady) || !scope.rows.length || !scope.rows.every(rowReady)) {
      throw new AgentError('Завершите уточнения и проверьте все строки ВОР.');
    }
    if (data.scopeDefectId) scope.defects[0].worConfirmed = true;
    else {
      task.worConfirmed = true;
      for (const defect of scope.defects) {
        defect.worConfirmed = scope.rows.some((row) => row.defectId === defect.id);
      }
    }
    return 'Подтверждена ведомость работ' + (data.scopeDefectId ? ' · ' + scope.defects[0].title : '');
  },
  price(task, data) {
    const scope = commandScope(task, data);
    if (task.needsReparse || !scope.worConfirmed) throw new AgentError('Сначала подтвердите ВОР.');
    if (!data.confirmed) throw new AgentError('Подтвердите цену и её основание.');
    const item = find(scope.rows, data.id);
    item.price = positive(data.price, 'Цена за единицу должна быть больше нуля.');
    item.priceBasis = required(data.basis, 'Укажите документ или основание цены.');
    item.priceConfirmed = true;
    invalidate(task, { defectIds: [item.defectId], recheckProfile: !data.scopeDefectId });
    return 'Подтверждена цена · ' + item.title;
  },
  checkProfile(task, data) {
    if (task.needsReparse || !commandScope(task, data).worConfirmed) throw new AgentError('Сначала подтвердите ВОР.');
    const profile = {
      base: required(data.base, 'Укажите расчётную базу.'),
      region: required(data.region, 'Укажите регион.'),
      period: required(data.period, 'Укажите период.'),
      method: required(data.method, 'Укажите метод.'),
      coefficient: positive(data.coefficient, 'Коэффициент должен быть больше нуля.'),
      index: 1, indexBasis: '', coefficientBasis: '', checked: true
    };
    if (profile.method === 'Базисно-индексный') {
      profile.index = positive(data.index, 'Укажите положительный индекс.');
      profile.indexBasis = required(data.indexBasis, 'Укажите основание индекса.');
    }
    if (profile.coefficient !== 1) {
      profile.coefficientBasis = required(data.coefficientBasis, 'Укажите основание применимости коэффициента.');
      if (!data.coefficientConfirmed) throw new AgentError('Подтвердите применимость коэффициента.');
    }
    const priceContextChanged = ['base', 'region', 'period', 'method'].some((key) => profile[key] !== task.settings[key]);
    const termsChanged = Object.keys(profile).some((key) => key !== 'checked' && profile[key] !== task.settings[key]);
    if (termsChanged) invalidate(task, { prices: priceContextChanged });
    task.settings = profile;
    return 'Проверены условия расчёта';
  },
  calculate(task, data) {
    const scope = commandScope(task, data);
    if (task.needsReparse || !scope.worConfirmed || !scope.defects.length || !scope.defects.every(defectReady) ||
        !task.settings.checked || !scope.rows.length || !scope.rows.every((row) => rowReady(row) && priceReady(row)) || !data.confirmed) {
      throw new AgentError('Подтвердите ВОР, цены и условия расчёта.');
    }
    const defect = data.scopeDefectId ? scope.defects[0] : null;
    const profile = structuredClone(task.settings);
    const rows = scope.rows.map((item) => ({
      ...item, amount: Math.round(item.qty * item.price * profile.index * profile.coefficient * 100) / 100
    }));
    const total = Math.round(rows.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
    const id = 'v' + (task.versions.length + 1);
    task.versions.unshift({
      id, number: task.versions.length + 1, date: new Date().toISOString(), rows, total, profile,
      title: defect ? task.title + ' · ' + defect.title : task.title, object: task.object,
      remark: defect?.quote ?? task.remark, defects: structuredClone(task.defects),
      ...(defect && { defectId: defect.id }),
      files: structuredClone(task.files), reviewed: false, resources: []
    });
    if (defect) defect.activeVersion = id;
    else task.activeVersion = id;
    return 'Сохранён расчёт · версия ' + task.versions.length + (defect ? ' · ' + defect.title : '');
  },
  review(task, data) {
    const version = find(task.versions, data.id);
    if (task.needsReparse || version.id !== calculationScope(task, version.defectId).activeVersion) {
      throw new AgentError('Для проверки откройте актуальную версию.');
    }
    if (!data.confirmed) throw new AgentError('Подтвердите сверку состава работ, обмеров и цен.');
    version.reviewed = true;
    version.reviewedAt = new Date().toISOString();
    return 'Проверено специалистом · версия ' + version.number;
  },
  message(task, data) {
    const text = required(data.text, 'Введите сообщение.');
    const defect = task.defects.find((entry) => entry.id === data.defectId);
    const answer = defect
      ? 'По дефекту «' + defect.title + '» сведения можно уточнить в карточке обмера. Откройте источник или укажите измеренное значение и основание.'
      : 'Запишите исходное замечание в карточке задачи. В учебном режиме доступен ручной сценарий и готовый пример.';
    task.messages.push({ id: crypto.randomUUID(), text, answer, date: new Date().toISOString() });
    return 'Добавлено сообщение';
  }
};

function sampleAtStage(id, checkpoint) {
  const task = sampleTask(id, new Date().toISOString());
  if (!['work', 'result', 'defect-result'].includes(checkpoint)) return task;

  function apply(type, data) {
    const label = commands[type](task, data);
    task.events.unshift({ label, date: task.updatedAt });
  }
  const scopeDefectId = checkpoint === 'defect-result' ? 'd1' : undefined;
  apply('measure', { id: 'd1', scopeDefectId, basis: 'Обмер подтверждён по учебному акту, стр. 2' });
  if (!scopeDefectId) apply('measure', { id: 'd3', qty: 3, basis: 'Учебный обмер участка: 1,5 × 2 м' });
  if (checkpoint === 'work') return task;

  apply('confirmWor', { scopeDefectId });
  for (const work of calculationScope(task, scopeDefectId).rows) {
    apply('price', { scopeDefectId, id: work.id, price: work.price ?? 600, basis: work.priceBasis || 'Учебный сборник · позиция ДЕМО-04', confirmed: true });
  }
  apply('checkProfile', { ...task.settings, scopeDefectId });
  apply('calculate', { scopeDefectId, confirmed: true });
  return task;
}

function demoStorage() {
  try {
    const storage = globalThis.localStorage;
    storage.getItem(storageKey);
    return storage;
  } catch (error) {
    if (error.name !== 'SecurityError') throw error;
    const records = new Map();
    return {
      getItem: (key) => records.get(key),
      setItem: (key, value) => records.set(key, value)
    };
  }
}

export function createDemoAgent(storage = demoStorage()) {
  const blobs = new Map();
  const read = () => {
    const value = storage.getItem(storageKey);
    return (value ? JSON.parse(value) : [sampleTask()]).map((task) => ({ ...task, defectWorkflow: true }));
  };
  const write = (tasks) => storage.setItem(storageKey, JSON.stringify(tasks));
  return {
    async list() { return read(); },
    async get(id) { return find(read(), id); },
    async create(input) {
      const tasks = read();
      const id = 'ПБ-' + String(42 + tasks.length - 1).padStart(3, '0');
      const task = input.sample ? sampleAtStage(id, input.checkpoint) : blankTask(id, input);
      write([task, ...tasks]);
      return { ...task, defectWorkflow: true };
    },
    async command(task, type, data = {}, files = []) {
      const tasks = read();
      const current = find(tasks, task.id);
      if (current.revision !== task.revision) {
        throw new AgentError('Задача изменена в другом окне. Скачайте свои изменения перед обновлением.', 409);
      }
      if (!Object.hasOwn(commands, type)) throw new AgentError('Действие недоступно.');
      const label = commands[type](current, data, files, blobs);
      current.revision += 1;
      current.updatedAt = new Date().toISOString();
      current.events.unshift({ label, date: current.updatedAt });
      write(tasks);
      return current;
    },
    async export(task, format, id, defectId) {
      const saved = find(read(), task.id);
      return workbook(calculationScope(saved, defectId), format, id && find(saved.versions, id));
    },
    async openFile(file) { return blobs.get(file.id) ?? null; }
  };
}
