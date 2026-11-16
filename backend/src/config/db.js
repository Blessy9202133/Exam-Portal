const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const seedAdminUser = async () => {
  try {
    const Employee = require('../models/Employee');
    const adminId = (process.env.ADMIN_EMPLOYEE_ID || '123456').trim().toUpperCase();
    const adminEmail = (process.env.ADMIN_EMAIL || 'sushma.onapakala@hbl.in').trim().toLowerCase();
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

    // Seed sample Department HOD (SUPER_ADMIN) for I&C department if not exists
    const hod = await Employee.findOne({ employeeId: 'HOD101' });
    if (!hod) {
      const hashedPassword = await bcrypt.hash('HOD101', 10);
      await Employee.create({
        employeeId: 'HOD101',
        name: 'I&C Department HOD',
        email: 'hod.ic@examportal.com',
        password: hashedPassword,
        department: 'I&C',
        level: 'L3',
        role: 'SUPER_ADMIN',
        designation: 'Head of Department (I&C)',
        mobilePhone: '',
      });
      console.log('✅ Default Department HOD (HOD101 / HOD101) initialized in database.');
    }
  } catch (err) {
    console.error('Error auto-seeding admin user:', err.message);
  }
};

const connectDB = async () => {
  try {
    const connStr = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/exam_portal';
    const conn = await mongoose.connect(connStr);
    console.log(`MongoDB Connected: ${conn.connection.host}`);
    await seedAdminUser();
  } catch (error) {
    console.error(`Error connecting to MongoDB: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
