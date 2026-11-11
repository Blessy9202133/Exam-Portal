const ExcelJS = require('exceljs');
const { saveImageToServer } = require('./imageStorage');

/**
 * Parses an Excel (.xlsx) file buffer into an array of Question objects.
 * Automatically extracts any pasted pictures/diagrams in rows and saves them to the server.
 */
const parseExcelDocument = async (fileBuffer, defaultDepartment = 'I&C') => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('Excel sheet is empty');
  }

  const questions = [];
  let colMap = {};

  // Extract pasted images from the Excel worksheet and store them on the server
  const imageMapByRow = {};
  try {
    const images = worksheet.getImages();
    images.forEach((img) => {
      const imgObj = workbook.getImage(img.imageId);
      if (imgObj && imgObj.buffer) {
        const ext = imgObj.extension || 'png';
        const rawRow =
          img.range && img.range.tl
            ? img.range.tl.nativeRow !== undefined
              ? img.range.tl.nativeRow
              : Math.floor(img.range.tl.row || 0)
            : null;
        if (rawRow !== null && rawRow >= 1) {
          const targetRow = rawRow + 1; // 1-indexed Excel row number
          const savedUrl = saveImageToServer(Buffer.from(imgObj.buffer), ext);
          if (savedUrl) {
            imageMapByRow[targetRow] = savedUrl;
          }
        }
      }
    });
  } catch (e) {
    console.error('Warning extracting Excel embedded images:', e.message);
  }

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell) => {
        const val = String(cell.value || '').trim().toLowerCase();
        if (val.includes('department')) colMap.department = cell.col;
        else if (val.includes('difficulty')) colMap.difficulty = cell.col;
        else if (val.includes('type')) colMap.questionType = cell.col;
        else if (val.includes('image') || val.includes('picture') || val.includes('diagram')) colMap.imageUrl = cell.col;
        else if (val.includes('question')) colMap.questionText = cell.col;
        else if (val.includes('option a') || val === 'a') colMap.optA = cell.col;
        else if (val.includes('option b') || val === 'b') colMap.optB = cell.col;
        else if (val.includes('option c') || val === 'c') colMap.optC = cell.col;
        else if (val.includes('option d') || val === 'd') colMap.optD = cell.col;
        else if (val.includes('correct') || val.includes('answer')) colMap.correctAnswer = cell.col;
        else if (val.includes('mark')) colMap.marks = cell.col;
        else if (val.includes('explanation')) colMap.explanation = cell.col;
      });
      return;
    }

    const getCellVal = (colNum) => {
      if (!colNum) return '';
      const cell = row.getCell(colNum);
      if (!cell || cell.value === null || cell.value === undefined) return '';
      if (typeof cell.value === 'object' && cell.value.result !== undefined) {
        return String(cell.value.result).trim();
      }
      return String(cell.value).trim();
    };

    const questionText = getCellVal(colMap.questionText);
    if (!questionText) return;

    let rawDept = getCellVal(colMap.department) || defaultDepartment;
    const matchedDept = normalizeDepartment(rawDept);

    let diffStr = (getCellVal(colMap.difficulty) || 'EASY').toUpperCase();
    if (diffStr === 'COMPLEX') diffStr = 'TOUGH';
    if (!['EASY', 'MODERATE', 'TOUGH'].includes(diffStr)) {
      diffStr = 'EASY';
    }

    const rawType = (getCellVal(colMap.questionType) || '').toUpperCase();
    let questionType = 'MCQ';
    if (rawType.includes('FILL') || rawType.includes('BLANK')) {
      questionType = 'FILL_BLANK';
    } else if (rawType.includes('MULTI') || rawType.includes('SELECT') || rawType.includes('CHECKBOX')) {
      questionType = 'MULTIPLE';
    }

    // Priority 1: Pasted image in the Excel row saved to server
    let imageUrl = imageMapByRow[rowNumber] || '';
    if (!imageUrl) {
      const cellImg = getCellVal(colMap.imageUrl);
      if (cellImg.startsWith('data:image/')) {
        const base64Match = cellImg.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
        if (base64Match) {
          imageUrl = saveImageToServer(Buffer.from(base64Match[2], 'base64'), base64Match[1]);
        }
      } else if (cellImg.startsWith('http://') || cellImg.startsWith('https://') || cellImg.startsWith('/uploads/')) {
        imageUrl = cellImg;
      }
    }

    const optA = getCellVal(colMap.optA);
    const optB = getCellVal(colMap.optB);
    const optC = getCellVal(colMap.optC);
    const optD = getCellVal(colMap.optD);

    let options = [];
    if (questionType !== 'FILL_BLANK') {
      options = [optA, optB, optC, optD].filter(Boolean);
      while (options.length < 4) {
        options.push(`Option ${options.length + 1}`);
      }
      options = options.slice(0, 4);
    }

    const correctAnsStr = getCellVal(colMap.correctAnswer);
    let correctOptionIndex = 0;
    let correctOptions = [];
    let correctTextAnswer = '';

    if (questionType === 'FILL_BLANK') {
      correctTextAnswer = correctAnsStr || optA || '';
    } else if (questionType === 'MULTIPLE') {
      const upperStr = correctAnsStr.toUpperCase();
      if (upperStr.includes('A') || upperStr.includes('1')) correctOptions.push(0);
      if (upperStr.includes('B') || upperStr.includes('2')) correctOptions.push(1);
      if (upperStr.includes('C') || upperStr.includes('3')) correctOptions.push(2);
      if (upperStr.includes('D') || upperStr.includes('4')) correctOptions.push(3);
      if (correctOptions.length === 0) correctOptions = [0];
      correctOptionIndex = correctOptions[0];
    } else {
      const upperStr = correctAnsStr.toUpperCase();
      if (upperStr.includes('B') || upperStr === '2') correctOptionIndex = 1;
      else if (upperStr.includes('C') || upperStr === '3') correctOptionIndex = 2;
      else if (upperStr.includes('D') || upperStr === '4') correctOptionIndex = 3;
      correctOptions = [correctOptionIndex];
    }

    const rawMarks = parseInt(getCellVal(colMap.marks), 10);
    const marks = isNaN(rawMarks) || rawMarks < 1 ? 1 : rawMarks;

    const explanation = getCellVal(colMap.explanation);

    questions.push({
      department: matchedDept,
      difficulty: diffStr,
      questionType,
      imageUrl,
      questionText,
      options,
      correctOptionIndex,
      correctOptions,
      correctTextAnswer,
      marks,
      explanation,
    });
  });

  return questions;
};

/**
 * Normalizes company job levels/grades for test question difficulty:
 * 0, 1, 2 -> L1
 * 3, 4    -> L2
 * 5, 6, 7+ -> L3
 */
function normalizeLevel(levelVal) {
  if (levelVal === null || levelVal === undefined) return 'L1';
  const str = String(levelVal).trim().toUpperCase();
  if (!str) return 'L1';

  if (str === 'L1' || str === 'LEVEL 1' || str === 'LEVEL1') return 'L1';
  if (str === 'L2' || str === 'LEVEL 2' || str === 'LEVEL2') return 'L2';
  if (str === 'L3' || str === 'LEVEL 3' || str === 'LEVEL3') return 'L3';

  const match = str.match(/\d+/);
  if (match) {
    const num = parseInt(match[0], 10);
    if (num <= 2) return 'L1';
    if (num <= 4) return 'L2';
    return 'L3';
  }

  return 'L1';
}

function extractNumericLevel(levelVal) {
  if (levelVal === null || levelVal === undefined) return 1;
  const match = String(levelVal).match(/\d+/);
  if (match) {
    return parseInt(match[0], 10);
  }
  return 1;
}

/**
 * Parses an Excel (.xlsx) file buffer into an array of Employee user objects.
 * Identifies Reporting Managers (employees who are referenced as a Reporting Manager by other employees)
 * and assigns them role SUPER_ADMIN, while all other employees get role EMPLOYEE.
 * Level is NOT used to determine Super Admin.
 */
const parseEmployeeExcelDocument = async (fileBuffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('Excel sheet is empty');
  }

  let colMap = {};

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell) => {
        const val = String(cell.value || '').trim().toLowerCase();
        if (
          val.includes('employee number') ||
          val.includes('employee id') ||
          val.includes('emp no') ||
          val.includes('emp number') ||
          val === 'id'
        ) {
          colMap.employeeId = cell.col;
        } else if (val.includes('display name') || val.includes('full name') || val === 'name') {
          colMap.name = cell.col;
        } else if (val.includes('department') || val === 'dept') {
          colMap.department = cell.col;
        } else if (val.includes('designation') || val.includes('title')) {
          colMap.designation = cell.col;
        } else if (val.includes('level') || val === 'lvl' || val === 'grade') {
          colMap.level = cell.col;
        } else if (val.includes('mobile') || val.includes('phone') || val === 'contact') {
          colMap.mobilePhone = cell.col;
        } else if (val.includes('work email') || val.includes('email') || val === 'mail') {
          colMap.email = cell.col;
        } else if (
          val.includes('reporting manager id') ||
          val.includes('reporting manager no') ||
          val.includes('reporting manager emp') ||
          val.includes('manager id') ||
          val.includes('manager no')
        ) {
          colMap.reportingManagerId = cell.col;
        } else if (
          val.includes('reporting manager') ||
          val.includes('manager name') ||
          val === 'manager' ||
          val.includes('reporting to')
        ) {
          if (!colMap.reportingManager) {
            colMap.reportingManager = cell.col;
          } else if (!colMap.reportingManagerId) {
            colMap.reportingManagerId = cell.col;
          }
        }
      });
    }
  });

  const getCellValFromRow = (row, colNum) => {
    if (!colNum) return '';
    const cell = row.getCell(colNum);
    if (!cell || cell.value === null || cell.value === undefined) return '';
    if (typeof cell.value === 'object' && cell.value.result !== undefined) {
      return String(cell.value.result).trim();
    }
    return String(cell.value).trim();
  };

  const rawRows = [];
  const managerIdsSet = new Set();
  const managerNamesSet = new Set();
  const managerDeptMap = {};

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const employeeId = getCellValFromRow(row, colMap.employeeId).toUpperCase();
    const name = getCellValFromRow(row, colMap.name);
    if (!employeeId || !name) return;

    let email = getCellValFromRow(row, colMap.email).toLowerCase();
    if (!email) {
      email = `${employeeId.toLowerCase()}@examportal.com`;
    }

    const rawDept = getCellValFromRow(row, colMap.department);
    const department = normalizeDepartment(rawDept);

    const rawLevel = getCellValFromRow(row, colMap.level);
    const level = normalizeLevel(rawLevel);
    const numLevel = extractNumericLevel(rawLevel);

    const designation = getCellValFromRow(row, colMap.designation);
    const mobilePhone = getCellValFromRow(row, colMap.mobilePhone);

    let reportingManager = getCellValFromRow(row, colMap.reportingManager);
    let reportingManagerId = getCellValFromRow(row, colMap.reportingManagerId).toUpperCase();

    // Auto-swap if columns were reversed in the Excel sheet
    if (/^\d+$/.test(reportingManager) && /[a-zA-Z\s]{3,}/.test(reportingManagerId)) {
      const tmp = reportingManager;
      reportingManager = reportingManagerId;
      reportingManagerId = tmp;
    }

    if (reportingManagerId) {
      managerIdsSet.add(reportingManagerId);
      if (department) managerDeptMap[reportingManagerId] = department;
    }
    if (reportingManager) {
      managerNamesSet.add(reportingManager.toUpperCase());
    }

    rawRows.push({
      employeeId,
      name,
      email,
      department,
      level,
      rawLevel: String(rawLevel || '').trim(),
      numLevel,
      designation,
      mobilePhone,
      reportingManager,
      reportingManagerId,
    });
  });

  const finalEmployees = [];
  const processedEmployeeIds = new Set();

  for (const r of rawRows) {
    // A person is a Reporting Manager (SUPER_ADMIN) strictly if they are referenced as a Reporting Manager:
    // 1) Their employeeId was referenced in reportingManagerId of other employees
    // 2) OR their name was referenced in reportingManager of other employees
    // Levels (0,1,2->L1; 3,4->L2; 5,6,7+->L3) are strictly for assessment question grading, NOT for assigning Super Admin.
    const isManager =
      managerIdsSet.has(r.employeeId) ||
      managerNamesSet.has(r.name.toUpperCase());

    r.role = isManager ? 'SUPER_ADMIN' : 'EMPLOYEE';
    finalEmployees.push(r);
    processedEmployeeIds.add(r.employeeId);
  }

  // Fallback: If a manager was referenced in reportingManagerId but did NOT have their own row in the excel,
  // automatically create a SUPER_ADMIN account for them so they can log in
  for (const mgrId of managerIdsSet) {
    if (!processedEmployeeIds.has(mgrId) && mgrId.length >= 3) {
      const sampleReportee = rawRows.find((r) => r.reportingManagerId === mgrId);
      const mgrName = sampleReportee?.reportingManager || `Reporting Manager ${mgrId}`;
      const mgrDept = managerDeptMap[mgrId] || sampleReportee?.department || 'I&C';

      finalEmployees.push({
        employeeId: mgrId,
        name: mgrName,
        email: `${mgrId.toLowerCase()}@examportal.com`,
        department: mgrDept,
        level: 'L3',
        rawLevel: '6',
        designation: 'Reporting Manager',
        mobilePhone: '',
        reportingManager: '',
        reportingManagerId: '',
        role: 'SUPER_ADMIN',
      });
      processedEmployeeIds.add(mgrId);
    }
  }

  return finalEmployees;
};

function normalizeDepartment(deptStr) {
  if (!deptStr) return 'I&C';
  const str = String(deptStr).trim().toUpperCase();

  if (str === 'ENGINEERING') return 'ENGINEERING';
  if (str.includes('IV&V') || str.includes('IV AND V') || str.includes('IV & V')) return 'IV&V';
  if (str.includes('PERFORMANCE') || str.includes('ANALYSIS') || str.includes('ANALYTICS')) return 'PERFORMANCE ANALYSIS';
  if (str === 'PRODUCTION QC' || str.includes('PROD QC')) return 'PRODUCTION QC';
  if (str === 'PRODUCTION') return 'PRODUCTION';
  if (str.includes('PROJECT QC') || str.includes('PROJECT QC-CLW')) return 'PROJECT QC';
  if (str === 'QC') return 'QC';
  if (str.includes('PROJECT ENGG') || str.includes('PROJECT ENGINEERING') || str.includes('PROJECT MANAGEMENT')) return 'PROJECT ENGG';
  if (str.includes('SERVICE') || str.includes('FACTORY SERVICE')) return 'SERVICE';
  if (str.includes('I&C') || str.includes('COMMISSIONING') || str.includes('INSTALLATION') || str.includes('LOCO') || str.includes('STATION')) return 'I&C';

  return 'I&C';
}

module.exports = { parseExcelDocument, parseEmployeeExcelDocument, normalizeLevel, normalizeDepartment };
