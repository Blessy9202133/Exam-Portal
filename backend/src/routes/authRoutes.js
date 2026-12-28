const express = require('express');
const router = express.Router();
const multer = require('multer');
const { login, getProfile, forgotPassword, resetPassword, uploadProfilePhoto } = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.post('/login', login);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.get('/profile', verifyToken, getProfile);
router.post('/profile-photo', verifyToken, photoUpload.single('photo'), uploadProfilePhoto);

module.exports = router;
