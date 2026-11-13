import json
import uuid
import hashlib
from pathlib import Path

SOURCE = Path("n8n/WF04_contract_draft.json")
BACKUP = Path("backups/WF04_export_before_branching.json")
CANDIDATE = Path("n8n/WF04_contract_draft_candidate.json")

def stop(message):
    raise SystemExit("ERROR: " + message)

def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

# 1. Kiểm tra an toàn
if not SOURCE.is_file():
    stop("Không tìm thấy workflow gốc.")

if not BACKUP.is_file():
    stop("Không tìm thấy backup.")

if CANDIDATE.exists():
    stop("Candidate đã tồn tại. Không ghi đè.")

if sha256(SOURCE) != sha256(BACKUP):
    stop("File gốc và backup không giống nhau.")

wf = json.loads(SOURCE.read_text(encoding="utf-8"))
nodes = wf.get("nodes", [])

if len(nodes) != 16:
    stop(f"Mong đợi 16 node gốc, nhận {len(nodes)}.")

by_name = {n["name"]: n for n in nodes}

if len(by_name) != len(nodes):
    stop("Tên node gốc bị trùng.")

# 2. Kiểm tra node bắt buộc
required = [
    "01 - Webhook nhận yêu cầu",
    "02 - Trích xuất payload",
    "03 - Kiểm tra cấu trúc dữ liệu",
    "04 - Kiểm tra trường bắt buộc",
    "05 - Chuẩn hóa dữ liệu đầu vào",
    "06 - Kiểm tra định dạng ngày",
    "07 - Kiểm tra quy tắc nghiệp vụ",
    "08 - Phân loại loại hợp đồng",
    "09 - Tra cứu mẫu được duyệt (MOCK)",
    "10 - Kiểm tra trạng thái và phiên bản mẫu",
    "11 - Ánh xạ dữ liệu vào placeholder",
    "12 - Kiểm tra placeholder chưa ánh xạ",
    "13 - Tạo nội dung xem trước",
    "14 - Chuẩn bị metadata bản nháp (MOCK)",
    "15 - Chuẩn bị phản hồi thành công/lỗi",
    "16 - Respond to Webhook"
]

missing = [x for x in required if x not in by_name]
if missing:
    stop("Thiếu node: " + ", ".join(missing))

def set_code(name, code):
    node = by_name.get(name)
    if node is None:
        stop("Không tìm thấy Code node: " + name)
    if node.get("type") != "n8n-nodes-base.code":
        stop("Node không phải Code node: " + name)
    node.setdefault("parameters", {})["jsCode"] = code.strip()

# 3. Node 05: chuẩn hóa dữ liệu
set_code(
    "05 - Chuẩn hóa dữ liệu đầu vào",
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

const p = d.payload;
const rawValue = p.contractValue;

const contractValue =
  rawValue === undefined ||
  rawValue === null ||
  String(rawValue).trim() === ''
    ? null
    : Number(rawValue);

const contract = {
  contractType: String(p.contractType).trim().toUpperCase(),
  partyA: {
    name: String(p.partyA.name).trim(),
    representative: String(p.partyA.representative ?? '').trim(),
    address: String(p.partyA.address ?? '').trim()
  },
  partyB: {
    name: String(p.partyB.name).trim(),
    representative: String(p.partyB.representative ?? '').trim(),
    address: String(p.partyB.address ?? '').trim()
  },
  startDate: String(p.startDate).trim(),
  endDate: String(p.endDate ?? '').trim(),
  contractValue,
  currency: String(p.currency ?? 'VND').trim().toUpperCase(),
  createdBy: String(p.createdBy ?? '').trim(),
  supplementalTerms: Array.isArray(p.supplementalTerms)
    ? p.supplementalTerms
    : []
};

return [{json:{...d,contract}}];
"""
)

# 4. Node 08: loại hợp đồng không hỗ trợ
set_code(
    "08 - Phân loại loại hợp đồng",
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

const allowed = ['SERVICE','SALE','NDA'];

if (!allowed.includes(d.contract.contractType)) {
  return [{
    json: {
      ...d,
      ok: false,
      statusCode: 422,
      error: {
        code: 'UNSUPPORTED_CONTRACT_TYPE',
        message: 'Loại hợp đồng chưa được hỗ trợ.',
        supportedTypes: allowed
      }
    }
  }];
}

return [{
  json: {
    ...d,
    contractCategory: d.contract.contractType
  }
}];
"""
)

# 5. Đổi tên Node 09 và cập nhật dictionary
OLD_09 = "09 - Tra cứu mẫu được duyệt (MOCK)"
NEW_09 = "09 - Tra cứu mẫu hợp đồng từ nguồn dữ liệu thật"

node09 = by_name.pop(OLD_09)
node09["name"] = NEW_09
by_name[NEW_09] = node09

# Không giả lập nguồn mẫu, ID, version hoặc trạng thái APPROVED
set_code(
    NEW_09,
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

return [{
  json: {
    ...d,
    ok: false,
    statusCode: 503,
    error: {
      code: 'TEMPLATE_SOURCE_NOT_CONFIGURED',
      message: 'Chưa cấu hình nguồn dữ liệu mẫu hợp đồng thật.',
      detail: 'Cần tích hợp API hoặc PostgreSQL chứa mẫu '
        + 'hợp đồng đã được phê duyệt.',
      requiredIntegration: [
        'Template repository',
        'Template ID',
        'Template version',
        'Approval status',
        'Placeholder definitions'
      ]
    }
  }
}];
"""
)

# 6. Node 10: kiểm tra mẫu
set_code(
    "10 - Kiểm tra trạng thái và phiên bản mẫu",
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

const template = d.template;

if (!template || typeof template !== 'object') {
  return [{
    json: {
      ...d,
      ok: false,
      statusCode: 404,
      error: {
        code: 'TEMPLATE_NOT_FOUND',
        message: 'Không tìm thấy mẫu hợp đồng.'
      }
    }
  }];
}

if (
  !template.id ||
  !template.version ||
  template.status !== 'APPROVED' ||
  !Array.isArray(template.placeholders)
) {
  return [{
    json: {
      ...d,
      ok: false,
      statusCode: 409,
      error: {
        code: 'TEMPLATE_NOT_APPROVED_OR_INVALID',
        message: 'Mẫu chưa được phê duyệt hoặc thiếu thông tin hợp lệ.'
      }
    }
  }];
}

return [{json:d}];
"""
)

# 7. Node 11: ánh xạ placeholder
set_code(
    "11 - Ánh xạ dữ liệu vào placeholder",
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

const c = d.contract;

const values = {
  PARTY_A_NAME: c.partyA.name,
  PARTY_B_NAME: c.partyB.name,
  START_DATE: c.startDate,
  END_DATE: c.endDate,
  CONTRACT_VALUE: c.contractValue === null
    ? ''
    : String(c.contractValue),
  CURRENCY: c.currency,
  PARTY_A_REPRESENTATIVE: c.partyA.representative,
  PARTY_B_REPRESENTATIVE: c.partyB.representative,
  PARTY_A_ADDRESS: c.partyA.address,
  PARTY_B_ADDRESS: c.partyB.address
};

return [{json:{...d,placeholderValues:values}}];
"""
)

# 8. Node 12: kiểm tra placeholder
set_code(
    "12 - Kiểm tra placeholder chưa ánh xạ",
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

const placeholders = d.template?.placeholders;

if (!Array.isArray(placeholders)) {
  return [{
    json: {
      ...d,
      ok: false,
      statusCode: 409,
      error: {
        code: 'INVALID_TEMPLATE_PLACEHOLDERS',
        message: 'Danh sách placeholder không hợp lệ.'
      }
    }
  }];
}

const missing = placeholders.filter(key => {
  const value = d.placeholderValues?.[key];
  return value === undefined ||
    value === null ||
    String(value).trim() === '';
});

if (missing.length) {
  return [{
    json: {
      ...d,
      ok: false,
      statusCode: 422,
      error: {
        code: 'UNRESOLVED_PLACEHOLDERS',
        message: 'Một số placeholder chưa có dữ liệu.',
        missing
      }
    }
  }];
}

return [{json:d}];
"""
)

# 9. Node 13: nội dung xem trước
set_code(
    "13 - Tạo nội dung xem trước",
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

const c = d.contract;
const v = d.placeholderValues;

const preview = [
  'BẢN XEM TRƯỚC - THÔNG TIN HỢP ĐỒNG',
  '',
  'LOẠI HỢP ĐỒNG: ' + c.contractType,
  'BÊN A: ' + v.PARTY_A_NAME,
  'BÊN B: ' + v.PARTY_B_NAME,
  'NGÀY BẮT ĐẦU: ' + v.START_DATE,
  c.endDate ? 'NGÀY KẾT THÚC: ' + c.endDate : '',
  c.contractValue !== null
    ? 'GIÁ TRỊ: ' + c.contractValue + ' ' + c.currency
    : '',
  '',
  'LƯU Ý: Đây chỉ là nội dung xem trước từ dữ liệu đầu vào.',
  'Không phải hợp đồng pháp lý hoàn chỉnh.'
].filter(Boolean).join('\n');

return [{json:{...d,preview}}];
"""
)

# 10. Đổi tên Node 14 và cập nhật dictionary
OLD_14 = "14 - Chuẩn bị metadata bản nháp (MOCK)"
NEW_14 = "14 - Kiểm tra điều kiện tạo bản nháp"

node14 = by_name.pop(OLD_14)
node14["name"] = NEW_14
by_name[NEW_14] = node14

# Không tạo mã nháp hoặc đường dẫn giả
set_code(
    NEW_14,
    r"""
const d = $input.first().json;
if (!d.ok) return [{json:d}];

return [{
  json: {
    ...d,
    ok: false,
    statusCode: 503,
    error: {
      code: 'DRAFT_CREATION_NOT_CONFIGURED',
      message: 'Chưa tích hợp dịch vụ tạo DOCX/PDF '
        + 'và lưu bản nháp vào PostgreSQL.',
      documentGeneration: {performed:false},
      persistence: {performed:false}
    }
  }
}];
"""
)

# 11. Node 15: phản hồi trung thực
set_code(
    "15 - Chuẩn bị phản hồi thành công/lỗi",
    r"""
const d = $input.first().json;

if (!d.ok) {
  return [{
    json: {
      response: {
        success: false,
        error: d.error ?? {
          code: 'UNKNOWN_ERROR',
          message: 'Yêu cầu không thể xử lý.'
        }
      },
      httpStatus: Number.isInteger(d.statusCode)
        ? d.statusCode
        : 500
    }
  }];
}

const documentsCreated =
  d.documentGeneration?.performed === true &&
  Boolean(d.draft?.docxPath) &&
  Boolean(d.draft?.pdfPath);

const metadataSaved =
  d.persistence?.performed === true &&
  Boolean(d.draft?.draftCode);

if (!documentsCreated || !metadataSaved) {
  return [{
    json: {
      response: {
        success: false,
        error: {
          code: 'DRAFT_NOT_CREATED',
          message: 'Chưa xác nhận tạo DOCX/PDF và lưu PostgreSQL.'
        }
      },
      httpStatus: 503
    }
  }];
}

return [{
  json: {
    response: {
      success: true,
      message: 'Tạo bản nháp hợp đồng thành công.',
      draft: d.draft,
      preview: d.preview
    },
    httpStatus: 200
  }
}];
"""
)

# 12. Khai báo 8 IF gate
gates = [
    ("17 - IF Payload hợp lệ",
     "03 - Kiểm tra cấu trúc dữ liệu",
     "04 - Kiểm tra trường bắt buộc"),

    ("18 - IF Đủ trường bắt buộc",
     "04 - Kiểm tra trường bắt buộc",
     "05 - Chuẩn hóa dữ liệu đầu vào"),

    ("19 - IF Ngày hợp lệ",
     "06 - Kiểm tra định dạng ngày",
     "07 - Kiểm tra quy tắc nghiệp vụ"),

    ("20 - IF Quy tắc nghiệp vụ hợp lệ",
     "07 - Kiểm tra quy tắc nghiệp vụ",
     "08 - Phân loại loại hợp đồng"),

    ("21 - IF Loại hợp đồng được hỗ trợ",
     "08 - Phân loại loại hợp đồng",
     NEW_09),

    ("22 - IF Nguồn mẫu hợp đồng hợp lệ",
     NEW_09,
     "10 - Kiểm tra trạng thái và phiên bản mẫu"),

    ("23 - IF Mẫu đã được phê duyệt",
     "10 - Kiểm tra trạng thái và phiên bản mẫu",
     "11 - Ánh xạ dữ liệu vào placeholder"),

    ("24 - IF Placeholder đầy đủ",
     "12 - Kiểm tra placeholder chưa ánh xạ",
     "13 - Tạo nội dung xem trước")
]

existing = {n["name"] for n in nodes}

for gate_name, source_name, next_name in gates:
    if gate_name in existing:
        stop("Tên IF đã tồn tại: " + gate_name)

    pos = by_name[source_name].get("position", [0, 0])

    if not isinstance(pos, list) or len(pos) < 2:
        pos = [0, 0]

    nodes.append({
        "parameters": {
            "conditions": {
                "options": {
                    "caseSensitive": True,
                    "leftValue": "",
                    "typeValidation": "strict",
                    "version": 2
                },
                "conditions": [{
                    "id": str(uuid.uuid4()),
                    "leftValue": "={{ $json.ok }}",
                    "rightValue": True,
                    "operator": {
                        "type": "boolean",
                        "operation": "true",
                        "singleValue": True
                    }
                }],
                "combinator": "and"
            },
            "options": {}
        },
        "id": str(uuid.uuid4()),
        "name": gate_name,
        "type": "n8n-nodes-base.if",
        "typeVersion": 2.2,
        "position": [pos[0] + 220, pos[1] + 100]
    })

# 13. Tạo lại connections
ERROR_NODE = "15 - Chuẩn bị phản hồi thành công/lỗi"

def linear(destination):
    return {"main": [[{
        "node": destination,
        "type": "main",
        "index": 0
    }]]}

def branch(true_destination, false_destination):
    return {
        "main": [
            [{"node": true_destination, "type": "main", "index": 0}],
            [{"node": false_destination, "type": "main", "index": 0}]
        ]
    }

connections = {
    "01 - Webhook nhận yêu cầu":
        linear("02 - Trích xuất payload"),

    "02 - Trích xuất payload":
        linear("03 - Kiểm tra cấu trúc dữ liệu"),

    "05 - Chuẩn hóa dữ liệu đầu vào":
        linear("06 - Kiểm tra định dạng ngày"),

    "11 - Ánh xạ dữ liệu vào placeholder":
        linear("12 - Kiểm tra placeholder chưa ánh xạ"),

    "13 - Tạo nội dung xem trước":
        linear(NEW_14),

    NEW_14:
        linear(ERROR_NODE),

    ERROR_NODE:
        linear("16 - Respond to Webhook")
}

for gate_name, source_name, next_name in gates:
    connections[source_name] = linear(gate_name)
    connections[gate_name] = branch(next_name, ERROR_NODE)

wf["connections"] = connections

# 14. Kiểm tra toàn vẹn
names = [n["name"] for n in nodes]
name_set = set(names)

if len(nodes) != 24:
    stop(f"Số node không đúng: {len(nodes)}")

if len(name_set) != 24:
    stop("Tên node bị trùng.")

if sum(n["type"] == "n8n-nodes-base.if" for n in nodes) != 8:
    stop("Không đủ 8 IF node.")

for source, conn in connections.items():
    if source not in name_set:
        stop("Node nguồn không tồn tại: " + source)

    for output_group in conn.get("main", []):
        for item in output_group:
            if item.get("node") not in name_set:
                stop("Node đích không tồn tại: " + str(item))

for gate_name, source_name, true_destination in gates:
    outputs = connections[gate_name]["main"]

    if len(outputs) != 2:
        stop("IF không có đủ 2 nhánh: " + gate_name)

    if outputs[0][0]["node"] != true_destination:
        stop("Nhánh TRUE sai: " + gate_name)

    if outputs[1][0]["node"] != ERROR_NODE:
        stop("Nhánh FALSE sai: " + gate_name)

respond = by_name["16 - Respond to Webhook"]
response_code = respond.get("parameters", {}).get(
    "options", {}
).get("responseCode")

if response_code != "={{ $json.httpStatus }}":
    stop("Cấu hình responseCode của Node 16 không đúng.")

if any("MOCK" in n["name"].upper() for n in nodes):
    stop("Vẫn còn node mang tên MOCK.")

# Kiểm tra không có catalog mẫu giả trong code Node 09
if "TPL-SERVICE-001" in node09["parameters"]["jsCode"]:
    stop("Phát hiện dữ liệu mẫu giả.")

# 15. Ghi candidate
CANDIDATE.write_text(
    json.dumps(wf, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8"
)

# Đọc lại file vừa ghi
verified = json.loads(CANDIDATE.read_text(encoding="utf-8"))

if len(verified["nodes"]) != 24:
    CANDIDATE.unlink(missing_ok=True)
    stop("Kiểm tra lại candidate thất bại.")

print("\n======================================")
print("TAO CANDIDATE THANH CONG")
print("======================================")
print("Original:", SOURCE)
print("Backup:", BACKUP)
print("Candidate:", CANDIDATE)
print("Original SHA256:", sha256(SOURCE))
print("Backup SHA256:", sha256(BACKUP))
print("Candidate size:", CANDIDATE.stat().st_size, "bytes")
print("Total nodes:", len(verified["nodes"]))
print("IF nodes:", sum(
    n["type"] == "n8n-nodes-base.if"
    for n in verified["nodes"]
))
print("Connection sources:", len(verified["connections"]))
print("JSON VALID: YES")
print("Original unchanged: YES")
print("Backup unchanged: YES")
print("n8n updated: NO")
print("Git committed: NO")
print("======================================")
