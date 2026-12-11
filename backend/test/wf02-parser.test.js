const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflowPath = path.resolve(__dirname, '../../n8n/wf01-wf03/WF02.json');
const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
const parserCode = workflow.nodes.find((node) => node.name === '5. Nhận diện đầu mục Điều').parameters.jsCode;
const runParser = new Function('$json', parserCode);

test('WF02 recognizes article headings from normalized input lines', () => {
  const result = runParser({ lines: [
    { number: 1, text: 'Điều 7: Hủy bỏ hợp đồng' },
    { number: 2, text: '1. Bên A có quyền hủy khi bên B vi phạm.' },
    { number: 3, text: 'Điều 8: Giải quyết tranh chấp' },
  ] }).json;

  assert.deepEqual(result.headings, [
    { line: 1, label: '7', title: 'Hủy bỏ hợp đồng' },
    { line: 3, label: '8', title: 'Giải quyết tranh chấp' },
  ]);
});

test('PDF text items are grouped by visual row and ordered left-to-right', async () => {
  const { groupPdfTextRows } = await import('../../frontend/src/utils/documentParser.js');
  const rows = groupPdfTextRows([
    { str: 'Nội dung', transform: [1, 0, 0, 1, 70, 90] },
    { str: 'Điều 1', transform: [1, 0, 0, 1, 20, 100] },
    { str: ':', transform: [1, 0, 0, 1, 60, 100] },
    { str: 'Tiêu đề', transform: [1, 0, 0, 1, 70, 100] },
    { str: '2.', transform: [1, 0, 0, 1, 20, 90] },
  ]);

  assert.deepEqual(rows, ['Điều 1: Tiêu đề', '2. Nội dung']);
});
