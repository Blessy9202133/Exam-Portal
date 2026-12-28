const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    managedDepartments: [
      {
        type: String,
        trim: true,
        uppercase: true,
      },
    ],
    level: {
      type: String,
      required: true,
      enum: ['L1', 'L2', 'L3'],
    },
    rawLevel: {
      type: String,
      trim: true,
      default: '',
    },
    reportingManager: {
      type: String,
      trim: true,
      default: '',
    },
    reportingManagerId: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    role: {
      type: String,
      enum: ['EMPLOYEE', 'ADMIN', 'SUPER_ADMIN', 'HOD'],
      default: 'EMPLOYEE',
    },
    designation: {
      type: String,
      trim: true,
    },
    mobilePhone: {
      type: String,
      trim: true,
    },
    profilePhotoUrl: {
      type: String,
      default: '',
    },
    resetPasswordToken: {
      type: String,
      default: null,
    },
    resetPasswordExpires: {
      type: Date,
      default: null,
    },
    examAccess: {
      isLinkActive: {
        type: Boolean,
        default: false,
      },
      accessCode: {
        type: String,
        default: null,
      },
      attemptsAllowed: {
        type: Number,
        default: 0,
      },
      attemptsUsed: {
        type: Number,
        default: 0,
      },
      superAdminReattemptCount: {
        type: Number,
        default: 0,
      },
      status: {
        type: String,
        enum: ['NOT_ASSIGNED', 'LINK_ACTIVE', 'IN_PROGRESS', 'COMPLETED', 'LOCKED'],
        default: 'NOT_ASSIGNED',
      },
      linkGeneratedAt: {
        type: Date,
        default: null,
      },
      lastAttemptAt: {
        type: Date,
        default: null,
      },
      adminRemark: {
        type: String,
        default: '',
      },
      reattemptReason: {
        type: String,
        default: '',
      },
      lastReattemptGrantedAt: {
        type: Date,
        default: null,
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Employee', employeeSchema);
