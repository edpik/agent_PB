export const stages = ['Исходные данные', 'Уточнение', 'Ведомость работ', 'Расценки', 'Результат'];
export const units = ['м²', 'м³', 'м', 'шт.', 'т', 'кг', 'компл.'];
export const formatNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });
export const formatMoney = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const date = (value) => new Date(value).toLocaleDateString('ru-RU');
export const rowReady = (row) => row.qty > 0 && units.includes(row.unit) && row.basis.trim();
export const defectReady = (defect) => defect.confirmed && !defect.deferred;
export const priceReady = (row) => row.price > 0 && row.priceBasis.trim() && row.priceConfirmed;
export function calculationScope(task, defectId) {
  const versions = task.versions.filter((version) => (version.defectId ?? null) === (defectId ?? null));
  if (!defectId) {
    const individualWorComplete = task.defectWorkflow && task.defects.length > 0 &&
      task.defects.every((defect) => defect.worConfirmed);
    return { ...task, versions, worConfirmed: task.worConfirmed || individualWorComplete };
  }
  const defects = task.defects.filter((defect) => defect.id === defectId);
  return {
    ...task, defects, versions, rows: task.rows.filter((row) => row.defectId === defectId),
    worConfirmed: task.worConfirmed || Boolean(defects[0]?.worConfirmed),
    activeVersion: defects[0]?.activeVersion ?? null
  };
}

export function latestStage(task, defectId) {
  const scope = calculationScope(task, defectId);
  if (task.needsReparse || !scope.defects.length) return 0;
  if (!scope.defects.every(defectReady)) return 1;
  if (!scope.worConfirmed) return 2;
  return scope.activeVersion ? 4 : 3;
}

export function nextUncalculatedDefect(task, defectId) {
  const index = task.defects.findIndex((defect) => defect.id === defectId);
  if (index < 0 || task.needsReparse) return undefined;
  const remaining = task.defects.slice(index + 1).concat(task.defects.slice(0, index));
  return remaining.find((defect) => !defect.activeVersion);
}

export class AgentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function createHttpAgent(base) {
  async function request(path, { method = 'GET', body, revision } = {}) {
    const headers = {};
    if (revision !== undefined) headers['If-Match'] = '"' + revision + '"';
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await fetch(base + path, { method, headers, body, credentials: 'same-origin' });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      throw new AgentError(problem.message ?? 'Не удалось выполнить запрос. Повторите попытку.', response.status);
    }
    return response;
  }

  return {
    list: () => request('/tasks').then((r) => r.json()),
    get: (id) => request('/tasks/' + encodeURIComponent(id)).then((r) => r.json()),
    create: (input) => request('/tasks', { method: 'POST', body: input }).then((r) => r.json()),
    command(task, type, data = {}, files = []) {
      const payload = { type, data };
      let body = payload;
      if (files.length) {
        body = new FormData();
        body.set('command', JSON.stringify(payload));
        for (const file of files) body.append('files', file);
      }
      return request('/tasks/' + encodeURIComponent(task.id) + '/commands', {
        method: 'POST', body, revision: task.revision
      }).then((r) => r.json());
    },
    export(task, format, version, defectId) {
      const query = new URLSearchParams({ format });
      if (version) query.set('version', version);
      else if (defectId) query.set('defectId', defectId);
      return request('/tasks/' + encodeURIComponent(task.id) + '/export?' + query).then((r) => r.blob());
    }
  };
}
