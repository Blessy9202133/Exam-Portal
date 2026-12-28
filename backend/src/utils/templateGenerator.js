const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel } = require('docx');
const { getSampleDiagramBuffer, getLocalImagePathFromUrl } = require('./imageStorage');

/**
 * Applies header auto-filter and Excel dropdown validations for Difficulty (col B)
 * and Question Type (col C) so creators can select values without typing.
 */
const applyQuestionSheetValidations = (worksheet, maxRow = 500) => {
  worksheet.autoFilter = 'A1:K1';

  for (let row = 2; row <= maxRow; row++) {
    worksheet.getCell(`B${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorTitle: 'Invalid Difficulty',
      error: 'Please select EASY, MEDIUM, or HARD from the dropdown.',
      formulae: ['"EASY,MEDIUM,HARD"'],
    };
    worksheet.getCell(`C${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorTitle: 'Invalid Question Type',
      error: 'Please select MCQ, MULTIPLE, or FILL_BLANK from the dropdown.',
      formulae: ['"MCQ,MULTIPLE,FILL_BLANK"'],
    };
    worksheet.getCell(`J${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: false,
      formulae: ['"A,B,C,D"'],
    };
  }
};

/**
 * Generates a department-specific Excel (.xlsx) template buffer.
 * Embeds a real sample diagram image directly into the worksheet so managers can simply paste images in cells.
 */
const generateExcelTemplate = async (department = 'I&C') => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(`${department} Questions`);

  // Define Headers (Supports pasted images OR filenames of attached high-res images)
  worksheet.columns = [
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Difficulty', key: 'difficulty', width: 15 },
    { header: 'Question Type', key: 'questionType', width: 18 },
    { header: 'Question Text', key: 'questionText', width: 45 },
    { header: 'Picture / Diagram (Paste Image or Filename)', key: 'imageUrl', width: 42 },
    { header: 'Option A', key: 'optA', width: 25 },
    { header: 'Option B', key: 'optB', width: 25 },
    { header: 'Option C', key: 'optC', width: 25 },
    { header: 'Option D', key: 'optD', width: 25 },
    { header: 'Correct Answer', key: 'correctAnswer', width: 25 },
    { header: 'Explanation', key: 'explanation', width: 40 },
  ];

  // Give data rows generous height so pasted diagrams do not need to be shrunk tiny
  worksheet.properties.defaultRowHeight = 95;

  // Style Header Row
  const headerRow = worksheet.getRow(1);
  headerRow.height = 30;
  headerRow.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: '1F4E78' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  applyQuestionSheetValidations(worksheet, 500);

  // Add second instruction sheet (parser reads worksheet[0] only)
  const guideSheet = workbook.addWorksheet('Image Guide');
  guideSheet.columns = [{ header: 'How to Attach Clear High-Quality Images', key: 'tip', width: 95 }];
  guideSheet.getRow(1).font = { bold: true, size: 12 };
  guideSheet.addRow({ tip: 'Method 1 (Recommended - Zero Quality Loss & Built-in Crop): Keep your full-resolution images on your PC, type the filename (e.g. q1.png) in Column E, and attach the image files in the Admin Upload modal (where you can also crop losslessly).' });
  guideSheet.addRow({ tip: 'Method 2 (Paste in Excel): Paste as "Place over Cells" in Column E. Resize the Excel row height rather than shrinking the image tiny.' });
  guideSheet.addRow({ tip: 'Important Excel Setting for Method 2: File -> Options -> Advanced -> Image Size and Quality -> Check "Do not compress images in file" and choose "High fidelity".' });

  return await workbook.xlsx.writeBuffer();
};

/**
 * Generates a department-specific Word (.docx) template buffer.
 */
const generateWordTemplate = async (department = 'I&C') => {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: `${department.toUpperCase()} DEPARTMENT QUESTION BANK TEMPLATE`,
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 200 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Instructions for Question Bank Creators:',
                bold: true,
                size: 24,
              }),
            ],
            spacing: { after: 100 },
          }),
          new Paragraph({
            text: `1. Department: ${department}. Specify Difficulty (EASY, MODERATE, TOUGH), Type (MCQ, MULTIPLE, FILL_BLANK), and Marks for each question.`,
            spacing: { after: 50 },
          }),
          new Paragraph({
            text: '2. For MCQs and Multiple Select: Provide 4 options (A, B, C, D) and specify Answer: B or Answer: A, C.',
            spacing: { after: 50 },
          }),
          new Paragraph({
            text: '3. For Fill-in-the-Blanks: Write [Type: FILL_BLANK] and specify Answer: text.',
            spacing: { after: 50 },
          }),
          new Paragraph({
            text: '4. Pictures/Diagrams: Simply copy & paste any picture directly under the question line! The server automatically stores the image during upload.',
            spacing: { after: 150 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Sample Question Format (Write your questions below the dashed line):',
                bold: true,
                size: 22,
              }),
            ],
            spacing: { after: 80 },
          }),
          new Paragraph({ text: '[Difficulty: EASY] [Type: MCQ] [Marks: 1]', spacing: { after: 30 } }),
          new Paragraph({ text: 'Q1. Your question text here?', spacing: { after: 30 } }),
          new Paragraph({ text: 'A. First option', spacing: { after: 30 } }),
          new Paragraph({ text: 'B. Second option', spacing: { after: 30 } }),
          new Paragraph({ text: 'C. Third option', spacing: { after: 30 } }),
          new Paragraph({ text: 'D. Fourth option', spacing: { after: 30 } }),
          new Paragraph({ text: 'Answer: B', spacing: { after: 30 } }),
          new Paragraph({ text: 'Explanation: Optional explanation here.', spacing: { after: 150 } }),
          new Paragraph({ text: '------------------------------------------------------------', spacing: { after: 300 } }),
        ],
      },
    ],
  });

  return await Packer.toBuffer(doc);
};

/**
 * Generates an Excel (.xlsx) buffer containing active database questions for a department.
 * Re-embeds any stored server images directly into the Picture column of the Excel sheet.
 */
const exportExistingQuestionsExcel = async (department = 'I&C') => {
  const Question = require('../models/Question');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(`${department} Active Questions`);

  worksheet.columns = [
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Difficulty', key: 'difficulty', width: 15 },
    { header: 'Question Type', key: 'questionType', width: 18 },
    { header: 'Question Text', key: 'questionText', width: 45 },
    { header: 'Picture / Diagram (Paste Image Here)', key: 'imageUrl', width: 32 },
    { header: 'Option A', key: 'optA', width: 25 },
    { header: 'Option B', key: 'optB', width: 25 },
    { header: 'Option C', key: 'optC', width: 25 },
    { header: 'Option D', key: 'optD', width: 25 },
    { header: 'Correct Answer', key: 'correctAnswer', width: 25 },
    { header: 'Explanation', key: 'explanation', width: 40 },
  ];

  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: '1F4E78' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  const questions = await Question.find({ department }).sort({ createdAt: 1 });

  questions.forEach((q, idx) => {
    let corrAns = '';
    if (q.questionType === 'FILL_BLANK') {
      corrAns = q.correctTextAnswer || '';
    } else if (q.questionType === 'MULTIPLE') {
      corrAns = (q.correctOptions || []).map((i) => ['A', 'B', 'C', 'D'][i]).join(', ');
    } else {
      corrAns = ['A', 'B', 'C', 'D'][q.correctOptionIndex] || 'A';
    }

    const rowNumber = idx + 2;
    const localImgPath = getLocalImagePathFromUrl(q.imageUrl);

    const displayDifficulty =
      q.difficulty === 'MODERATE' ? 'MEDIUM' : q.difficulty === 'TOUGH' ? 'HARD' : q.difficulty || 'EASY';

    worksheet.addRow({
      department: q.department || department,
      difficulty: displayDifficulty,
      questionType: q.questionType || 'MCQ',
      questionText: q.questionText,
      imageUrl: localImgPath ? '' : (q.imageUrl || ''),
      optA: q.options ? q.options[0] || '' : '',
      optB: q.options ? q.options[1] || '' : '',
      optC: q.options ? q.options[2] || '' : '',
      optD: q.options ? q.options[3] || '' : '',
      correctAnswer: corrAns,
      explanation: q.explanation || '',
    });

    if (localImgPath) {
      try {
        const ext = path.extname(localImgPath).replace('.', '').toLowerCase() || 'png';
        const imgId = workbook.addImage({
          filename: localImgPath,
          extension: ext === 'jpg' ? 'jpeg' : ext,
        });
        worksheet.getRow(rowNumber).height = 90;
        worksheet.addImage(imgId, {
          tl: { col: 4, row: rowNumber - 1 },
          ext: { width: 200, height: 95 },
        });
      } catch (e) {
        console.error('Warning embedding stored image in export:', e.message);
      }
    }
  });

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.alignment = { vertical: 'middle', wrapText: true };
    }
  });

  applyQuestionSheetValidations(worksheet, Math.max(questions.length + 100, 500));

  return await workbook.xlsx.writeBuffer();
};

/**
 * Generates an Excel (.xlsx) template buffer for bulk Employee account registration.
 */
const generateEmployeeExcelTemplate = async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Employee Accounts');

  worksheet.columns = [
    { header: '#', key: 'sno', width: 8 },
    { header: 'Employee Number', key: 'employeeId', width: 18 },
    { header: 'Display Name', key: 'name', width: 25 },
    { header: 'Department', key: 'department', width: 22 },
    { header: 'Designation', key: 'designation', width: 22 },
    { header: 'Level', key: 'level', width: 12 },
    { header: 'Mobile Phone', key: 'mobilePhone', width: 18 },
    { header: 'Work Email', key: 'email', width: 30 },
    { header: 'Reporting Manager', key: 'reportingManager', width: 25 },
    { header: 'Reporting Manager ID', key: 'reportingManagerId', width: 22 },
  ];

  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: '1F4E78' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  return await workbook.xlsx.writeBuffer();
};

/**
 * Generates an Excel (.xlsx) buffer containing detailed exam results.
 */
const exportExamResultsExcel = async (attempts = [], sheetName = 'Exam Results') => {
  const workbook = new ExcelJS.Workbook();
  const safeSheet = String(sheetName || 'Exam Results').replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Exam Results';
  const worksheet = workbook.addWorksheet(safeSheet);

  worksheet.columns = [
    { header: 'Employee ID', key: 'employeeId', width: 14 },
    { header: 'Employee Name', key: 'employeeName', width: 26 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Department', key: 'department', width: 22 },
    { header: 'Phase / Level', key: 'level', width: 16 },
    { header: 'Score', key: 'score', width: 10 },
    { header: 'Total Questions', key: 'totalQuestions', width: 16 },
    { header: 'Percentage (%)', key: 'percentage', width: 15 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Easy (Correct/Total)', key: 'easy', width: 20 },
    { header: 'Moderate (Correct/Total)', key: 'moderate', width: 22 },
    { header: 'Tough (Correct/Total)', key: 'tough', width: 20 },
    { header: 'Camera Status', key: 'cameraStatus', width: 16 },
    { header: 'Proctoring Photos', key: 'snapshots', width: 18 },
    { header: 'Profile Photo', key: 'hasPhoto', width: 14 },
    { header: 'Attempt Date & Time', key: 'completedAt', width: 22 },
  ];

  const headerRow = worksheet.getRow(1);
  headerRow.height = 26;
  headerRow.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: '1F4E78' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.autoFilter = 'A1:P1';

  const phaseLabelMap = { L1: 'Phase I (L1)', L2: 'Phase II (L2)', L3: 'Phase III (L3)' };

  for (const a of attempts) {
    const b = a.breakdown || {};
    const dt = a.completedAt || a.createdAt;
    const empObj = a.employee && typeof a.employee === 'object' ? a.employee : null;
    const hasPhoto = Boolean(a.certificatePhotoUrl || empObj?.profilePhotoUrl);

    worksheet.addRow({
      employeeId: a.employeeId || '',
      employeeName: a.employeeName || '',
      email: empObj?.email || '',
      department: a.department || '',
      level: phaseLabelMap[a.level] || a.level || 'Phase I (L1)',
      score: a.score ?? 0,
      totalQuestions: a.totalQuestions ?? 25,
      percentage: a.percentage ?? 0,
      status: a.status || '',
      easy: `${b.easyCorrect ?? 0} / ${b.easyTotal ?? 0}`,
      moderate: `${b.moderateCorrect ?? 0} / ${b.moderateTotal ?? 0}`,
      tough: `${b.toughCorrect ?? 0} / ${b.toughTotal ?? 0}`,
      cameraStatus: a.cameraStatus || 'NOT_CHECKED',
      snapshots: Array.isArray(a.proctoringSnapshots) ? a.proctoringSnapshots.length : 0,
      hasPhoto: hasPhoto ? 'Uploaded' : 'Missing',
      completedAt: dt ? new Date(dt).toLocaleString('en-IN') : '',
    });
  }

  return await workbook.xlsx.writeBuffer();
};

module.exports = {
  generateExcelTemplate,
  generateWordTemplate,
  exportExistingQuestionsExcel,
  generateEmployeeExcelTemplate,
  exportExamResultsExcel,
};
