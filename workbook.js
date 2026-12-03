const encoder = new TextEncoder();
const xml = (value) => String(value ?? '')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/[<>&"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char]);
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNs = 'http://schemas.openxmlformats.org/package/2006/relationships';

function checksum(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

function header(size, fields) {
  const block = new Uint8Array(size);
  const view = new DataView(block.buffer);
  for (const [offset, bytes, value] of fields) {
    if (bytes === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
  }
  return block;
}

function zip(files) {
  const contents = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(content);
    const crc = checksum(data);
    const local = header(30, [
      [0, 4, 0x04034b50], [4, 2, 20], [14, 4, crc], [18, 4, data.length],
      [22, 4, data.length], [26, 2, name.length]
    ]);
    const entry = header(46, [
      [0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [16, 4, crc], [20, 4, data.length],
      [24, 4, data.length], [28, 2, name.length], [42, 4, offset]
    ]);
    contents.push(local, name, data);
    directory.push(entry, name);
    offset += local.length + name.length + data.length;
    directorySize += entry.length + name.length;
  }
  const count = Object.keys(files).length;
  return new Blob([...contents, ...directory, header(22, [
    [0, 4, 0x06054b50], [8, 2, count], [10, 2, count], [12, 4, directorySize], [16, 4, offset]
  ])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function sheet(rows) {
  return declaration + '<worksheet xmlns="' + sheetNs + '"><cols><col min="1" max="1" width="56" customWidth="1"/><col min="2" max="8" width="23" customWidth="1"/></cols><sheetData>' +
    rows.map((row) => '<row>' + row.map((cell) => {
      if (typeof cell === 'number' && Number.isFinite(cell)) return '<c><v>' + cell + '</v></c>';
      return '<c t="inlineStr"><is><t xml:space="preserve">' + xml(cell) + '</t></is></c>';
    }).join('') + '</row>').join('') + '</sheetData></worksheet>';
}

export function workbook(task, format, version) {
  const data = version ?? task;
  const rows = data.rows.filter((item) => item.title);
  const status = version?.reviewed ? 'Проверено специалистом' : 'Черновик';
  const heading = [['УЧЕБНЫЙ ПРИМЕР · ' + status], [data.title, data.object], []];
  const sheets = {
    'ДВ': [...heading, ['Работа', 'Ед. изм.', 'Объём', 'Основание'], ...rows.map((r) => [r.title, r.unit, r.qty, r.basis])]
  };
  if (version && format !== 'dv') {
    sheets['ЛСР'] = [...heading, ['Работа', 'Ед. изм.', 'Объём', 'Цена, ₽', 'Сумма, ₽', 'Источник цены'],
      ...rows.map((r) => [r.title, r.unit, r.qty, r.price, r.amount, r.priceBasis]), ['Итого', '', '', '', version.total]];
    if (format === 'all') sheets['ЛРСР'] = [...heading, ['Ресурсные данные отсутствуют в учебном примере']];
  }
  const entries = Object.entries(sheets);
  const relationships = (items) => declaration + '<Relationships xmlns="' + packageNs + '">' + items.join('') + '</Relationships>';
  const rel = (id, type, target) => '<Relationship Id="rId' + id + '" Type="' + officeNs + '/' + type + '" Target="' + target + '"/>';
  const files = {
    '[Content_Types].xml': declaration + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      entries.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>',
    '_rels/.rels': relationships([rel(1, 'officeDocument', 'xl/workbook.xml')]),
    'xl/workbook.xml': declaration + '<workbook xmlns="' + sheetNs + '" xmlns:r="' + officeNs + '"><sheets>' +
      entries.map(([name], i) => '<sheet name="' + xml(name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relationships(entries.map((_, i) => rel(i + 1, 'worksheet', 'worksheets/sheet' + (i + 1) + '.xml')))
  };
  entries.forEach(([, rows], i) => { files['xl/worksheets/sheet' + (i + 1) + '.xml'] = sheet(rows); });
  return zip(files);
}
