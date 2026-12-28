const ExcelJS = require('exceljs');
const { saveImageToServer } = require('./imageStorage');

const DEFAULT_EMAIL_DOMAIN = (process.env.EMAIL_DOMAIN || 'hbl.in').replace(/^@/, '');

/**
 * Parses an Excel (.xlsx) file buffer into an array of Question objects.
 * Automatically extracts any pasted pictures/diagrams in rows and saves them to the server,
 * and also matches separately uploaded high-resolution images by filename.
 */
const parseExcelDocument = async (fileBuffer, defaultDepartment = 'I&C', uploadedImagesMap = {}) => {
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
    if (diffStr === 'MEDIUM') diffStr = 'MODERATE';
    if (diffStr === 'HARD' || diffStr === 'COMPLEX') diffStr = 'TOUGH';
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

    const cellImg = getCellVal(colMap.imageUrl);
    let imageUrl = '';
    if (cellImg) {
      const normalizedName = cellImg.replace(/\\/g, '/').split('/').pop().trim().toLowerCase();
      const baseName = normalizedName.replace(/\.[^.]+$/, '');
      if (uploadedImagesMap[normalizedName]) {
        imageUrl = uploadedImagesMap[normalizedName];
      } else if (baseName && uploadedImagesMap[baseName]) {
        imageUrl = uploadedImagesMap[baseName];
      } else if (cellImg.startsWith('data:image/')) {
        const base64Match = cellImg.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
        if (base64Match) {
          imageUrl = saveImageToServer(Buffer.from(base64Match[2], 'base64'), base64Match[1]);
        }
      } else if (cellImg.startsWith('http://') || cellImg.startsWith('https://') || cellImg.startsWith('/uploads/')) {
        imageUrl = cellImg;
      }
    }
    if (!imageUrl) {
      imageUrl = imageMapByRow[rowNumber] || '';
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

    // Always enforce 1 mark per question so exam totals always match question count
    const marks = 1;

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
 * Safely extracts clean text from any ExcelJS cell value object,
 * including numbers, richText, formulas, hyperlinks, or dates.
 */
function extractTextFromCellValue(cellValue) {
  if (cellValue === null || cellValue === undefined) return '';
  if (typeof cellValue === 'object') {
    if (cellValue.result !== undefined && cellValue.result !== null) {
      return String(cellValue.result).trim();
    }
    if (cellValue.text !== undefined && cellValue.text !== null) {
      return String(cellValue.text).trim();
    }
    if (Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((t) => (t && t.text ? t.text : '')).join('').trim();
    }
  }
  let s = String(cellValue).trim();
  s = s.replace(/[\u00A0\u200B\uFEFF]/g, ' ').trim();
  if (/^\d+\.0$/.test(s)) {
    s = s.replace(/\.0$/, '');
  }
  return s;
}

/**
 * Parses an Excel (.xlsx) file buffer into an array of Employee user objects.
 * Dynamically detects the header row anywhere in the top 15 rows.
 * Tolerates variations in column names (e.g. "Employee Numbe", "Display Name", duplicate "Reporting Manager" headers).
 * Identifies Reporting Managers strictly by employee reference, not by level.
 */
const parseEmployeeExcelDocument = async (fileBuffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer);

  // 1. Locate the best worksheet that contains data rows
  let targetSheet = null;
  for (const sheet of workbook.worksheets) {
    if (sheet && sheet.rowCount >= 2) {
      targetSheet = sheet;
      break;
    }
  }
  if (!targetSheet) {
    targetSheet = workbook.worksheets[0];
  }
  if (!targetSheet) {
    throw new Error('Excel workbook contains no sheets or rows');
  }

  // 2. Scan rows 1 through 15 to locate the header row
  let headerRowNumber = 1;
  let colMap = {};
  let bestScore = 0;

  for (let r = 1; r <= Math.min(15, targetSheet.rowCount); r++) {
    const row = targetSheet.getRow(r);
    let tempColMap = {};
    let score = 0;

    row.eachCell({ includeEmpty: false }, (cell) => {
      const raw = extractTextFromCellValue(cell.value).toLowerCase();
      const val = raw.replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!val) return;

      if (
        val.includes('employee numb') ||
        val.includes('employee no') ||
        val.includes('employee id') ||
        val.includes('emp no') ||
        val.includes('emp numb') ||
        val.includes('emp id') ||
        val.includes('emp code') ||
        val.includes('employee code') ||
        val.includes('staff no') ||
        val.includes('staff id') ||
        val.includes('personnel no') ||
        val.includes('badge') ||
        val === 'id' ||
        val === 'empno' ||
        val === 'empid' ||
        val === 'empcode' ||
        val === 'code'
      ) {
        if (!tempColMap.employeeId) {
          tempColMap.employeeId = cell.col;
          score += 2;
        }
      } else if (
        !val.includes('manager') &&
        (val.includes('display name') ||
          val.includes('employee name') ||
          val.includes('emp name') ||
          val.includes('full name') ||
          val.includes('staff name') ||
          val.includes('candidate name') ||
          val === 'name' ||
          val === 'displayname')
      ) {
        if (!tempColMap.name) {
          tempColMap.name = cell.col;
          score += 2;
        }
      } else if (val.includes('department') || val.includes('dept') || val === 'division') {
        if (!tempColMap.department) {
          tempColMap.department = cell.col;
          score++;
        }
      } else if (val.includes('designation') || val.includes('desig') || val.includes('job title') || val === 'title') {
        if (!tempColMap.designation) {
          tempColMap.designation = cell.col;
          score++;
        }
      } else if (val.includes('level') || val.includes('grade') || val === 'lvl' || val === 'scale') {
        if (!tempColMap.level) {
          tempColMap.level = cell.col;
          score++;
        }
      } else if (val.includes('mobile') || val.includes('phone') || val.includes('contact') || val === 'cell') {
        if (!tempColMap.mobilePhone) {
          tempColMap.mobilePhone = cell.col;
          score++;
        }
      } else if (val.includes('email') || val.includes('e mail') || val === 'mail') {
        if (!tempColMap.email) {
          tempColMap.email = cell.col;
          score++;
        }
      } else if (
        val.includes('reporting manager id') ||
        val.includes('reporting manager no') ||
        val.includes('reporting manager emp') ||
        val.includes('reporting manager code') ||
        val.includes('manager id') ||
        val.includes('manager no') ||
        val.includes('manager code') ||
        val.includes('reporting to id') ||
        val.includes('reporting to no') ||
        val.includes('manager emp id')
      ) {
        tempColMap.reportingManagerId = cell.col;
        score++;
      } else if (
        val.includes('reporting manager') ||
        val.includes('reporting to') ||
        val.includes('manager name') ||
        val === 'manager'
      ) {
        if (!tempColMap.reportingManager) {
          tempColMap.reportingManager = cell.col;
        } else if (!tempColMap.reportingManagerId) {
          tempColMap.reportingManagerId = cell.col;
        }
        score++;
      }
    });

    if (score > bestScore) {
      bestScore = score;
      headerRowNumber = r;
      colMap = tempColMap;
    }
  }

  console.log(`[Excel Parser] Identified header row at line ${headerRowNumber} (score ${bestScore}):`, colMap);

  // 3. Fallback: If header matching did not resolve employeeId or name, infer standard positional columns
  if (!colMap.employeeId || !colMap.name) {
    console.log('[Excel Parser] Columns incomplete from headers. Applying smart positional fallback.');
    const sampleRow = targetSheet.getRow(headerRowNumber);
    const col1Val = extractTextFromCellValue(sampleRow.getCell(1).value).toLowerCase();
    const hasSerialCol =
      col1Val.includes('#') ||
      col1Val.includes('s no') ||
      col1Val.includes('s.no') ||
      col1Val.includes('sl') ||
      col1Val === 'no';

    const offset = hasSerialCol ? 1 : 0;
    if (!colMap.employeeId) colMap.employeeId = 1 + offset;
    if (!colMap.name) colMap.name = 2 + offset;
    if (!colMap.department) colMap.department = 3 + offset;
    if (!colMap.designation) colMap.designation = 4 + offset;
    if (!colMap.level) colMap.level = 5 + offset;
    if (!colMap.mobilePhone) colMap.mobilePhone = 6 + offset;
    if (!colMap.email) colMap.email = 7 + offset;
    if (!colMap.reportingManager) colMap.reportingManager = 8 + offset;
    if (!colMap.reportingManagerId) colMap.reportingManagerId = 9 + offset;
  }

  const rawRows = [];
  const managerIdsSet = new Set();
  const managerNamesSet = new Set();
  const managerDeptMap = {};

  targetSheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;

    let employeeId = extractTextFromCellValue(row.getCell(colMap.employeeId).value).toUpperCase();
    let name = extractTextFromCellValue(row.getCell(colMap.name).value);

    // If both ID and name are blank, skip empty row
    if (!employeeId && !name) return;

    employeeId = employeeId.replace(/\.0$/, '');

    // Skip summary / total rows if ID is not an employee identifier
    if (!employeeId && name) {
      const lowerName = name.toLowerCase();
      if (lowerName.includes('total') || lowerName.includes('count') || lowerName.includes('summary')) {
        return;
      }
      employeeId = `EMP_${rowNumber}`;
    }

    if (!name && employeeId) {
      name = `Employee ${employeeId}`;
    }

    let email = extractTextFromCellValue(row.getCell(colMap.email).value).toLowerCase();
    if (!email || !email.includes('@')) {
      email = `${employeeId.toLowerCase()}@${DEFAULT_EMAIL_DOMAIN}`;
    }

    const rawDept = extractTextFromCellValue(row.getCell(colMap.department).value);
    const department = normalizeDepartment(rawDept);

    const rawLevel = extractTextFromCellValue(row.getCell(colMap.level).value);
    const level = normalizeLevel(rawLevel);
    const numLevel = extractNumericLevel(rawLevel);

    const designation = extractTextFromCellValue(row.getCell(colMap.designation).value);
    const mobilePhone = extractTextFromCellValue(row.getCell(colMap.mobilePhone).value);

    let reportingManager = extractTextFromCellValue(row.getCell(colMap.reportingManager).value);
    let reportingManagerId = extractTextFromCellValue(row.getCell(colMap.reportingManagerId).value).toUpperCase();

    reportingManagerId = reportingManagerId.replace(/\.0$/, '');
    reportingManager = reportingManager.replace(/\.0$/, '');

    // Auto-swap if columns were reversed (e.g. col 8 has ID and col 9 has Name)
    const looksLikeId = (str) => /^[A-Z0-9_-]{2,12}$/i.test(str.trim());
    const looksLikeName = (str) => /[a-zA-Z]{3,}\s+[a-zA-Z]/.test(str.trim());

    if (looksLikeId(reportingManager) && looksLikeName(reportingManagerId)) {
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

  console.log(`[Excel Parser] Extracted ${rawRows.length} employee rows from worksheet "${targetSheet.name}"`);

  const finalEmployees = [];
  const processedEmployeeIds = new Set();

  for (const r of rawRows) {
    // A person is a Reporting Manager (SUPER_ADMIN) strictly if they are referenced as a Reporting Manager:
    // 1) Their employeeId was referenced in reportingManagerId of other employees
    // 2) OR their name was referenced in reportingManager of other employees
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
    if (!processedEmployeeIds.has(mgrId) && mgrId.length >= 2) {
      const sampleReportee = rawRows.find((r) => r.reportingManagerId === mgrId);
      const mgrName = sampleReportee?.reportingManager || `Reporting Manager ${mgrId}`;
      const mgrDept = managerDeptMap[mgrId] || sampleReportee?.department || 'I&C';

      finalEmployees.push({
        employeeId: mgrId,
        name: mgrName,
        email: `${mgrId.toLowerCase()}@${DEFAULT_EMAIL_DOMAIN}`,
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
  if (str.includes('ONBOARD') || str.includes('ON BOARD') || str.includes('ON-BOARD')) return 'PROJECT QC ONBOARD';
  if (str.includes('WAYSIDE') || str.includes('WAY SIDE') || str.includes('WAY-SIDE')) return 'PROJECT QC WAYSIDE';
  if (str.includes('PROJECT QC') || str.includes('PROJECT QC-CLW')) return 'PROJECT QC';
  if (str === 'QC') return 'QC';
  if (str.includes('PROJECT ENGG') || str.includes('PROJECT ENGINEERING') || str.includes('PROJECT MANAGEMENT')) return 'PROJECT ENGG';
  if (str.includes('SERVICE') || str.includes('FACTORY SERVICE')) return 'SERVICE';
  if (str.includes('I&C') || str.includes('COMMISSIONING') || str.includes('INSTALLATION') || str.includes('LOCO') || str.includes('STATION')) return 'I&C';

  return str || 'I&C';
}

module.exports = { parseExcelDocument, parseEmployeeExcelDocument, normalizeLevel, normalizeDepartment };
