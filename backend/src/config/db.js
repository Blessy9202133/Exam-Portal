const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const MONGOOSE_OPTIONS = {
  maxPoolSize: 20,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
};

let adminSeeded = false;
let connectPromise = null;
let reconnectTimer = null;

const seedAdminUser = async () => {
  if (adminSeeded) return;
  try {
    const Employee = require('../models/Employee');
    const adminId = (process.env.ADMIN_EMPLOYEE_ID || '123456').trim().toUpperCase();
    const adminEmail = (process.env.ADMIN_EMAIL || process.env.EMAIL_USERNAME || 'admin@hbl.in').trim().toLowerCase();
    const adminPass = process.env.ADMIN_PASSWORD || 'admin';

    let admin = await Employee.findOne({ employeeId: adminId });
    if (!admin) {
      const hashedPassword = await bcrypt.hash(adminPass, 10);
      await Employee.create({
        employeeId: adminId,
        name: 'System Administrator',
        email: adminEmail,
        password: hashedPassword,
        department: 'I&C',
        level: 'L3',
        role: 'ADMIN',
        designation: 'System Administrator',
        mobilePhone: '',
      });
      console.log(`✅ Default System Admin (${adminId}) automatically initialized with password: ${adminPass}`);
    } else {
      let updated = false;
      if (admin.role !== 'ADMIN') {
        admin.role = 'ADMIN';
        updated = true;
      }
      if (!admin.email || admin.email === 'admin@examportal.com') {
        admin.email = adminEmail;
        updated = true;
      }
      if (updated) {
        await admin.save();
        console.log(`✅ Account ${adminId} verified and updated as System Admin.`);
      }
    }
    adminSeeded = true;
  } catch (err) {
    console.error('Error auto-seeding admin user:', err.message);
  }
};

const scheduleReconnect = () => {
  if (reconnectTimer || mongoose.connection.readyState === 1) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectDB().catch(() => {});
  }, 5000);
};

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectPromise) return connectPromise;

  const connStr = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/exam_portal';

  connectPromise = mongoose
    .connect(connStr, MONGOOSE_OPTIONS)
    .then(async (conn) => {
      console.log(`MongoDB Connected: ${conn.connection.host}`);
      await seedAdminUser();
      return conn;
    })
    .catch((error) => {
      console.error(`Error connecting to MongoDB: ${error.message}`);
      scheduleReconnect();
      return null;
    })
    .finally(() => {
      connectPromise = null;
    });

  return connectPromise;
};

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected. Scheduling reconnect...');
  scheduleReconnect();
});

mongoose.connection.on('error', (err) => {
  console.warn(`MongoDB connection error: ${err.message}`);
  scheduleReconnect();
});

// Middleware to reconnect on incoming API requests (e.g., page refresh) if DB connection dropped
const ensureDBConnected = async (req, res, next) => {
  if (mongoose.connection.readyState === 1) {
    return next();
  }
  await connectDB();
  if (mongoose.connection.readyState === 1) {
    return next();
  }
  return res.status(503).json({
    message: 'Database connection is temporarily unavailable. Please refresh in a moment.',
  });
};

module.exports = connectDB;
module.exports.ensureDBConnected = ensureDBConnected;
