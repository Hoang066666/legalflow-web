import { executeWorkflow } from './apiClient.js';

const WEBHOOK_TO_CODE = {
  'legalflow-wf01-v3': 'WF01',
  'legalflow-wf02-v3': 'WF02',
  'legalflow-wf03-groq-v1': 'WF03',
  'wf04-contract-draft-v2': 'WF04',
  'legalflow-wf05-summary-v2': 'WF05',
  'legalflow-wf06-compare': 'WF06',
  'wf07-legal-collection': 'WF07',
  'wf08-law-summary': 'WF08',
  'wf09-impact-analysis': 'WF09',
  'wf10-compliance-check': 'WF10',
  'wf11-deadlines-extract': 'WF11',
  'wf12-alert-ingestion': 'WF12',
  'wf14-declarations-check': 'WF14',
};

export async function callN8nWebhook(webhookPath, payload = {}, timeoutMs = 90000) {
  const cleanPath = String(webhookPath || '').replace(/^\/+/, '');
  const code = WEBHOOK_TO_CODE[cleanPath] || (/^wf\d+/i.test(cleanPath) ? cleanPath.toUpperCase() : null);

  if (!code) {
    throw new Error(`Webhook "${cleanPath}" chưa được đăng ký trong cổng kiểm soát quyền.`);
  }

  return executeWorkflow(code, payload, timeoutMs);
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
