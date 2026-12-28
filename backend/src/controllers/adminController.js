const path = require('path');
const Employee = require('../models/Employee');
const Question = require('../models/Question');
const ExamAttempt = require('../models/ExamAttempt');
const { parseWordDocument } = require('../utils/wordParser');
const { parseExcelDocument, parseEmployeeExcelDocument } = require('../utils/excelParser');
const { saveImageToServer } = require('../utils/imageStorage');
const {
  generateExcelTemplate,
  generateWordTemplate,
  exportExistingQuestionsExcel,
  generateEmployeeExcelTemplate,
  exportExamResultsExcel,
} = require('../utils/templateGenerator');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { sendExamEnabledEmail } = require('../utils/mailer');
const { getNextPhaseEligibility } = require('../utils/phaseReminderScheduler');

// Primary Master Admin Employee ID from environment
const PRIMARY_ADMIN_ID = (process.env.ADMIN_EMPLOYEE_ID || '123456').trim().toUpperCase();

// Helper to safely query employees by Mongo _id or Employee ID string
const buildEmployeeIdQuery = (ids) => {
  const rawIds = ids.map((id) => String(id).trim().toUpperCase());
  const validObjectIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
  const orConditions = [{ employeeId: { $in: rawIds } }];
  if (validObjectIds.length > 0) {
    orConditions.push({ _id: { $in: validObjectIds } });
  }
  return { $or: orConditions, role: { $ne: 'ADMIN' } };
};

// Helper to build reporting manager query conditions for Super Admin
const buildManagerReporteeFilter = (user) => {
  const managerId = (user?.employeeId || '').trim().toUpperCase();
  const managerName = (user?.name || '').trim();
  const orConditions = [];
  if (managerId) orConditions.push({ reportingManagerId: managerId });
  if (managerName) orConditions.push({ reportingManager: { $regex: new RegExp(`^${managerName}$`, 'i') } });
  return orConditions;
};

const buildScopedAttemptsFilter = async (user) => {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'HOD';
  const filter = {};

  if (isSuperAdmin) {
    const orConditions = buildManagerReporteeFilter(user);
    let reporteeEmpIds = [];
    if (orConditions.length > 0) {
      const reportees = await Employee.find({ $or: orConditions }).select('employeeId');
      reporteeEmpIds = reportees.map((e) => e.employeeId);
    }

    if (reporteeEmpIds.length > 0) {
      filter.employeeId = { $in: reporteeEmpIds };
    } else if (user?.department) {
      filter.department = user.department;
    }
  }
  return filter;
};

// Get all exam attempts across employees (scoped to reporting manager reportees for Super Admin)
const getAllAttempts = async (req, res) => {
  try {
    const filter = await buildScopedAttemptsFilter(req.user);

    const attempts = await ExamAttempt.find(filter)
      .populate('employee', 'profilePhotoUrl')
      .select('-answers')
      .sort({ completedAt: -1 });
    const formattedAttempts = attempts.map((a) => {
      const obj = a.toObject();
      if (!obj.certificatePhotoUrl && obj.employee && obj.employee.profilePhotoUrl) {
        obj.certificatePhotoUrl = obj.employee.profilePhotoUrl;
      }
      if (obj.employee && typeof obj.employee === 'object') {
        obj.employee = obj.employee._id;
      }
      return obj;
    });
    res.json(formattedAttempts);
  } catch (error) {
    console.error('Error fetching attempts:', error);
    res.status(500).json({ message: 'Error fetching attempts' });
  }
};

// Export Exam Results to Excel (.xlsx), optionally filtered by month (YYYY-MM)
const exportExamResults = async (req, res) => {
  try {
    const filter = await buildScopedAttemptsFilter(req.user);
    const monthParam = String(req.query?.month || '').trim();

    if (/^\d{4}-\d{2}$/.test(monthParam)) {
      const [yearStr, monStr] = monthParam.split('-');
      const year = Number(yearStr);
      const monIdx = Number(monStr) - 1;
      const startDate = new Date(year, monIdx, 1, 0, 0, 0, 0);
      const endDate = new Date(year, monIdx + 1, 1, 0, 0, 0, 0);
      filter.completedAt = { $gte: startDate, $lt: endDate };
    }

    const attempts = await ExamAttempt.find(filter)
      .populate('employee', 'email profilePhotoUrl')
      .select('-answers')
      .sort({ completedAt: -1 });

    const label = /^\d{4}-\d{2}$/.test(monthParam) ? `Results ${monthParam}` : 'All Exam Results';
    const buffer = await exportExamResultsExcel(attempts, label);
    const fileTag = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : 'All';

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Exam_Results_${fileTag}.xlsx"`);
    res.send(buffer);
  } catch (error) {
    console.error('Error exporting exam results:', error);
    res.status(500).json({ message: 'Failed to export exam results' });
  }
};

// Get stats summary for Admin Dashboard (dynamically scoped to Reporting Manager / Super Admin)
const getStats = async (req, res) => {
  try {
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    const userDept = req.user?.department || 'I&C';
    const managerName = req.user?.name || '';
    const managerId = req.user?.employeeId || '';

    const OFFICIAL_DEPARTMENTS = [
      'ENGINEERING',
      'I&C',
      'IV&V',
      'PERFORMANCE ANALYSIS',
      'PRODUCTION',
      'PRODUCTION QC',
      'PROJECT ENGG',
      'PROJECT QC',
      'PROJECT QC ONBOARD',
      'PROJECT QC WAYSIDE',
      'QC',
      'SERVICE',
    ];

    let departments = [];
    let empFilter = { role: { $ne: 'ADMIN' } };
    let qFilter = {};
    let attemptFilter = {};

    if (isSuperAdmin) {
      const orConditions = buildManagerReporteeFilter(req.user);
      if (orConditions.length > 0) {
        empFilter.$or = orConditions;
        empFilter.employeeId = { $ne: req.user.employeeId };
        const reportees = await Employee.find({ $or: orConditions, employeeId: { $ne: req.user.employeeId } }).select('employeeId');
        const reporteeEmpIds = reportees.map((e) => e.employeeId);
        attemptFilter = { employeeId: { $in: reporteeEmpIds } };
      } else {
        empFilter.department = userDept;
        attemptFilter.department = userDept;
      }

      const [reporteeDepts, mgrDoc] = await Promise.all([
        Employee.distinct('department', empFilter),
        Employee.findOne({ employeeId: req.user.employeeId }).select('managedDepartments'),
      ]);
      const deptSet = new Set([userDept, ...reporteeDepts, ...(mgrDoc?.managedDepartments || [])].filter(Boolean));
      departments = [...deptSet].sort();
      qFilter = { department: { $in: departments } };
    } else {
      const empDepts = await Employee.distinct('department');
      const qDepts = await Question.distinct('department');
      const combined = [...new Set([...OFFICIAL_DEPARTMENTS, ...empDepts, ...qDepts])];
      departments = combined.filter(Boolean).sort();
    }

    const [totalEmployees, totalQuestions, totalAttempts] = await Promise.all([
      Employee.countDocuments(empFilter),
      Question.countDocuments(qFilter),
      ExamAttempt.countDocuments(attemptFilter),
    ]);

    // Aggregate uploaded question statistics per department
    const deptStats = await Promise.all(
      departments.map(async (dept) => {
        const questionCount = await Question.countDocuments({ department: dept });
        const employeeCount = isSuperAdmin
          ? await Employee.countDocuments({ ...empFilter, department: dept })
          : await Employee.countDocuments({ department: dept, role: 'EMPLOYEE' });
        const lastQ = await Question.findOne({ department: dept }).sort({ createdAt: -1 });
        return {
          department: dept,
          questionCount,
          employeeCount,
          lastUploadedAt: lastQ ? lastQ.createdAt : null,
          status: questionCount > 0 ? 'ACTIVE' : 'NO_QUESTIONS',
        };
      })
    );

    const recentAttempts = await ExamAttempt.find(attemptFilter)
      .select('employeeName department level score percentage status completedAt')
      .sort({ completedAt: -1 })
      .limit(10);

    res.json({
      totalEmployees,
      totalQuestions,
      totalAttempts,
      deptStats,
      recentAttempts,
      isHod: isSuperAdmin,
      isSuperAdmin,
      managerName,
      managerId,
      hodDepartment: isSuperAdmin ? userDept : null,
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ message: 'Error fetching stats' });
  }
};

// Download Department-specific Excel Template for Managers
const getExcelTemplate = async (req, res) => {
  try {
    const department = req.query.department || 'I&C';
    const buffer = await generateExcelTemplate(department);
    const safeDept = department.replace(/[^a-zA-Z0-9]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDept}_Question_Template.xlsx"`);
    res.send(buffer);
  } catch (error) {
    console.error('Error generating Excel template:', error);
    res.status(500).json({ message: 'Failed to generate Excel template' });
  }
};

// Download Department-specific Word Template for Managers
const getWordTemplate = async (req, res) => {
  try {
    const department = req.query.department || 'I&C';
    const buffer = await generateWordTemplate(department);
    const safeDept = department.replace(/[^a-zA-Z0-9]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDept}_Question_Template.docx"`);
    res.send(buffer);
  } catch (error) {
    console.error('Error generating Word template:', error);
    res.status(500).json({ message: 'Failed to generate Word template' });
  }
};

// Bulk Upload/Re-upload Questions for a Department
const uploadQuestionsFile = async (req, res) => {
  try {
    const excelFile = req.file || (req.files && req.files.file && req.files.file[0]);
    if (!excelFile) {
      return res.status(400).json({ message: 'No template file (.xlsx or .xls) provided' });
    }

    const isHod = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    let targetDepartment = (req.body.department || 'I&C').trim();
    if (isHod && req.user?.department) {
      const orConditions = buildManagerReporteeFilter(req.user);
      const reporteeFilter = orConditions.length > 0
        ? { $or: orConditions, employeeId: { $ne: req.user.employeeId } }
        : { department: req.user.department };
      const [reporteeDepts, mgrDoc] = await Promise.all([
        Employee.distinct('department', reporteeFilter),
        Employee.findOne({ employeeId: req.user.employeeId }).select('managedDepartments'),
      ]);
      const allowedDepts = new Set([req.user.department, ...reporteeDepts, ...(mgrDoc?.managedDepartments || [])].filter(Boolean));
      if (!allowedDepts.has(targetDepartment)) {
        targetDepartment = req.user.department;
      }
    }
    const mode = req.body.mode || 'REPLACE';
    const fileName = excelFile.originalname.toLowerCase();

    // Save any separately attached high-resolution question images at full original quality
    const uploadedImagesMap = {};
    const imageFiles = (req.files && req.files.images) || [];
    for (const imgFile of imageFiles) {
      if (!imgFile || !imgFile.buffer) continue;
      const savedUrl = saveImageToServer(imgFile.buffer, imgFile.mimetype || path.extname(imgFile.originalname));
      if (savedUrl) {
        const lowerName = path.basename(imgFile.originalname).trim().toLowerCase();
        const baseName = path.parse(lowerName).name.trim().toLowerCase();
        uploadedImagesMap[lowerName] = savedUrl;
        if (baseName && !uploadedImagesMap[baseName]) {
          uploadedImagesMap[baseName] = savedUrl;
        }
      }
    }

    let parsedQuestions = [];

    if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
      parsedQuestions = await parseExcelDocument(excelFile.buffer, targetDepartment, uploadedImagesMap);
    } else {
      return res.status(400).json({ message: 'Unsupported file type. Please upload an Excel (.xlsx or .xls) file.' });
    }

    if (parsedQuestions.length === 0) {
      return res.status(400).json({
        message: 'No valid questions could be parsed from the file. Please check the template format.',
      });
    }

    parsedQuestions.forEach((q) => (q.department = targetDepartment));

    if (mode === 'REPLACE') {
      await Question.deleteMany({ department: targetDepartment });
    }

    const inserted = await Question.insertMany(parsedQuestions);

    res.json({
      message: `Successfully uploaded ${inserted.length} questions for ${targetDepartment} department!`,
      importedCount: inserted.length,
      department: targetDepartment,
    });
  } catch (error) {
    console.error('File upload error:', error);
    if (error.message && error.message.startsWith('Invalid Word format')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Failed to process template file', error: error.message });
  }
};

// Get all employees
const getEmployees = async (req, res) => {
  try {
    const employees = await Employee.find().select('-password').sort({ createdAt: -1 });
    res.json(employees);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching employees' });
  }
};

// Create / Register New Employee User
const createEmployee = async (req, res) => {
  try {
    const {
      employeeId,
      name,
      email,
      password,
      department,
      level,
      rawLevel,
      designation,
      mobilePhone,
      reportingManager,
      reportingManagerId,
      role,
    } = req.body;

    if (!employeeId || !name || !email || !department || !level) {
      return res.status(400).json({ message: 'Employee ID, Name, Email, Department, and Level are required.' });
    }

    const existingEmp = await Employee.findOne({
      $or: [{ employeeId: employeeId.toUpperCase() }, { email: email.toLowerCase() }],
    });

    if (existingEmp) {
      return res.status(400).json({ message: 'An employee with this ID or Email already exists.' });
    }

    const empPassword = password && password.trim().length > 0 ? password.trim() : employeeId.trim().toUpperCase();
    const hashedPassword = await bcrypt.hash(empPassword, 10);

    const newEmp = new Employee({
      employeeId: employeeId.toUpperCase(),
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      department,
      level,
      rawLevel: rawLevel ? String(rawLevel).trim() : '',
      designation: designation ? designation.trim() : '',
      mobilePhone: mobilePhone ? mobilePhone.trim() : '',
      reportingManager: reportingManager ? reportingManager.trim() : '',
      reportingManagerId: reportingManagerId ? reportingManagerId.trim().toUpperCase() : '',
      role: role || 'EMPLOYEE',
    });

    await newEmp.save();

    res.status(201).json({
      message: `Employee ${name} (${employeeId.toUpperCase()}) registered successfully!`,
      employee: {
        id: newEmp._id,
        employeeId: newEmp.employeeId,
        name: newEmp.name,
        email: newEmp.email,
        department: newEmp.department,
        level: newEmp.level,
        reportingManager: newEmp.reportingManager,
        reportingManagerId: newEmp.reportingManagerId,
        role: newEmp.role,
      },
    });
  } catch (error) {
    console.error('Error creating employee:', error);
    res.status(500).json({ message: 'Failed to create employee user' });
  }
};

// Delete Employee User
const deleteEmployee = async (req, res) => {
  try {
    const empId = req.params.id;
    const emp = await Employee.findById(empId);

    if (!emp) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    if (emp.role === 'ADMIN' && (emp.employeeId === PRIMARY_ADMIN_ID || emp.employeeId === 'ADMIN101')) {
      return res.status(400).json({ message: 'Primary System Administrator account cannot be deleted.' });
    }

    await Employee.findByIdAndDelete(empId);
    res.json({ message: `Employee ${emp.name} deleted successfully.` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete employee' });
  }
};

// Update / Edit Employee User Profile
const updateEmployee = async (req, res) => {
  try {
    const empId = req.params.id;
    const {
      name,
      email,
      department,
      level,
      rawLevel,
      designation,
      mobilePhone,
      reportingManager,
      reportingManagerId,
      managedDepartments,
      role,
      password,
    } = req.body;

    const emp = await Employee.findById(empId);
    if (!emp) {
      return res.status(404).json({ message: 'Employee not found.' });
    }

    // Check email uniqueness if changed
    if (email && email.toLowerCase() !== emp.email.toLowerCase()) {
      const emailExists = await Employee.findOne({
        email: email.toLowerCase(),
        _id: { $ne: empId },
      });
      if (emailExists) {
        return res.status(400).json({ message: 'This email is already in use by another user.' });
      }
      emp.email = email.toLowerCase().trim();
    }

    if (name) emp.name = name.trim();
    if (department) emp.department = department.trim();
    if (level) emp.level = level;
    if (rawLevel !== undefined) emp.rawLevel = rawLevel ? String(rawLevel).trim() : '';
    if (designation !== undefined) emp.designation = designation ? designation.trim() : '';
    if (mobilePhone !== undefined) emp.mobilePhone = mobilePhone ? mobilePhone.trim() : '';
    if (reportingManager !== undefined) emp.reportingManager = reportingManager ? reportingManager.trim() : '';
    if (reportingManagerId !== undefined) emp.reportingManagerId = reportingManagerId ? reportingManagerId.trim().toUpperCase() : '';
    if (Array.isArray(managedDepartments)) {
      emp.managedDepartments = [...new Set(managedDepartments.map((d) => String(d).trim().toUpperCase()).filter(Boolean))];
    }

    // Guard Primary Admin from being demoted from ADMIN
    if (emp.employeeId === PRIMARY_ADMIN_ID && role && role !== 'ADMIN') {
      return res.status(400).json({ message: 'Cannot demote Primary System Administrator from ADMIN role.' });
    }
    if (role) emp.role = role;

    // Reset password if provided
    if (password && password.trim().length > 0) {
      emp.password = await bcrypt.hash(password.trim(), 10);
    }

    await emp.save();

    res.json({
      message: `Employee ${emp.name} (${emp.employeeId}) profile updated successfully!`,
      employee: {
        id: emp._id,
        _id: emp._id,
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        department: emp.department,
        level: emp.level,
        reportingManager: emp.reportingManager,
        reportingManagerId: emp.reportingManagerId,
        role: emp.role,
        designation: emp.designation,
        mobilePhone: emp.mobilePhone,
      },
    });
  } catch (error) {
    console.error('Error updating employee:', error);
    res.status(500).json({ message: 'Failed to update employee profile', error: error.message });
  }
};

// Export Existing Active Database Questions for a Department
const exportQuestionsData = async (req, res) => {
  try {
    const department = req.query.department || 'I&C';
    const buffer = await exportExistingQuestionsExcel(department);
    const safeDept = department.replace(/[^a-zA-Z0-9]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDept}_Active_Questions.xlsx"`);
    res.send(buffer);
  } catch (error) {
    console.error('Error exporting question data:', error);
    res.status(500).json({ message: 'Failed to export questions data' });
  }
};

// Download Blank Excel Template for Bulk Employee Account Creation
const getEmployeeExcelTemplate = async (req, res) => {
  try {
    const buffer = await generateEmployeeExcelTemplate();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Employee_Import_Template.xlsx"');
    res.send(buffer);
  } catch (error) {
    console.error('Error generating Employee Excel template:', error);
    res.status(500).json({ message: 'Failed to generate Employee template' });
  }
};

// Bulk Upload Employee Accounts from Excel (.xlsx)
const uploadEmployeeExcel = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No Excel file provided' });
    }

    console.log('[Bulk Upload] Received file:', req.file.originalname, 'Size:', req.file.size, 'bytes');
    const parsedEmployees = await parseEmployeeExcelDocument(req.file.buffer);
    console.log('[Bulk Upload] Successfully parsed:', parsedEmployees.length, 'employees');

    if (parsedEmployees.length === 0) {
      return res.status(400).json({ message: 'No valid employee rows could be parsed from the file. Please verify that the Excel sheet contains Employee Number and Name columns.' });
    }

    let createdCount = 0;
    let updatedCount = 0;
    let managersCount = 0;

    for (const empData of parsedEmployees) {
      let assignedRole = empData.role;
      if (assignedRole !== 'SUPER_ADMIN') {
        const hasReporteesInDb = await Employee.exists({
          $or: [
            { reportingManagerId: empData.employeeId },
            { reportingManager: empData.name }
          ]
        });
        if (hasReporteesInDb) {
          assignedRole = 'SUPER_ADMIN';
        }
      }

      if (assignedRole === 'SUPER_ADMIN') {
        managersCount++;
      }

      const existing = await Employee.findOne({ employeeId: empData.employeeId });
      if (existing) {
        existing.name = empData.name || existing.name;
        existing.email = empData.email || existing.email;
        existing.department = empData.department || existing.department;
        existing.level = empData.level || existing.level;
        existing.rawLevel = empData.rawLevel || existing.rawLevel;
        if (existing.employeeId === PRIMARY_ADMIN_ID) {
          // Guard Master Admin from role modification
        } else {
          existing.role = assignedRole || existing.role;
        }
        if (empData.reportingManager !== undefined) existing.reportingManager = empData.reportingManager;
        if (empData.reportingManagerId !== undefined) existing.reportingManagerId = empData.reportingManagerId;
        if (empData.designation) existing.designation = empData.designation;
        if (empData.mobilePhone) existing.mobilePhone = empData.mobilePhone;
        await existing.save();
        updatedCount++;
      } else {
        const passwordHash = await bcrypt.hash(empData.employeeId, 10);
        const newEmp = new Employee({
          ...empData,
          role: assignedRole,
          password: passwordHash,
        });
        await newEmp.save();
        createdCount++;
      }
    }

    res.json({
      message: `Successfully processed ${parsedEmployees.length} records (${createdCount} new registered, ${updatedCount} updated, ${managersCount} designated as Super Admin / Reporting Managers)! Initial password is set to Employee Number.`,
      createdCount,
      updatedCount,
      managersCount,
      totalCount: parsedEmployees.length,
    });
  } catch (error) {
    console.error('Error importing employee Excel:', error);
    res.status(500).json({ message: 'Failed to import employee Excel file', error: error.message });
  }
};

// Get Exam Access Directory for Admin (scoped to Reporting Manager reportees for Super Admin)
const getExamAccessList = async (req, res) => {
  try {
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    const { department, status, search } = req.query;
    let baseConditions = [{ role: { $ne: 'ADMIN' } }];

    if (isSuperAdmin) {
      // Exclude oneself from one's own exam candidate list
      baseConditions.push({ employeeId: { $ne: req.user.employeeId } });
      const orConditions = buildManagerReporteeFilter(req.user);
      if (orConditions.length > 0) {
        baseConditions.push({ $or: orConditions });
      } else if (req.user?.department) {
        baseConditions.push({ department: req.user.department });
      }
      if (department && department.trim()) {
        baseConditions.push({ department: department.trim() });
      }
    } else {
      // Full Master Admin sees all potential test candidates across company (excluding Master Admin itself)
      baseConditions.push({ employeeId: { $ne: PRIMARY_ADMIN_ID } });
      if (department && department.trim()) {
        baseConditions.push({ department: department.trim() });
      }
    }

    if (search && search.trim()) {
      const term = search.trim();
      baseConditions.push({
        $or: [
          { employeeId: { $regex: term, $options: 'i' } },
          { name: { $regex: term, $options: 'i' } },
          { email: { $regex: term, $options: 'i' } },
          { reportingManager: { $regex: term, $options: 'i' } },
          { reportingManagerId: { $regex: term, $options: 'i' } },
        ],
      });
    }

    const query = baseConditions.length === 1 ? baseConditions[0] : { $and: baseConditions };

    const employees = await Employee.find(query)
      .select('-password')
      .sort({ createdAt: -1 });

    const empIds = employees.map((emp) => emp._id);
    const passedAttempts = await ExamAttempt.find({
      employee: { $in: empIds },
      status: 'PASSED',
    })
      .select('employee level completedAt createdAt')
      .sort({ completedAt: -1, createdAt: -1 });

    const latestPassedMap = new Map();
    for (const attempt of passedAttempts) {
      const key = String(attempt.employee);
      if (!latestPassedMap.has(key)) {
        latestPassedMap.set(key, attempt);
      }
    }

    const formatted = employees.map((emp) => {
      const { dueForNextPhase, nextPhaseLabel } = getNextPhaseEligibility(
        latestPassedMap.get(String(emp._id)) || null
      );
      const access = emp.examAccess || {
        isLinkActive: false,
        accessCode: null,
        attemptsAllowed: 0,
        attemptsUsed: 0,
        status: 'NOT_ASSIGNED',
        linkGeneratedAt: null,
        lastAttemptAt: null,
        adminRemark: '',
        reattemptReason: '',
        lastReattemptGrantedAt: null,
      };

      let computedStatus = access.status || 'NOT_ASSIGNED';
      if (access.status === 'COMPLETED') {
        computedStatus = 'COMPLETED';
      } else if (access.status === 'IN_PROGRESS') {
        computedStatus = 'IN_PROGRESS';
      } else if (!access.isLinkActive) {
        if (access.attemptsUsed > 0 && access.attemptsUsed >= access.attemptsAllowed) {
          computedStatus = 'LOCKED';
        } else {
          // If the employee never wrote/opened the exam, it is NOT an attempt used or locked
          computedStatus = 'NOT_ASSIGNED';
        }
      } else {
        computedStatus = 'LINK_ACTIVE';
      }

      return {
        _id: emp._id,
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        department: emp.department,
        level: emp.level,
        rawLevel: emp.rawLevel || '',
        designation: emp.designation,
        mobilePhone: emp.mobilePhone,
        reportingManager: emp.reportingManager || '',
        reportingManagerId: emp.reportingManagerId || '',
        role: emp.role,
        dueForNextPhase,
        nextPhaseLabel,
        examAccess: {
          ...access,
          computedStatus,
        },
      };
    });

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching exam access list:', error);
    res.status(500).json({ message: 'Error fetching exam access roster' });
  }
};

// Enable Exam Link & Grant 1 Attempt for Selected Employees
const enableExamLinks = async (req, res) => {
  try {
    const { employeeIds, remark } = req.body;
    if (!employeeIds || !Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(400).json({ message: 'Please select at least one employee.' });
    }

    const crypto = require('crypto');
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    let query = buildEmployeeIdQuery(employeeIds);

    if (isSuperAdmin) {
      const orConditions = buildManagerReporteeFilter(req.user);
      if (orConditions.length > 0) {
        query = {
          $and: [query, { $or: orConditions }, { employeeId: { $ne: req.user.employeeId } }],
        };
      } else if (req.user?.department) {
        query.department = req.user.department;
        query.employeeId = { $ne: req.user.employeeId };
      }
    }

    const employees = await Employee.find(query);

    if (employees.length === 0) {
      return res.status(404).json({ message: 'No matching employee accounts found under your management.' });
    }

    const origin = req.headers.origin || null;
    let updatedCount = 0;
    for (const emp of employees) {
      if (!emp.examAccess) {
        emp.examAccess = {};
      }
      let nextPhaseInfo = { dueForNextPhase: false, nextPhaseLabel: '' };
      if ((emp.examAccess.attemptsUsed || 0) >= 1) {
        const latestPassed = await ExamAttempt.findOne({
          employee: emp._id,
          status: 'PASSED',
        }).sort({ completedAt: -1, createdAt: -1 });
        nextPhaseInfo = getNextPhaseEligibility(latestPassed);
      }

      if (isSuperAdmin && (emp.examAccess.attemptsUsed || 0) >= 1 && !nextPhaseInfo.dueForNextPhase) {
        return res.status(403).json({
          message: `Employee ${emp.name} (${emp.employeeId}) has already used an attempt. Please use "Grant Re-attempt (+1)" with a reason.`,
        });
      }
      if (nextPhaseInfo.dueForNextPhase) {
        emp.examAccess.superAdminReattemptCount = 0;
      }
      emp.examAccess.isLinkActive = true;
      if (!emp.examAccess.attemptsAllowed || emp.examAccess.attemptsAllowed === 0) {
        emp.examAccess.attemptsAllowed = 1;
        emp.examAccess.attemptsUsed = 0;
      } else if (emp.examAccess.attemptsUsed >= emp.examAccess.attemptsAllowed) {
        emp.examAccess.attemptsAllowed = emp.examAccess.attemptsUsed + 1;
      }
      emp.examAccess.status = 'LINK_ACTIVE';
      emp.examAccess.linkGeneratedAt = new Date();
      emp.examAccess.accessCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      emp.examAccess.adminRemark =
        remark ||
        (nextPhaseInfo.dueForNextPhase
          ? `${nextPhaseInfo.nextPhaseLabel} exam link enabled by Manager (1 attempt)`
          : 'Exam link enabled by Manager (1 attempt)');
      await emp.save();
      if (emp.email) {
        sendExamEnabledEmail({
          to: emp.email,
          employeeName: emp.name,
          employeeId: emp.employeeId,
          department: emp.department,
          origin,
          isReattempt: false,
        });
      }
      updatedCount++;
    }

    res.json({
      message: `Exam access successfully enabled for ${updatedCount} employee(s)! Each employee can now log in and take their assessment.`,
      updatedCount,
    });
  } catch (error) {
    console.error('Error enabling exam links:', error);
    res.status(500).json({ message: 'Failed to enable exam links', error: error.message });
  }
};

// Grant Permission for One More Attempt (Re-attempt) - REQUIRES COMMENT
const grantReattempt = async (req, res) => {
  try {
    const { employeeId, employeeIds, remark, comment } = req.body;
    const reasonText = (comment || remark || '').trim();

    if (!reasonText) {
      return res.status(400).json({ message: 'A comment / reason is mandatory to grant an exam re-attempt.' });
    }

    const targetIds = employeeIds || (employeeId ? [employeeId] : []);
    if (targetIds.length === 0) {
      return res.status(400).json({ message: 'Please specify an employee to grant re-attempt permission.' });
    }

    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    let query = buildEmployeeIdQuery(targetIds);

    if (isSuperAdmin) {
      const orConditions = buildManagerReporteeFilter(req.user);
      if (orConditions.length > 0) {
        query = {
          $and: [query, { $or: orConditions }, { employeeId: { $ne: req.user.employeeId } }],
        };
      } else if (req.user?.department) {
        query.department = req.user.department;
        query.employeeId = { $ne: req.user.employeeId };
      }
    }

    const employees = await Employee.find(query);

    if (employees.length === 0) {
      return res.status(404).json({ message: 'No matching employee accounts found under your management.' });
    }

    const origin = req.headers.origin || null;
    let updatedCount = 0;
    for (const emp of employees) {
      if (!emp.examAccess) {
        emp.examAccess = { attemptsUsed: 0 };
      }
      if (isSuperAdmin && ((emp.examAccess.superAdminReattemptCount || 0) >= 1 || (emp.examAccess.attemptsUsed || 0) >= 2)) {
        return res.status(403).json({
          message: `Super Admin can only grant 1 re-attempt per employee (${emp.name} - ${emp.employeeId}). Please contact Master Admin for additional re-attempts.`,
        });
      }
      const currentUsed = emp.examAccess.attemptsUsed || 0;
      const currentAllowed = emp.examAccess.attemptsAllowed || 0;
      emp.examAccess.attemptsAllowed = Math.max(currentAllowed, currentUsed) + 1;
      if (isSuperAdmin) {
        emp.examAccess.superAdminReattemptCount = (emp.examAccess.superAdminReattemptCount || 0) + 1;
      }
      emp.examAccess.isLinkActive = true;
      emp.examAccess.status = 'LINK_ACTIVE';
      emp.examAccess.adminRemark = reasonText;
      emp.examAccess.reattemptReason = reasonText;
      emp.examAccess.lastReattemptGrantedAt = new Date();
      await emp.save();
      if (emp.email) {
        sendExamEnabledEmail({
          to: emp.email,
          employeeName: emp.name,
          employeeId: emp.employeeId,
          department: emp.department,
          origin,
          isReattempt: true,
          reason: reasonText,
        });
      }
      updatedCount++;
    }

    res.json({
      message: `Re-attempt authorized for ${updatedCount} employee(s). Reason: "${reasonText}"`,
      updatedCount,
      reason: reasonText,
    });
  } catch (error) {
    console.error('Error granting re-attempt:', error);
    res.status(500).json({ message: 'Failed to grant re-attempt permission', error: error.message });
  }
};

// Revoke / Lock Exam Link
const revokeExamLink = async (req, res) => {
  try {
    const { employeeId, employeeIds } = req.body;
    const targetIds = employeeIds || (employeeId ? [employeeId] : []);

    if (targetIds.length === 0) {
      return res.status(400).json({ message: 'Please specify an employee to revoke access.' });
    }

    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    let query = buildEmployeeIdQuery(targetIds);

    if (isSuperAdmin) {
      const orConditions = buildManagerReporteeFilter(req.user);
      if (orConditions.length > 0) {
        query = {
          $and: [query, { $or: orConditions }, { employeeId: { $ne: req.user.employeeId } }],
        };
      } else if (req.user?.department) {
        query.department = req.user.department;
        query.employeeId = { $ne: req.user.employeeId };
      }
    }

    const employees = await Employee.find(query);

    let revokedCount = 0;
    for (const emp of employees) {
      if (!emp.examAccess) {
        emp.examAccess = {};
      }
      emp.examAccess.isLinkActive = false;
      // If the employee never wrote/opened the exam (attemptsUsed === 0), do NOT count it as an attempt used!
      if (!emp.examAccess.attemptsUsed || emp.examAccess.attemptsUsed === 0) {
        emp.examAccess.attemptsAllowed = 0;
        emp.examAccess.attemptsUsed = 0;
        emp.examAccess.status = 'NOT_ASSIGNED';
        emp.examAccess.adminRemark = 'Exam access revoked by Manager (no attempt used)';
      } else {
        emp.examAccess.status = 'LOCKED';
        emp.examAccess.adminRemark = 'Exam access revoked / locked by Manager';
      }
      await emp.save();
      revokedCount++;
    }

    res.json({
      message: `Exam access revoked/locked for ${revokedCount} employee(s).`,
      revokedCount,
    });
  } catch (error) {
    console.error('Error revoking exam link:', error);
    res.status(500).json({ message: 'Failed to revoke exam link', error: error.message });
  }
};

// Approve or Revoke Certificate Download Permission for an Exam Attempt
const setCertificateApproval = async (req, res) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.id);
    if (!attempt) {
      return res.status(404).json({ message: 'Exam attempt not found.' });
    }

    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'HOD';
    if (isSuperAdmin) {
      const orConditions = buildManagerReporteeFilter(req.user);
      const reporteeQuery = orConditions.length > 0
        ? { employeeId: attempt.employeeId, $or: orConditions }
        : { employeeId: attempt.employeeId, department: req.user.department };
      const isReportee = await Employee.exists(reporteeQuery);
      if (!isReportee || attempt.employeeId === req.user.employeeId) {
        return res.status(403).json({ message: 'You can only approve certificates for your reporting team.' });
      }
    }

    const approved = typeof req.body?.approved === 'boolean' ? req.body.approved : !attempt.certificateApproved;
    if (approved && attempt.status !== 'PASSED') {
      return res.status(400).json({ message: 'Certificate can only be approved for PASSED attempts.' });
    }
    const defaultLevelMap = { L1: 'Level - 1', L2: 'Level - 2', L3: 'Level - 3' };
    const reqLevel = typeof req.body?.certificateLevel === 'string' ? req.body.certificateLevel.trim() : '';
    attempt.certificateApproved = approved;
    attempt.certificateLevel = approved ? (reqLevel || defaultLevelMap[attempt.level] || attempt.level || 'Level - 1') : '';
    attempt.certificateApprovedBy = approved ? (req.user.name || req.user.employeeId || 'Admin') : '';
    attempt.certificateApprovedAt = approved ? new Date() : null;
    await attempt.save();

    res.json({
      message: approved
        ? `Certificate approved for ${attempt.employeeName}. They can now upload their photo and download it.`
        : `Certificate approval revoked for ${attempt.employeeName}.`,
      attempt,
    });
  } catch (error) {
    console.error('Error updating certificate approval:', error);
    res.status(500).json({ message: 'Failed to update certificate approval', error: error.message });
  }
};

module.exports = {
  getAllAttempts,
  exportExamResults,
  getStats,
  getExcelTemplate,
  getWordTemplate,
  exportQuestionsData,
  uploadQuestionsFile,
  getEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  getEmployeeExcelTemplate,
  uploadEmployeeExcel,
  getExamAccessList,
  enableExamLinks,
  grantReattempt,
  revokeExamLink,
  setCertificateApproval,
};
