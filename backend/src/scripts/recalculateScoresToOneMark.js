require('dotenv').config();
const { ensureDBConnected } = require('../config/db');
const Question = require('../models/Question');
const ExamAttempt = require('../models/ExamAttempt');

/**
 * One-time migration script to normalize all Question.marks to 1 and
 * recalculate existing ExamAttempt scores, percentages, and statuses
 * based on 1 mark per correct answer.
 *
 * Usage:
 *   node src/scripts/recalculateScoresToOneMark.js           (dry-run preview)
 *   node src/scripts/recalculateScoresToOneMark.js --apply   (apply changes to DB)
 */
async function run() {
  const apply = process.argv.includes('--apply');
  const passPercentage = Number(process.env.PASS_PERCENTAGE || 40);

  await ensureDBConnected({}, {}, () => {});

  console.log(`\n=== Recalculate Scores to 1 Mark/Question (${apply ? 'APPLY MODE' : 'DRY RUN'}) ===\n`);

  // 1. Questions with marks != 1
  const nonOneMarkQuestions = await Question.countDocuments({ marks: { $ne: 1 } });
  console.log(`Questions with marks != 1: ${nonOneMarkQuestions}`);
  if (apply && nonOneMarkQuestions > 0) {
    const qRes = await Question.updateMany({ marks: { $ne: 1 } }, { $set: { marks: 1 } });
    console.log(`Updated ${qRes.modifiedCount} Question(s) to marks: 1.`);
  }

  // 2. Recalculate ExamAttempts
  const attempts = await ExamAttempt.find({});
  let changedAttempts = 0;

  for (const attempt of attempts) {
    const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
    const totalQuestions = answers.length > 0 ? answers.length : (attempt.totalQuestions || 25);
    const newScore = answers.filter((a) => a.isCorrect).length;
    const newPercentage =
      totalQuestions > 0 ? Math.round(((newScore / totalQuestions) * 100) * 100) / 100 : 0;
    const newStatus = newPercentage >= passPercentage ? 'PASSED' : 'FAILED';

    const needsUpdate =
      attempt.score !== newScore ||
      attempt.totalQuestions !== totalQuestions ||
      attempt.percentage !== newPercentage ||
      attempt.status !== newStatus;

    if (needsUpdate) {
      changedAttempts++;
      console.log(
        `[${attempt.employeeId}] ${attempt.employeeName} | ` +
          `Score: ${attempt.score}/${attempt.totalQuestions} (${attempt.percentage}%, ${attempt.status}) -> ` +
          `${newScore}/${totalQuestions} (${newPercentage}%, ${newStatus})`
      );

      if (apply) {
        attempt.totalQuestions = totalQuestions;
        attempt.score = newScore;
        attempt.percentage = newPercentage;
        attempt.status = newStatus;
        await attempt.save();
      }
    }
  }

  console.log(`\nTotal ExamAttempts checked: ${attempts.length}, Changed: ${changedAttempts}`);
  if (!apply && (nonOneMarkQuestions > 0 || changedAttempts > 0)) {
    console.log('\nDry run complete. Re-run with --apply to save these changes to MongoDB.');
  } else if (apply) {
    console.log('\nAll changes applied successfully.');
  }

  process.exit(0);
}

run().catch((err) => {
  console.error('Recalculation failed:', err);
  process.exit(1);
});
