const express = require('express');
const router = express.Router();
const multer = require('multer');
const {
  startExam,
  submitExam,
  getMyAttempts,
  getAttemptDetails,
  uploadCertificatePhoto,
  uploadProctoringSnapshot,
} = require('../controllers/examController');
const { verifyToken } = require('../middleware/auth');

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(verifyToken);

router.get('/start', startExam);
router.post('/submit', submitExam);
router.get('/my-attempts', getMyAttempts);
router.get('/attempts/:id', getAttemptDetails);
router.post('/attempts/:id/certificate-photo', photoUpload.single('photo'), uploadCertificatePhoto);
router.post('/proctoring-snapshot', photoUpload.single('snapshot'), uploadProctoringSnapshot);

module.exports = router;
