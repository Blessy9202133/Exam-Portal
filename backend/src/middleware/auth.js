const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'exam_portal_secret_key_2026';

const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
};

const requireRole = (role) => {
  return (req, res, next) => {
    if (req.user?.role !== role) {
      return res.status(403).json({ message: 'Forbidden. Insufficient permissions.' });
    }
    next();
  };
};

const requireAnyRole = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res.status(403).json({ message: 'Forbidden. Insufficient permissions.' });
    }
    next();
  };
};

const verifyQuestionBankPassword = (req, res, next) => {
  const provided = String(
    req.headers['x-question-bank-password'] || req.query.questionBankPassword || ''
  ).trim();
  const expected = (process.env.QUESTION_BANK_PASSWORD || process.env.ADMIN_PASSWORD || 'admin').trim();

  if (!provided || provided !== expected) {
    return res.status(403).json({ message: 'Invalid Question Bank password. Access denied.' });
  }
  next();
};

module.exports = { verifyToken, requireRole, requireAnyRole, verifyQuestionBankPassword, JWT_SECRET };
