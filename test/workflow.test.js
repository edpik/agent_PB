import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAgent } from '../public/demo-agent.js';
import { latestStage } from '../public/agent.js';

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
