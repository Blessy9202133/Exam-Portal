const express = require('express');
const router = express.Router();
const multer = require('multer');
const {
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
} = require('../controllers/adminController');
const { verifyToken, requireRole, requireAnyRole, verifyQuestionBankPassword } = require('../middleware/auth');

// Configure multer memory storage for file uploads
const upload = multer({ storage: multer.memoryStorage() });

router.use(verifyToken);
router.use(requireAnyRole('ADMIN', 'SUPER_ADMIN', 'HOD'));

router.get('/stats', getStats);
router.get('/attempts', getAllAttempts);
router.get('/attempts/export', exportExamResults);
router.post('/attempts/:id/certificate-approval', setCertificateApproval);

// Question Bank Password Verification Endpoint
router.post('/question-bank/verify-password', verifyQuestionBankPassword, (req, res) => {
  res.json({ verified: true, message: 'Question Bank password verified.' });
});

// Template Download & Data Export Routes for Department Managers (password-protected)
router.get('/template/excel', verifyQuestionBankPassword, getExcelTemplate);
router.get('/template/word', verifyQuestionBankPassword, getWordTemplate);
router.get('/export-questions', verifyQuestionBankPassword, exportQuestionsData);

// Template Upload / Re-upload Route (.xlsx or .xls with optional high-res image attachments) (password-protected)
const uploadQuestionFiles = upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'images', maxCount: 200 },
]);
router.post('/upload-template', verifyQuestionBankPassword, uploadQuestionFiles, uploadQuestionsFile);
router.post('/upload-word', verifyQuestionBankPassword, uploadQuestionFiles, uploadQuestionsFile);

// Employee Profile & User Management Routes (Restricted strictly to Master ADMIN)
router.get('/employees', requireRole('ADMIN'), getEmployees);
router.post('/employees', requireRole('ADMIN'), createEmployee);
router.put('/employees/:id', requireRole('ADMIN'), updateEmployee);
router.delete('/employees/:id', requireRole('ADMIN'), deleteEmployee);
router.get('/employees/template', requireRole('ADMIN'), getEmployeeExcelTemplate);
router.post('/employees/bulk-upload', requireRole('ADMIN'), upload.single('file'), uploadEmployeeExcel);

// Exam Link & Attempt Access Control Routes
router.get('/exam-access', getExamAccessList);
router.post('/exam-access/enable', enableExamLinks);
router.post('/exam-access/grant-reattempt', grantReattempt);
router.post('/exam-access/revoke', revokeExamLink);

module.exports = router;
