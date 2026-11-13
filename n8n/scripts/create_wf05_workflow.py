import json

system_prompt = (
    "Bạn là trợ lý pháp lý AI chuyên sâu về hợp đồng tiếng Việt. "
    "Nhiệm vụ của bạn là: Tóm tắt, Phân loại ngành/loại hợp đồng, Gắn nhãn nghiệp vụ (tags) và Đánh giá mức độ rủi ro sơ bộ. "
    "Chỉ sử dụng thông tin có trong văn bản, không suy diễn hoặc tự bịa đặt. "
    "Nếu thông tin không có, ghi chính xác: 'Không nêu trong văn bản'. "
    "Bắt buộc trả về định dạng JSON thuần theo schema sau:\n"
    "{\n"
    '  "title": "string",\n'
    '  "classification": "string (ví dụ: Hợp đồng dịch vụ, Hợp đồng lao động, Hợp đồng mua bán, NDA,...)",\n'
    '  "tags": ["tag1", "tag2", "tag3"],\n'
    '  "risk_level": "LOW | MEDIUM | HIGH",\n'
    '  "parties": "string",\n'
    '  "purpose": "string",\n'
    '  "value_payment": "string",\n'
    '  "duration_termination": "string",\n'
    '  "obligations": ["nghĩa vụ 1", "nghĩa vụ 2"],\n'
    '  "notable_points": ["điểm lưu ý về phạt, bảo mật, bồi thường,..."],\n'
    '  "missing_information": ["thông tin quan trọng còn thiếu"],\n'
    '  "disclaimer": "Bản tóm tắt và phân loại chỉ hỗ trợ đọc nhanh, không thay thế tư vấn pháp lý chính thức."\n'
    "}"
)

workflow = {
    "name": "LegalFlow — WF05 Tóm tắt, Phân loại & Gắn nhãn Hợp đồng",
    "nodes": [
        {
            "parameters": {
                "httpMethod": "POST",
                "path": "legalflow-wf05-summary-v2",
                "responseMode": "responseNode",
                "options": {}
            },
            "id": "wf05-node-01",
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
    contractId: raw.contractId || raw.contract_id || null,
    contractType: raw.contractType || raw.contract_type || null,
    content: (raw.content || (raw.contract && raw.contract.content) || '').trim(),
    metadata: raw.metadata || raw.contract || {},
    createdBy: raw.createdBy || raw.created_by || 'system'
  }
}];"""
            },
            "id": "wf05-node-02",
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
                            "id": "cond-has-content-or-id",
                            "leftValue": "={{ Boolean($json.content || $json.contractId) }}",
                            "rightValue": "true",
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf05-node-03",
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
    error: "Dữ liệu không hợp lệ: Yêu cầu cung cấp 'content' hoặc 'contractId'."
  }
}];"""
            },
            "id": "wf05-node-03-err",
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
                            "id": "cond-need-db",
                            "leftValue": "={{ Boolean(!$json.content && $json.contractId) }}",
                            "rightValue": "true",
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf05-node-04",
            "name": "04 - Cần truy vấn DB không?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [780, 200]
        },
        {
            "parameters": {
                "operation": "executeQuery",
                "query": "SELECT id, contract_type, preview_content, party_a, party_b, contract_value, currency, created_by FROM contract_drafts WHERE id = '{{ $json.contractId }}' LIMIT 1;"
            },
            "id": "wf05-node-05",
            "name": "05 - Truy vấn hợp đồng từ PostgreSQL",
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
const dbRow = $input.first()?.json;

if (!dbRow || !dbRow.preview_content) {
  return [{
    json: {
      success: false,
      statusCode: 404,
      error: `Không tìm thấy nội dung hợp đồng với mã: ${prev.contractId}`
    }
  }];
}

return [{
  json: {
    contractId: dbRow.id,
    contractType: dbRow.contract_type,
    content: dbRow.preview_content,
    metadata: {
      partyA: dbRow.party_a,
      partyB: dbRow.party_b,
      contractValue: dbRow.contract_value,
      currency: dbRow.currency
    },
    createdBy: dbRow.created_by
  }
}];"""
            },
            "id": "wf05-node-06",
            "name": "06 - Ghép nội dung từ DB",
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
                            "id": "cond-db-valid",
                            "leftValue": "={{ Boolean($json.statusCode === 404) }}",
                            "rightValue": "true",
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf05-node-07",
            "name": "07 - Kiểm tra kết quả truy vấn DB",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [1460, 100]
        },
        {
            "parameters": {
                "jsCode": """const item = $input.first()?.json || {};
const content = (item.content || '').trim();

if (content.length < 30) {
  return [{
    json: {
      success: false,
      statusCode: 422,
      error: 'Nội dung hợp đồng quá ngắn (tối thiểu 30 ký tự) để thực hiện tóm tắt và phân loại.'
    }
  }];
}

// Cắt gọn nếu vượt quá độ dài cho phép của context window
const safeContent = content.length > 20000 ? content.substring(0, 20000) + '\\n...(đã rút gọn do vượt quá độ dài cho phép)...' : content;

const systemPrompt = `""" + system_prompt + """`;

const promptPayload = {
  contractId: item.contractId,
  contractType: item.contractType,
  createdBy: item.createdBy,
  contentLength: safeContent.length,
  request: {
    model: 'qwen2.5:3b',
    stream: false,
    format: 'json',
    options: {
      temperature: 0
    },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify({ metadata: item.metadata, content: safeContent }) }
    ]
  }
};

return [{ json: promptPayload }];"""
            },
            "id": "wf05-node-08",
            "name": "08 - Tiền xử lý & Xây dựng Prompt",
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
                            "id": "cond-len-check",
                            "leftValue": "={{ Boolean($json.statusCode === 422) }}",
                            "rightValue": "true",
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf05-node-09",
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
            "id": "wf05-node-10",
            "name": "10 - Gọi Ollama AI (Tóm tắt & Phân loại)",
            "type": "n8n-nodes-base.httpRequest",
            "typeVersion": 4.2,
            "position": [2140, 200]
        },
        {
            "parameters": {
                "jsCode": """const raw = $input.first()?.json;
const promptNode = $('08 - Tiền xử lý & Xây dựng Prompt').first()?.json || {};

const contentStr = raw?.message?.content;
if (!contentStr || typeof contentStr !== 'string') {
  return [{
    json: {
      success: false,
      statusCode: 502,
      error: 'Ollama không trả về nội dung hợp lệ hoặc phản hồi rỗng.'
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

const summaryText = parsed.purpose || parsed.title || 'Đã phân tích';
const keyPoints = {
  parties: parsed.parties || '',
  value_payment: parsed.value_payment || '',
  duration_termination: parsed.duration_termination || '',
  obligations: Array.isArray(parsed.obligations) ? parsed.obligations : [],
  notable_points: Array.isArray(parsed.notable_points) ? parsed.notable_points : [],
  missing_information: Array.isArray(parsed.missing_information) ? parsed.missing_information : [],
  disclaimer: parsed.disclaimer || ''
};

return [{
  json: {
    success: true,
    contractId: promptNode.contractId || null,
    contractType: parsed.classification || promptNode.contractType || 'UNKNOWN',
    classification: parsed.classification || 'Hợp đồng thông thường',
    tags: Array.isArray(parsed.tags) ? parsed.tags : ['Hợp đồng'],
    riskLevel: parsed.risk_level || 'LOW',
    summary: summaryText,
    keyPoints: keyPoints,
    title: parsed.title || 'Hợp đồng',
    modelName: promptNode.request?.model || 'qwen2.5:3b',
    createdBy: promptNode.createdBy || 'system'
  }
}];"""
            },
            "id": "wf05-node-11",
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
                            "id": "cond-ai-success",
                            "leftValue": "={{ Boolean($json.success) }}",
                            "rightValue": "true",
                            "operator": {"type": "boolean", "operation": "equals"}
                        }
                    ],
                    "combinator": "and"
                }
            },
            "id": "wf05-node-12",
            "name": "12 - Kiểm tra kết quả AI",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [2580, 200]
        },
        {
            "parameters": {
                "operation": "executeQuery",
                "query": """INSERT INTO contract_summaries (
  id,
  contract_id,
  contract_type,
  summary,
  key_points,
  classification,
  tags,
  risk_level,
  model_name,
  created_by
) VALUES (
  'SUMM-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8)),
  NULLIF('{{ $json.contractId }}', ''),
  '{{ $json.contractType }}',
  '{{ $json.summary.replace(/'/g, "''") }}',
  '{{ JSON.stringify($json.keyPoints).replace(/'/g, "''") }}'::jsonb,
  '{{ $json.classification.replace(/'/g, "''") }}',
  '{{ JSON.stringify($json.tags).replace(/'/g, "''") }}'::jsonb,
  '{{ $json.riskLevel }}',
  '{{ $json.modelName }}',
  '{{ $json.createdBy }}'
)
RETURNING *;"""
            },
            "id": "wf05-node-13",
            "name": "13 - Lưu kết quả vào PostgreSQL",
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
const parsedAI = $('11 - Chuẩn hóa & Parse kết quả AI').first()?.json || {};

// Nếu có lỗi từ các nhánh IF/Validate
if (input.success === false) {
  return [{
    json: {
      success: false,
      statusCode: input.statusCode || 500,
      error: input.error
    }
  }];
}

// Phản hồi thành công khi đã lưu vào DB
return [{
  json: {
    success: true,
    statusCode: 200,
    data: {
      summaryId: input.id,
      contractId: input.contract_id,
      classification: input.classification,
      tags: input.tags,
      riskLevel: input.risk_level,
      summary: input.summary,
      keyPoints: input.key_points,
      model: input.model_name,
      createdAt: input.created_at
    }
  }
}];"""
            },
            "id": "wf05-node-14",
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
            "id": "wf05-node-15",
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
                [{"node": "05 - Truy vấn hợp đồng từ PostgreSQL", "type": "main", "index": 0}],
                [{"node": "08 - Tiền xử lý & Xây dựng Prompt", "type": "main", "index": 0}]
            ]
        },
        "05 - Truy vấn hợp đồng từ PostgreSQL": {
            "main": [[{"node": "06 - Ghép nội dung từ DB", "type": "main", "index": 0}]]
        },
        "06 - Ghép nội dung từ DB": {
            "main": [[{"node": "07 - Kiểm tra kết quả truy vấn DB", "type": "main", "index": 0}]]
        },
        "07 - Kiểm tra kết quả truy vấn DB": {
            "main": [
                [{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}],
                [{"node": "08 - Tiền xử lý & Xây dựng Prompt", "type": "main", "index": 0}]
            ]
        },
        "08 - Tiền xử lý & Xây dựng Prompt": {
            "main": [[{"node": "09 - Kiểm tra tiền xử lý", "type": "main", "index": 0}]]
        },
        "09 - Kiểm tra tiền xử lý": {
            "main": [
                [{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}],
                [{"node": "10 - Gọi Ollama AI (Tóm tắt & Phân loại)", "type": "main", "index": 0}]
            ]
        },
        "10 - Gọi Ollama AI (Tóm tắt & Phân loại)": {
            "main": [[{"node": "11 - Chuẩn hóa & Parse kết quả AI", "type": "main", "index": 0}]]
        },
        "11 - Chuẩn hóa & Parse kết quả AI": {
            "main": [[{"node": "12 - Kiểm tra kết quả AI", "type": "main", "index": 0}]]
        },
        "12 - Kiểm tra kết quả AI": {
            "main": [
                [{"node": "13 - Lưu kết quả vào PostgreSQL", "type": "main", "index": 0}],
                [{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}]
            ]
        },
        "13 - Lưu kết quả vào PostgreSQL": {
            "main": [[{"node": "14 - Chuẩn bị phản hồi cuối cùng", "type": "main", "index": 0}]]
        },
        "14 - Chuẩn bị phản hồi cuối cùng": {
            "main": [[{"node": "15 - Respond to Webhook", "type": "main", "index": 0}]]
        }
    }
}

with open('./n8n/WF05_contract_summary_14steps.json', 'w', encoding='utf-8') as f:
    json.dump(workflow, f, ensure_ascii=False, indent=2)

print("Đã tạo thành công file: ./n8n/WF05_contract_summary_14steps.json với 15 nodes và luồng 14 bước hoàn chỉnh!")
