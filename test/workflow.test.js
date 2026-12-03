import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAgent } from '../public/demo-agent.js';
import { calculationScope, latestStage, nextUncalculatedDefect } from '../public/agent.js';

function setup() {
  const values = new Map();
  return createDemoAgent({
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value)
  });
}

async function startPricing(agent) {
  let task = (await agent.list())[0];
  const advance = async (type, data) => task = await agent.command(task, type, data);
  await advance('measure', { id: 'd1', basis: 'Учебный акт, стр. 2' });
  await advance('measure', { id: 'd3', qty: 3, basis: 'Контрольный обмер' });
  await advance('confirmWor');
  return task;
}

test('неполный обмер и неподтверждённая цена блокируют расчёт', async () => {
  const agent = setup();
  const task = (await agent.list())[0];
  assert.equal(latestStage(task), 1);
  await assert.rejects(agent.command(task, 'confirmWor'), { status: 400 });
  await assert.rejects(agent.command(task, 'measure', { id: 'd3', qty: -1, basis: 'Обмер' }), { status: 400 });
  const ready = await startPricing(agent);
  assert.equal(latestStage(ready), 3);
  await assert.rejects(agent.command(ready, 'price', { id: 'r2', price: 600, basis: 'Учебный источник' }), { status: 400 });
  await assert.rejects(agent.command(ready, 'calculate', { confirmed: true }), { status: 400 });
});

test('правка аннулирует согласование, а новая версия сохраняет предыдущую', async () => {
  const agent = setup();
  let task = await startPricing(agent);
  const advance = async (type, data) => task = await agent.command(task, type, data);
  for (const row of task.rows) await advance('price', { id: row.id, price: row.price ?? 600, basis: 'Учебный источник', confirmed: true });
  await assert.rejects(agent.command(task, 'checkProfile', { ...task.settings, coefficient: 1.15 }), { status: 400 });
  await advance('checkProfile', task.settings);
  await advance('calculate', { confirmed: true });
  const previous = task.versions[0];
  assert.equal(previous.total, 3021);
  await advance('review', { id: previous.id, confirmed: true });
  const previousRevision = task;
  await advance('measure', { id: 'd3', qty: 4, basis: 'Уточнённый контрольный обмер' });
  assert.equal(task.activeVersion, null);
  assert.equal(latestStage(task), 2);
  assert.equal(task.versions[0].reviewed, true);
  await assert.rejects(agent.command(previousRevision, 'message', { text: 'Просроченная правка' }), { status: 409 });
  await assert.rejects(agent.command(task, 'review', { id: previous.id, confirmed: true }), { status: 400 });
  await advance('confirmWor');
  await advance('price', { id: 'r4', price: 445, basis: 'Учебный источник', confirmed: true });
  await advance('checkProfile', task.settings);
  await advance('calculate', { confirmed: true });
  assert.equal(task.versions[0].total, 3466);
  assert.equal(task.versions[1].total, previous.total);
  assert.equal(task.versions[0].reviewed, false);
  assert.equal(task.versions[1].reviewed, true);
  const blob = await agent.export(task, 'all', previous.id);
  const signature = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  assert.deepEqual([...signature], [0x50, 0x4b, 3, 4]);
});

test('смена исходного замечания требует повторного разбора', async () => {
  const agent = setup();
  const task = await startPricing(agent);
  const updated = await agent.command(task, 'source', { ...task, remark: 'Новый дефект требует уточнения' });
  assert.equal(latestStage(updated), 0);
  assert.equal(updated.worConfirmed, false);
  const parsed = await agent.command(updated, 'parse');
  assert.equal(latestStage(parsed), 1);
  assert.equal(parsed.defects[0].quote, updated.remark);
  assert.equal(parsed.defects[0].confirmed, false);
});

test('демо открывает выбранный этап, сохраняя исходный пример', async () => {
  const agent = setup();
  const original = (await agent.list())[0];
  const work = await agent.create({ sample: true, checkpoint: 'work' });
  const result = await agent.create({ sample: true, checkpoint: 'result' });

  assert.equal(latestStage(work), 2);
  assert.equal(latestStage(result), 4);
  assert.equal(result.versions[0].total, 3021);
  assert.equal(result.versions[0].reviewed, false);
  assert.equal((await agent.get(original.id)).revision, original.revision);
});

test('последовательный расчёт открывает следующий нерешённый дефект и общую смету', async () => {
  const agent = setup();
  let task = await agent.create({ sample: true, checkpoint: 'defect-result' });
  const advance = async (type, data) => task = await agent.command(task, type, data);
  const first = calculationScope(task, 'd1').versions[0];

  assert.equal(first.total, 942);
  assert.deepEqual(first.rows.map((row) => row.id), ['r1', 'r2']);
  assert.equal(latestStage(task), 1);
  assert.equal(latestStage(task, 'd1'), 4);
  assert.equal(nextUncalculatedDefect(task, 'd1').id, 'd2');
  assert.equal(latestStage(task, 'd2'), 2);

  await advance('confirmWor', { scopeDefectId: 'd2' });
  await assert.rejects(advance('price', { scopeDefectId: 'd2', id: 'r1', price: 185, basis: 'Учебный источник', confirmed: true }), { status: 404 });
  await advance('price', { scopeDefectId: 'd2', id: 'r3', price: 310, basis: 'Учебный источник', confirmed: true });
  await advance('calculate', { scopeDefectId: 'd2', confirmed: true });
  assert.equal(calculationScope(task, 'd2').versions[0].total, 744);
  assert.equal(calculationScope(task, 'd1').activeVersion, first.id);
  assert.equal(nextUncalculatedDefect(task, 'd1').id, 'd3');
  assert.equal(latestStage(task, 'd3'), 1);

  await advance('measure', { scopeDefectId: 'd3', id: 'd3', qty: 3, basis: 'Контрольный обмер' });
  await advance('confirmWor', { scopeDefectId: 'd3' });
  await advance('price', { scopeDefectId: 'd3', id: 'r4', price: 445, basis: 'Учебный источник', confirmed: true });
  await advance('calculate', { scopeDefectId: 'd3', confirmed: true });
  assert.equal(nextUncalculatedDefect(task, 'd3'), undefined);
  assert.equal(latestStage(task), 3);
  assert.deepEqual(calculationScope(task).versions, []);

  await advance('calculate', { confirmed: true });
  assert.equal(calculationScope(task).versions[0].total, 3021);
  assert.equal(latestStage(task), 4);

  await advance('measure', { scopeDefectId: 'd3', id: 'd3', qty: 4, basis: 'Повторный обмер' });
  assert.equal(task.activeVersion, null);
  assert.equal(calculationScope(task, 'd3').activeVersion, null);
  assert.equal(calculationScope(task, 'd1').activeVersion, first.id);
});

test('правка дефекта сохраняет версии остальных дефектов', async () => {
  const agent = setup();
  let task = await agent.create({ sample: true, checkpoint: 'defect-result' });
  const advance = async (type, data) => task = await agent.command(task, type, data);
  const first = calculationScope(task, 'd1').versions[0];
  await advance('review', { id: first.id, confirmed: true });
  await advance('confirmWor', { scopeDefectId: 'd2' });
  await advance('price', { scopeDefectId: 'd2', id: 'r3', price: 310, basis: 'Учебный источник', confirmed: true });
  await advance('calculate', { scopeDefectId: 'd2', confirmed: true });
  const secondId = calculationScope(task, 'd2').activeVersion;

  await advance('measure', { scopeDefectId: 'd1', id: 'd1', qty: 2, basis: 'Новый обмер' });
  assert.equal(latestStage(task, 'd1'), 2);
  assert.equal(calculationScope(task, 'd1').activeVersion, null);
  assert.equal(calculationScope(task, 'd1').versions[0].reviewed, true);
  assert.equal(calculationScope(task, 'd1').versions[0].total, first.total);
  assert.equal(calculationScope(task, 'd2').activeVersion, secondId);
  assert.equal(nextUncalculatedDefect(task, 'd3').id, 'd1');
  await assert.rejects(advance('review', { id: first.id, confirmed: true }), { status: 400 });

  await advance('checkProfile', { ...task.settings, scopeDefectId: 'd2', coefficient: 1.15, coefficientBasis: 'Опытный пример', coefficientConfirmed: true });
  assert.equal(calculationScope(task, 'd2').activeVersion, null);
  assert.equal(calculationScope(task, 'd2').versions[0].id, secondId);
});
