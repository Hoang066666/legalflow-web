const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '../..');

const WORKFLOW_FILES = [
  'n8n/wf01-wf03/WF01.json',
  'n8n/wf01-wf03/WF02.json',
  'n8n/wf01-wf03/WF03.json',
  'n8n/WF04_contract_draft_final.json',
  'n8n/WF05_contract_summary_final.json',
  'n8n/WF06_version_comparison_final.json',
  'n8n/WF07_LEGAL_COLLECTION.json',
  'n8n/WF08_LAW_SUMMARY.json',
  'n8n/WF09_IMPACT_ANALYSIS.json',
  'n8n/WF10_CHECKLIST_VERIFICATION.json',
  'n8n/WF11_DEADLINES_TRACKING.json',
  'n8n/WF12_ALERTS_REPORTING.json',
  'n8n/WF14_MANDATORY_DECLARATIONS.json',
];

test('all 13 n8n workflows are valid JSON and enforce headerAuth on webhook triggers', () => {
  for (const relPath of WORKFLOW_FILES) {
    const raw = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
    const wf = JSON.parse(raw);
    const webhooks = (wf.nodes || []).filter((n) => n.type === 'n8n-nodes-base.webhook');
    assert.ok(webhooks.length >= 1, `${relPath} must define at least one webhook node`);
    for (const wh of webhooks) {
      assert.equal(wh.parameters?.authentication, 'headerAuth', `${relPath} webhook must require headerAuth`);
      assert.equal(
        wh.credentials?.httpHeaderAuth?.name,
        'LegalFlow Webhook Header Auth',
        `${relPath} webhook must attach LegalFlow Webhook Header Auth credential`,
      );
    }
  }
});

test('WF12 excludes dismissed alerts after DB persistence and recomputes Health Score', () => {
  const wf12 = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'n8n/WF12_ALERTS_REPORTING.json'), 'utf8'));
  const step10 = (wf12.nodes || []).find((n) => n.id === 'wf12-node-10');
  assert.ok(step10, 'WF12 node 10 exists');
  const runNode10 = new Function(
    '$input',
    '$',
    step10.parameters.jsCode,
  );
  const res = runNode10(
    {
      first: () => ({ json: { text: '' } }),
    },
    (nodeName) => {
      if (nodeName.startsWith('Bước 07')) {
        return {
          first: () => ({
            json: {
              userId: 'usr-1',
              portfolioStats: { totalContracts: 2 },
              alerts: [
                { id: 'ALT-1', severity: 'critical', status: 'new', title: 'Ignored', recommendation: 'R1' },
                { id: 'ALT-2', severity: 'warning', status: 'new', title: 'Done', recommendation: 'R2' },
                { id: 'ALT-3', severity: 'warning', status: 'new', title: 'Open', recommendation: 'R3' },
              ],
            },
          }),
        };
      }
      if (nodeName.startsWith('Bước 08')) {
        return {
          first: () => ({
            json: {
              persisted_count: 3,
              persisted_statuses: [
                { alertId: 'ALT-1', status: 'dismissed' },
                { alertId: 'ALT-2', status: 'resolved' },
                { alertId: 'ALT-3', status: 'new' },
              ],
            },
          }),
        };
      }
      return { first: () => ({ json: { userId: 'usr-1', recipientEmail: '' } }) };
    },
  );
  const out = res[0].json;
  assert.equal(out.portfolioStats.openAlerts, 1);
  assert.equal(out.portfolioStats.criticalCount, 0);
  assert.equal(out.portfolioStats.warningCount, 1);
  assert.equal(out.portfolioStats.resolvedCount, 1);
  assert.equal(out.portfolioStats.dismissedCount, 1);
  assert.equal(out.portfolioStats.healthScore, 95);
});

test('init.sql and schema.js define consistent dismissed check and legal_recommendation', () => {
  const initSql = fs.readFileSync(path.join(ROOT_DIR, 'backend/database/init.sql'), 'utf8');
  const schemaJs = fs.readFileSync(path.join(ROOT_DIR, 'backend/src/schema.js'), 'utf8');
  assert.match(initSql, /'dismissed'/);
  assert.match(initSql, /legal_recommendation\s+TEXT/i);
  assert.match(initSql, /idx_laws_user_code/);
  assert.match(initSql, /idx_contract_alerts_user_alert_id/);
  assert.match(initSql, /idx_declarations_user_code/);
  assert.match(schemaJs, /legal_recommendation\s+TEXT/i);
  assert.equal(fs.existsSync(path.join(ROOT_DIR, 'n8n/vercel.json')), false);
  const feVercel = fs.readFileSync(path.join(ROOT_DIR, 'frontend/vercel.json'), 'utf8');
  assert.doesNotMatch(feVercel, /103\.82\.37\.245/);
});

test('attachAuth refuses spoofed x-legalflow-service when INTERNAL_API_SECRET is empty', async () => {
  const prevSecret = process.env.INTERNAL_API_SECRET;
  delete process.env.INTERNAL_API_SECRET;
  delete process.env.N8N_WEBHOOK_SECRET;
  try {
    const { attachAuth } = require('../src/auth');
    const headers = { 'x-legalflow-service': 'n8n-internal' };
    const req = {
      ip: '127.0.0.1',
      socket: { remoteAddress: '127.0.0.1' },
      headers,
      get: (name) => headers[String(name).toLowerCase()],
    };
    let nextCalled = false;
    await attachAuth(req, {}, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.user, null);
  } finally {
    if (prevSecret !== undefined) process.env.INTERNAL_API_SECRET = prevSecret;
  }
});

test('mapUpstreamHttpStatus converts upstream 401/403/404/500 to 502 and preserves 400/504', () => {
  const { mapUpstreamHttpStatus } = require('../src/db');
  assert.equal(mapUpstreamHttpStatus(401), 502);
  assert.equal(mapUpstreamHttpStatus(403), 502);
  assert.equal(mapUpstreamHttpStatus(404), 502);
  assert.equal(mapUpstreamHttpStatus(500), 502);
  assert.equal(mapUpstreamHttpStatus(503), 502);
  assert.equal(mapUpstreamHttpStatus(504), 504);
  assert.equal(mapUpstreamHttpStatus(400), 400);
  assert.equal(mapUpstreamHttpStatus(422), 422);
});
