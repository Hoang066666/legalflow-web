import json

system_prompt = (
    "Bạn là chuyên gia rà soát và đối chiếu hợp đồng tiếng Việt. "
    "Nhiệm vụ của bạn là so sánh Phiên bản 1 (V1 - bản gốc) và Phiên bản 2 (V2 - bản sửa đổi) của hợp đồng. "
    "Hãy chỉ ra chính xác các điều khoản được thêm mới, bị xóa bỏ, hoặc bị sửa đổi (giá trị, thời hạn, nghĩa vụ, phạt vi phạm, trách nhiệm), "
    "và đánh giá mức độ tác động rủi ro của các thay đổi đó đối với bên giao kết. "
    "Chỉ dựa trên văn bản được cung cấp, không suy diễn ngoài văn bản. "
    "Bắt buộc trả về định dạng JSON thuần theo schema sau:\n"
    "{\n"
    '  "summary_changes": "Tóm tắt tổng quan những thay đổi quan trọng nhất giữa V1 và V2",\n'
    '  "added_clauses": ["Mô tả nội dung/điều khoản được thêm mới ở V2"],\n'
    '  "removed_clauses": ["Mô tả nội dung/điều khoản có ở V1 nhưng đã bị xóa ở V2"],\n'
    '  "modified_clauses": [\n'
    '    {\n'
    '      "clause": "Tên điều khoản hoặc chủ đề thay đổi",\n'
    '      "v1_content": "Nội dung tại V1",\n'
    '      "v2_content": "Nội dung tại V2",\n'
    '      "impact": "Nhận định ngắn gọn về tác động của sự thay đổi này"\n'
    '    }\n'
    '  ],\n'
    '  "risk_impact": "LOW | MEDIUM | HIGH",\n'
    '  "recommendation": "Khuyến nghị rà soát cho người dùng trước khi ký kết"\n'
    "}"
)

workflow = {
    "name": "LegalFlow — WF06 So sánh Phiên bản Hợp đồng",
    "nodes": [
        {
            "parameters": {
                "httpMethod": "POST",
                "path": "legalflow-wf06-compare",
                "responseMode": "responseNode",
                "options": {}
            },
            "id": "wf06-node-01",
            "name": "01 - Webhook tiếp nhận yêu cầu",
            "type": "n8n-nodes-base.webhook",
            "typeVersion": 2,
            "position": [100, 300]
        },
        {
            "parameters": {
                "jsCode": """const raw = $json.body ?? $json;
return [{
  json: {
    contractIdV1: raw.contractIdV1 || raw.contract_id_v1 || null,
    contractIdV2: raw.contractIdV2 || raw.contract_id_v2 || null,
    contentV1: (raw.contentV1 || raw.content_v1 || '').trim(),
    contentV2: (raw.contentV2 || raw.content_v2 || '').trim(),
    createdBy: raw.createdBy || raw.created_by || 'system'
  }
}];"""
            },
            "id": "wf06-node-02",
            "name": "02 - Chuẩn hóa & Trích xuất dữ liệu",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [320, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "options": {"caseSensitive": True, "leftValue": ""},
                    "conditions": [
                        {
                            "id": "cond-both-versions-provided",
                            "leftValue": "={{ Boolean(($json.contentV1 || $json.contractIdV1) && ($json.contentV2 || $json.contractIdV2)) }}",
                            "rightValue": True,
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf06-node-03",
            "name": "03 - Kiểm tra dữ liệu đầu vào",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [540, 300]
        },
        {
            "parameters": {
                "jsCode": """return [{
  json: {
    success: false,
    statusCode: 400,
    error: "Dữ liệu không hợp lệ: Yêu cầu cung cấp đầy đủ thông tin của cả phiên bản 1 (contentV1/contractIdV1) và phiên bản 2 (contentV2/contractIdV2)."
  }
}];"""
            },
            "id": "wf06-node-03-err",
            "name": "03b - Báo lỗi đầu vào (400)",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [780, 500]
        },
        {
            "parameters": {
                "conditions": {
                    "options": {"caseSensitive": True, "leftValue": ""},
                    "conditions": [
                        {
                            "id": "cond-need-db-v1-v2",
                            "leftValue": "={{ Boolean((!$json.contentV1 && $json.contractIdV1) || (!$json.contentV2 && $json.contractIdV2)) }}",
                            "rightValue": True,
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf06-node-04",
            "name": "04 - Cần truy vấn DB không?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [780, 200]
        },
        {
            "parameters": {
                "operation": "executeQuery",
                "query": "SELECT id, preview_content FROM contract_drafts WHERE id IN ('{{ $json.contractIdV1 || '' }}', '{{ $json.contractIdV2 || '' }}');"
            },
            "id": "wf06-node-05",
            "name": "05 - Truy vấn V1 & V2 từ PostgreSQL",
            "type": "n8n-nodes-base.postgres",
            "typeVersion": 2.5,
            "position": [1020, 100],
            "credentials": {
                "postgres": {
                    "id": "",
                    "name": "Postgres account"
                }
            }
        },
        {
            "parameters": {
                "jsCode": """const prev = $('04 - Cần truy vấn DB không?').first()?.json || {};
const rows = $input.all().map(item => item.json);

const rowMap = {};
for (const r of rows) {
  if (r && r.id) rowMap[r.id] = r.preview_content || '';
}

const finalV1 = prev.contentV1 || (prev.contractIdV1 ? rowMap[prev.contractIdV1] : '');
const finalV2 = prev.contentV2 || (prev.contractIdV2 ? rowMap[prev.contractIdV2] : '');

if (!finalV1 || !finalV2) {
  return [{
    json: {
      success: false,
      statusCode: 404,
      error: `Không tìm thấy đủ nội dung cho hai phiên bản từ cơ sở dữ liệu (V1: ${prev.contractIdV1 || 'trực tiếp'}, V2: ${prev.contractIdV2 || 'trực tiếp'}).`
    }
  }];
}

return [{
  json: {
    contractIdV1: prev.contractIdV1,
    contractIdV2: prev.contractIdV2,
    contentV1: finalV1.trim(),
    contentV2: finalV2.trim(),
    createdBy: prev.createdBy
  }
}];"""
            },
            "id": "wf06-node-06",
            "name": "06 - Ghép nội dung V1 & V2 từ DB",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [1240, 100]
        },
        {
            "parameters": {
                "conditions": {
                    "options": {"caseSensitive": True, "leftValue": ""},
                    "conditions": [
                        {
                            "id": "cond-db-not-found",
                            "leftValue": "={{ $json.statusCode === 404 }}",
                            "rightValue": True,
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf06-node-07",
            "name": "07 - Kiểm tra kết quả truy vấn DB",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [1460, 100]
        },
        {
            "parameters": {
                "jsCode": """const item = $input.first()?.json || {};
const v1 = (item.contentV1 || '').trim();
const v2 = (item.contentV2 || '').trim();

if (v1.length < 20 || v2.length < 20) {
  return [{
    json: {
      success: false,
      statusCode: 422,
      error: 'Nội dung của cả hai phiên bản phải có tối thiểu 20 ký tự để thực hiện đối chiếu.'
    }
  }];
}

if (v1 === v2) {
  return [{
    json: {
      success: false,
      statusCode: 422,
      error: 'Hai phiên bản hoàn toàn giống nhau (100% trùng khớp), không có điểm thay đổi nào.'
    }
  }];
}

// Tính thống kê dòng diff cơ bản
const linesV1 = v1.split(/\\r?\\n/).map(l => l.trim()).filter(Boolean);
const linesV2 = v2.split(/\\r?\\n/).map(l => l.trim()).filter(Boolean);
const setV1 = new Set(linesV1);
const setV2 = new Set(linesV2);

const addedLinesCount = linesV2.filter(l => !setV1.has(l)).length;
const removedLinesCount = linesV1.filter(l => !setV2.has(l)).length;

const safeV1 = v1.length > 10000 ? v1.substring(0, 10000) + '\\n...(rút gọn)...' : v1;
const safeV2 = v2.length > 10000 ? v2.substring(0, 10000) + '\\n...(rút gọn)...' : v2;

const systemPrompt = `""" + system_prompt + """`;

const userPayload = {
  diff_overview: {
    v1_lines: linesV1.length,
    v2_lines: linesV2.length,
    added_or_modified_lines: addedLinesCount,
    removed_or_modified_lines: removedLinesCount
  },
  version_1_original: safeV1,
  version_2_revised: safeV2
};

return [{
  json: {
    contractIdV1: item.contractIdV1,
    contractIdV2: item.contractIdV2,
    createdBy: item.createdBy,
    diffStats: {
      v1Lines: linesV1.length,
      v2Lines: linesV2.length,
      addedOrModifiedLines: addedLinesCount,
      removedOrModifiedLines: removedLinesCount
    },
    request: {
      model: 'qwen2.5:3b',
      stream: false,
      format: 'json',
      options: { temperature: 0 },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(userPayload) }
      ]
    }
  }
}];"""
            },
            "id": "wf06-node-08",
            "name": "08 - Tiền xử lý & Tính toán Diff sơ bộ",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [1700, 240]
        },
        {
            "parameters": {
                "conditions": {
                    "options": {"caseSensitive": True, "leftValue": ""},
                    "conditions": [
                        {
                            "id": "cond-preprocess-err",
                            "leftValue": "={{ $json.statusCode === 422 }}",
                            "rightValue": True,
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf06-node-09",
            "name": "09 - Kiểm tra tiền xử lý",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [1920, 240]
        },
        {
            "parameters": {
                "method": "POST",
                "url": "http://172.18.0.1:11434/api/chat",
                "sendBody": True,
                "specifyBody": "json",
                "jsonBody": "={{ JSON.stringify($json.request) }}",
                "options": {
                    "timeout": 180000
                }
            },
            "id": "wf06-node-10",
            "name": "10 - Gọi Ollama AI (So sánh & Phân tích)",
            "type": "n8n-nodes-base.httpRequest",
            "typeVersion": 4.2,
            "position": [2140, 200]
        },
        {
            "parameters": {
                "jsCode": """const raw = $input.first()?.json;
const prepNode = $('08 - Tiền xử lý & Tính toán Diff sơ bộ').first()?.json || {};

const contentStr = raw?.message?.content;
if (!contentStr || typeof contentStr !== 'string') {
  return [{
    json: {
      success: false,
      statusCode: 502,
      error: 'Ollama không trả về nội dung phân tích so sánh hợp lệ.'
    }
  }];
}

let parsed;
try {
  parsed = JSON.parse(contentStr);
} catch (e) {
  return [{
    json: {
      success: false,
      statusCode: 502,
      error: 'Phản hồi từ AI không đúng định dạng JSON chuẩn.'
    }
  }];
}

return [{
  json: {
    success: true,
    contractIdV1: prepNode.contractIdV1 || null,
    contractIdV2: prepNode.contractIdV2 || null,
    summaryChanges: parsed.summary_changes || 'Đã hoàn tất đối chiếu hai phiên bản.',
    addedClauses: Array.isArray(parsed.added_clauses) ? parsed.added_clauses : [],
    removedClauses: Array.isArray(parsed.removed_clauses) ? parsed.removed_clauses : [],
    modifiedClauses: Array.isArray(parsed.modified_clauses) ? parsed.modified_clauses : [],
    riskImpact: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.risk_impact) ? parsed.risk_impact : 'MEDIUM',
    recommendation: parsed.recommendation || 'Cần kiểm tra kỹ các điều khoản thay đổi trước khi ký.',
    diffStats: prepNode.diffStats || {},
    modelName: prepNode.request?.model || 'qwen2.5:3b',
    createdBy: prepNode.createdBy || 'system'
  }
}];"""
            },
            "id": "wf06-node-11",
            "name": "11 - Chuẩn hóa & Parse kết quả AI",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [2360, 200]
        },
        {
            "parameters": {
                "conditions": {
                    "options": {"caseSensitive": True, "leftValue": ""},
                    "conditions": [
                        {
                            "id": "cond-ai-ok",
                            "leftValue": "={{ Boolean($json.success) }}",
                            "rightValue": True,
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf06-node-12",
            "name": "12 - Kiểm tra kết quả AI",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [2580, 200]
        },
        {
            "parameters": {
                "operation": "executeQuery",
                "query": """INSERT INTO contract_comparisons (
  id,
  contract_id_v1,
  contract_id_v2,
  summary_changes,
  added_clauses,
  removed_clauses,
  modified_clauses,
  risk_impact,
  diff_stats,
  model_name,
  created_by
) VALUES (
  'COMP-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8)),
  NULLIF('{{ $json.contractIdV1 || '' }}', ''),
  NULLIF('{{ $json.contractIdV2 || '' }}', ''),
  '{{ $json.summaryChanges.replace(/'/g, "''") }}',
  '{{ JSON.stringify($json.addedClauses).replace(/'/g, "''") }}'::jsonb,
  '{{ JSON.stringify($json.removedClauses).replace(/'/g, "''") }}'::jsonb,
  '{{ JSON.stringify($json.modifiedClauses).replace(/'/g, "''") }}'::jsonb,
  '{{ $json.riskImpact }}',
  '{{ JSON.stringify($json.diffStats).replace(/'/g, "''") }}'::jsonb,
  '{{ $json.modelName }}',
  '{{ $json.createdBy }}'
)
RETURNING *;"""
            },
            "id": "wf06-node-13",
            "name": "13 - Lưu kết quả so sánh vào PostgreSQL",
            "type": "n8n-nodes-base.postgres",
            "typeVersion": 2.5,
            "position": [2800, 140],
            "credentials": {
                "postgres": {
                    "id": "",
                    "name": "Postgres account"
                }
            }
        },
        {
            "parameters": {
                "jsCode": """const input = $input.first()?.json || {};
const aiData = $('11 - Chuẩn hóa & Parse kết quả AI').first()?.json || {};

if (input.success === false) {
  return [{
    json: {
      success: false,
      statusCode: input.statusCode || 500,
      error: input.error
    }
  }];
}

return [{
  json: {
    success: true,
    statusCode: 200,
    data: {
      comparisonId: input.id,
      contractIdV1: input.contract_id_v1,
      contractIdV2: input.contract_id_v2,
      summaryChanges: input.summary_changes,
      addedClauses: input.added_clauses,
      removedClauses: input.removed_clauses,
      modifiedClauses: input.modified_clauses,
      riskImpact: input.risk_impact,
      recommendation: aiData.recommendation || '',
      diffStats: input.diff_stats,
      model: input.model_name,
      createdAt: input.created_at
    }
  }
}];"""
            },
            "id": "wf06-node-14",
            "name": "14 - Chuẩn bị phản hồi cuối cùng",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [3040, 240]
        },
        {
            "parameters": {
                "respondWith": "json",
                "responseBody": "={{ $json }}",
                "options": {
                    "responseCode": "={{ $json.statusCode || 200 }}"
                }
            },
            "id": "wf06-node-15",
            "name": "15 - Respond to Webhook",
            "type": "n8n-nodes-base.respondToWebhook",
            "typeVersion": 1.1,
            "position": [3260, 240]
        }
    ],
    "connections": {
        "01 - Webhook tiếp nhận yêu cầu": {
            "main": [[{"node": "02 - Chuẩn hóa & Trích xuất dữ liệu", "type": "main", "index": 0}]]
        },
        "02 - Chuẩn hóa & Trích xuất dữ liệu": {
            "main": [[{"node": "03 - Kiểm tra dữ liệu đầu vào", "type": "main", "index": 0}]]
        },
        "03 - Kiểm tra dữ liệu đầu vào": {
            "main": [
                [{"node": "04 - Cần truy vấn DB không?", "type": "main", "index": 0}],
                [{"node": "03b - Báo lỗi đầu vào (400)", "type": "main", "index": 0}]
            ]
        },
        "03b - Báo lỗi đầu vào (400)": {
            "main": [[{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}]]
        },
        "04 - Cần truy vấn DB không?": {
            "main": [
                [{"node": "05 - Truy vấn V1 & V2 từ PostgreSQL", "type": "main", "index": 0}],
                [{"node": "08 - Tiền xử lý & Tính toán Diff sơ bộ", "type": "main", "index": 0}]
            ]
        },
        "05 - Truy vấn V1 & V2 từ PostgreSQL": {
            "main": [[{"node": "06 - Ghép nội dung V1 & V2 từ DB", "type": "main", "index": 0}]]
        },
        "06 - Ghép nội dung V1 & V2 từ DB": {
            "main": [[{"node": "07 - Kiểm tra kết quả truy vấn DB", "type": "main", "index": 0}]]
        },
        "07 - Kiểm tra kết quả truy vấn DB": {
            "main": [
                [{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}],
                [{"node": "08 - Tiền xử lý & Tính toán Diff sơ bộ", "type": "main", "index": 0}]
            ]
        },
        "08 - Tiền xử lý & Tính toán Diff sơ bộ": {
            "main": [[{"node": "09 - Kiểm tra tiền xử lý", "type": "main", "index": 0}]]
        },
        "09 - Kiểm tra tiền xử lý": {
            "main": [
                [{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}],
                [{"node": "10 - Gọi Ollama AI (So sánh & Phân tích)", "type": "main", "index": 0}]
            ]
        },
        "10 - Gọi Ollama AI (So sánh & Phân tích)": {
            "main": [[{"node": "11 - Chuẩn hóa & Parse kết quả AI", "type": "main", "index": 0}]]
        },
        "11 - Chuẩn hóa & Parse kết quả AI": {
            "main": [[{"node": "12 - Kiểm tra kết quả AI", "type": "main", "index": 0}]]
        },
        "12 - Kiểm tra kết quả AI": {
            "main": [
                [{"node": "13 - Lưu kết quả so sánh vào PostgreSQL", "type": "main", "index": 0}],
                [{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}]
            ]
        },
        "13 - Lưu kết quả so sánh vào PostgreSQL": {
            "main": [[{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}]]
        },
        "14 - Chuẩn bị phản hồi cuối cùng": {
            "main": [[{"node": "15 - Respond to Webhook", "type": "main", "index": 0}]]
        }
    }
}

with open('./n8n/WF06_version_comparison_14steps.json', 'w', encoding='utf-8') as f:
    json.dump(workflow, f, ensure_ascii=False, indent=2)

print("Đã tạo thành công file: ./n8n/WF06_version_comparison_14steps.json với 15 nodes và luồng 14 bước chuẩn!")
