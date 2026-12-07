const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const ExamAttempt = require('../models/ExamAttempt');
const { sendNextPhaseDueEmail } = require('./mailer');

/**
 * Given an employee's latest PASSED ExamAttempt, checks if 3 months have elapsed
 * and returns next-phase eligibility metadata.
 */
function getNextPhaseEligibility(lastPassedAttempt) {
  if (!lastPassedAttempt) {
    return { dueForNextPhase: false, nextPhaseLabel: '', nextLevel: 'L1' };
  }
  const currentLevel = ['L1', 'L2', 'L3'].includes(lastPassedAttempt.level) ? lastPassedAttempt.level : 'L1';
  if (currentLevel === 'L3') {
    return { dueForNextPhase: false, nextPhaseLabel: '', nextLevel: 'L3' };
  }

  const threeMonthsLater = new Date(lastPassedAttempt.completedAt || lastPassedAttempt.createdAt || Date.now());
  threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);

  if (new Date() >= threeMonthsLater) {
    const nextLevel = currentLevel === 'L1' ? 'L2' : 'L3';
    const nextPhaseLabel = currentLevel === 'L1' ? 'Phase II' : 'Phase III';
    return { dueForNextPhase: true, nextPhaseLabel, nextLevel };
  }

  return { dueForNextPhase: false, nextPhaseLabel: '', nextLevel: currentLevel };
}

/**
 * Finds PASSED L1/L2 attempts that completed 3+ months ago and haven't been notified yet,
 * sends a one-time grouped email per Reporting Manager, and marks nextPhaseNotifiedAt.
 */
async function checkAndNotifyNextPhaseDue() {
  if (mongoose.connection.readyState !== 1) return;

  try {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const dueAttempts = await ExamAttempt.find({
      status: 'PASSED',
      level: { $in: ['L1', 'L2'] },
      nextPhaseNotifiedAt: null,
      completedAt: { $lte: threeMonthsAgo },
    }).sort({ completedAt: -1 });

    if (dueAttempts.length === 0) return;

    const managerBuckets = new Map();
    const attemptIdsToMark = [];

    for (const attempt of dueAttempts) {
      const nextLevel = attempt.level === 'L1' ? 'L2' : 'L3';
      const alreadyPassedNext = await ExamAttempt.exists({
        employee: attempt.employee,
        status: 'PASSED',
        level: nextLevel,
      });

      if (alreadyPassedNext) {
        attemptIdsToMark.push(attempt._id);
        continue;
      }

      const emp = await Employee.findById(attempt.employee).select(
        'employeeId name department reportingManager reportingManagerId'
      );
      if (!emp) {
        attemptIdsToMark.push(attempt._id);
        continue;
      }

      let manager = null;
      if (emp.reportingManagerId) {
        manager = await Employee.findOne({ employeeId: emp.reportingManagerId }).select('employeeId name email');
      }
      if (!manager && emp.reportingManager) {
        manager = await Employee.findOne({
          name: { $regex: new RegExp(`^${emp.reportingManager.trim()}$`, 'i') },
        }).select('employeeId name email');
      }

      if (!manager || !manager.email) continue;

      const mgrKey = manager.employeeId;
      if (!managerBuckets.has(mgrKey)) {
        managerBuckets.set(mgrKey, {
          managerEmail: manager.email,
          managerName: manager.name,
          employees: [],
        });
      }

      const bucket = managerBuckets.get(mgrKey);
      if (!bucket.employees.some((e) => e.employeeId === emp.employeeId)) {
        bucket.employees.push({
          employeeId: emp.employeeId,
          employeeName: emp.name,
          department: emp.department,
          nextPhaseLabel: attempt.level === 'L1' ? 'Phase II' : 'Phase III',
        });
      }
      attemptIdsToMark.push(attempt._id);
    }

    for (const bucket of managerBuckets.values()) {
      sendNextPhaseDueEmail({
        to: bucket.managerEmail,
        managerName: bucket.managerName,
        employees: bucket.employees,
      });
    }

    if (attemptIdsToMark.length > 0) {
      await ExamAttempt.updateMany(
        { _id: { $in: attemptIdsToMark } },
        { $set: { nextPhaseNotifiedAt: new Date() } }
      );
    }
  } catch (err) {
    console.error('[Phase Reminder Scheduler] Error checking 3-month eligibility:', err.message);
  }
}

let schedulerStarted = false;
function initPhaseReminderScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Initial check shortly after startup, then every 12 hours
  setTimeout(() => {
    checkAndNotifyNextPhaseDue().catch(() => {});
  }, 15000);

  setInterval(() => {
    checkAndNotifyNextPhaseDue().catch(() => {});
  }, 12 * 60 * 60 * 1000);
}

module.exports = {
  getNextPhaseEligibility,
  checkAndNotifyNextPhaseDue,
  initPhaseReminderScheduler,
};
