const Employee = require('../models/Employee');
const ExamAttempt = require('../models/ExamAttempt');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');
const { saveImageToServer } = require('../utils/imageStorage');

const login = async (req, res) => {
  try {
    const { employeeId, password } = req.body;

    if (!employeeId || !password) {
      return res.status(400).json({ message: 'Employee ID and password are required' });
    }

    const employee = await Employee.findOne({ employeeId: employeeId.toUpperCase() });
    if (!employee) {
      return res.status(401).json({ message: 'Invalid Employee ID or password' });
    }

    const isMatch = await bcrypt.compare(password, employee.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid Employee ID or password' });
    }

    const token = jwt.sign(
      {
        id: employee._id,
        employeeId: employee.employeeId,
        name: employee.name,
        department: employee.department,
        level: employee.level,
        role: employee.role,
      },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      employee: {
        id: employee._id,
        employeeId: employee.employeeId,
        name: employee.name,
        email: employee.email,
        department: employee.department,
        level: employee.level,
        role: employee.role,
        profilePhotoUrl: employee.profilePhotoUrl || '',
        examAccess: employee.examAccess || {
          isLinkActive: false,
          attemptsAllowed: 0,
          attemptsUsed: 0,
          status: 'NOT_ASSIGNED',
        },
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
};

const crypto = require('crypto');
const { sendPasswordResetEmail, getMailConfig } = require('../utils/mailer');

const getProfile = async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id).select('-password');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    res.json(employee);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

// Forgot Password - Send reset link to employee email
const forgotPassword = async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier || !identifier.trim()) {
      return res.status(400).json({ message: 'Please enter your Employee ID or Email address.' });
    }

    const cleanInput = identifier.trim();
    // Match either employeeId (uppercase) or email (lowercase)
    const employee = await Employee.findOne({
      $or: [
        { employeeId: cleanInput.toUpperCase() },
        { email: cleanInput.toLowerCase() }
      ]
    });

    if (!employee) {
      // Don't leak user existence for unknown accounts
      return res.json({
        message: 'If an account is associated with this ID or Email, password reset instructions have been sent to the registered email address.'
      });
    }

    if (!employee.email) {
      return res.status(400).json({
        message: 'No email address registered for this employee profile. Please contact the administrator.'
      });
    }

    // Generate secure token (valid for 1 hour)
    const resetToken = crypto.randomBytes(24).toString('hex');
    employee.resetPasswordToken = resetToken;
    employee.resetPasswordExpires = Date.now() + 3600000; // 1 hour
    await employee.save();

    const origin = req.headers.origin || req.headers.referer?.replace(/\/$/, '') || null;
    try {
      await sendPasswordResetEmail({
        to: employee.email,
        employeeName: employee.name,
        resetToken,
        origin
      });
    } catch (mailError) {
      employee.resetPasswordToken = null;
      employee.resetPasswordExpires = null;
      await employee.save();

      const cfg = getMailConfig();
      const isAuthFailure = mailError?.code === 'EAUTH' || mailError?.responseCode === 535;
      const errorMessage = isAuthFailure
        ? `Unable to send reset email: Mail server ${cfg.smtpHost}:${cfg.smtpPort} rejected SMTP authentication (535) for ${cfg.emailUser}. Please ask IT/Admin to verify the mailbox password or SMTP relay permissions.`
        : `Unable to send reset email via mail server ${cfg.smtpHost}:${cfg.smtpPort} (${mailError.message}). Please try again later or contact IT/Admin.`;

      console.error('Forgot password email delivery failed:', mailError);
      return res.status(502).json({
        message: errorMessage,
      });
    }

    const masked = employee.email.replace(/(.{2})(.*)(?=@)/, '$1***');
    res.json({
      message: `Password reset instructions have been sent to your registered email (${masked}).`,
      emailMasked: masked,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ message: 'Failed to process password reset request', error: error.message });
  }
};

// Reset Password - Verify token and set new password
const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword || !newPassword.trim()) {
      return res.status(400).json({ message: 'Reset token and new password are required.' });
    }

    if (newPassword.trim().length < 4) {
      return res.status(400).json({ message: 'Password must be at least 4 characters long.' });
    }

    const employee = await Employee.findOne({
      resetPasswordToken: token.trim(),
      resetPasswordExpires: { $gt: Date.now() }
    });

    if (!employee) {
      return res.status(400).json({ message: 'Password reset link is invalid or has expired. Please request a new one.' });
    }

    // Hash and update password
    const hashedPassword = await bcrypt.hash(newPassword.trim(), 10);
    employee.password = hashedPassword;
    employee.resetPasswordToken = null;
    employee.resetPasswordExpires = null;
    await employee.save();

    res.json({ message: 'Password has been successfully updated! You can now log in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ message: 'Failed to reset password', error: error.message });
  }
};

// Upload & Persist Employee Profile/Certificate Photo (one-time upload stored on Employee + synced to attempts)
const uploadProfilePhoto = async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found.' });
    }
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Please select an image file (.jpg, .png, .webp).' });
    }
    const mime = (req.file.mimetype || '').toLowerCase();
    if (!mime.startsWith('image/')) {
      return res.status(400).json({ message: 'Only image files (JPG, PNG, WEBP) are allowed.' });
    }

    const photoUrl = saveImageToServer(req.file.buffer, mime);
    employee.profilePhotoUrl = photoUrl;
    await employee.save();

    await ExamAttempt.updateMany(
      { employee: employee._id },
      { $set: { certificatePhotoUrl: photoUrl } }
    );

    res.json({
      message: 'Photo uploaded and saved to your profile.',
      profilePhotoUrl: photoUrl,
    });
  } catch (error) {
    console.error('Error uploading profile photo:', error);
    res.status(500).json({ message: 'Failed to upload photo', error: error.message });
  }
};

module.exports = { login, getProfile, forgotPassword, resetPassword, uploadProfilePhoto };
