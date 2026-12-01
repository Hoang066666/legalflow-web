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
          const pageString = textContent.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ');
          pageTexts.push(pageString.trim());
        }

        const fullText = pageTexts.filter(Boolean).join('\n\n');
        if (!fullText.trim()) {
          throw new Error('File PDF là bản scan (dạng ảnh) hoặc không chứa văn bản có thể sao chép.');
        }
        return fullText;
      } catch (err) {
        throw new Error('Lỗi đọc file PDF: ' + err.message);
      }
    }

    default:
      throw new Error(`Định dạng .${extension} không được hỗ trợ. Vui lòng chọn TXT, DOCX hoặc PDF.`);
  }
}
