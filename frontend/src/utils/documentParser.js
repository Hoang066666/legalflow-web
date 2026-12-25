export function groupPdfTextRows(items) {
  const rows = [];
  const unpositioned = [];
  for (const item of items) {
    if (!('str' in item) || !item.str?.trim()) continue;
    const x = Number(item.transform?.[4]);
    const y = Number(item.transform?.[5]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      unpositioned.push(item.str);
      continue;
    }
    let row = rows.find((candidate) => Math.abs(candidate.y - y) <= 2.5);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push({ x, text: item.str });
  }

  const lines = rows
    .sort((a, b) => b.y - a.y)
    .map((row) => row.items
      .sort((a, b) => a.x - b.x)
      .map((part) => part.text)
      .join(' ')
      .replace(/\s+([,.;:!?%])/g, '$1')
      .replace(/([([{])\s+/g, '$1')
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean);
  if (unpositioned.length) lines.push(unpositioned.join(' ').trim());
  return lines;
}

export async function parseDocument(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  const arrayBuffer = await file.arrayBuffer();

  switch (extension) {
    case 'txt': {
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(arrayBuffer);
      } catch {
        text = new TextDecoder('utf-8').decode(arrayBuffer);
      }
      return text;
    }

    case 'docx': {
      try {
        const mammothModule = await import('mammoth');
        const mammoth = mammothModule.default || mammothModule;
        const result = await mammoth.extractRawText({ arrayBuffer });
        return result.value.trim();
      } catch (err) {
        throw new Error('Không thể đọc nội dung file DOCX: ' + err.message);
      }
    }

    case 'pdf': {
      try {
        const [pdfjsLib, workerModule] = await Promise.all([
          import('pdfjs-dist/build/pdf.mjs'),
          import('pdfjs-dist/build/pdf.worker.mjs?url'),
        ]);

        pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default || workerModule;

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
        const pdf = await loadingTask.promise;
        const pageTexts = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const textContent = await page.getTextContent();
          const pageString = groupPdfTextRows(textContent.items).join('\n');
          pageTexts.push(pageString.trim());
        }

        const fullText = pageTexts.filter(Boolean).join('\n\n');
        if (!fullText.trim()) {
          throw new Error('File PDF là bản scan (dạng ảnh) hoặc không chứa văn bản có thể sao chép.');
        }
        return fullText;
      } catch (err) {
        const msg = String(err?.message || err || '');
        if (/dynamically imported module|importing a module script failed/i.test(msg)) {
          throw new Error('Trang web vừa được cập nhật phiên bản mới — vui lòng bấm F5 (hoặc Ctrl+Shift+R) để tải lại trang rồi đọc lại file PDF.');
        }
        throw new Error('Lỗi đọc file PDF: ' + msg);
      }
    }

    default:
      throw new Error(`Định dạng .${extension} không được hỗ trợ. Vui lòng chọn TXT, DOCX hoặc PDF.`);
  }
}
