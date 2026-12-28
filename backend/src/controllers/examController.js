const Question = require('../models/Question');
const ExamAttempt = require('../models/ExamAttempt');
const Employee = require('../models/Employee');
const { saveImageToServer } = require('../utils/imageStorage');

// Helper function to shuffle an array (Fisher-Yates)
const shuffleArray = (array) => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// Determine exam level based on PASSED attempt history & 3-month progression:
// First time (or until passing L1): L1
// After 3 months from passing L1 -> L2; after 3 months from passing L2 -> L3
const resolveExamLevelForEmployee = async (employeeObjectId) => {
  const lastPassedAttempt = await ExamAttempt.findOne({ employee: employeeObjectId, status: 'PASSED' })
    .sort({ completedAt: -1 })
    .select('level completedAt createdAt');

  if (!lastPassedAttempt) {
    return 'L1';
  }

  const currentLevel = ['L1', 'L2', 'L3'].includes(lastPassedAttempt.level) ? lastPassedAttempt.level : 'L1';
  const threeMonthsLater = new Date(lastPassedAttempt.completedAt || lastPassedAttempt.createdAt || Date.now());
  threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);

  if (new Date() >= threeMonthsLater) {
    if (currentLevel === 'L1') return 'L2';
    if (currentLevel === 'L2') return 'L3';
    return 'L3';
  }

  return currentLevel;
};

// Generate 25 questions dynamically based on Department (equal difficulty distribution for all levels)
const startExam = async (req, res) => {
  try {
    const employeeId = req.user.id;
    const employee = await Employee.findById(employeeId);

    if (!employee) {
      return res.status(404).json({ message: 'Employee profile not found' });
    }

    const { department } = employee;
    const level = await resolveExamLevelForEmployee(employee._id);

    // Strict Admin Access Control & Single Attempt Policy for Employees
    if (employee.role !== 'ADMIN') {
      const examAccess = employee.examAccess || {
        isLinkActive: false,
        attemptsAllowed: 0,
        attemptsUsed: 0,
        status: 'NOT_ASSIGNED',
      };

      if (!examAccess.isLinkActive || (examAccess.attemptsUsed >= examAccess.attemptsAllowed)) {
        return res.status(403).json({
          message:
            'Exam access is locked or your exam link has not been activated by Admin. You are allowed 1 attempt per activation. If your exam was interrupted, failed to attempt, or faced any issue, please contact Admin to grant permission for another attempt.',
          locked: true,
          attemptsUsed: examAccess.attemptsUsed || 0,
          attemptsAllowed: examAccess.attemptsAllowed || 0,
          status: examAccess.status || 'LOCKED',
        });
      }

      if (!employee.profilePhotoUrl) {
        return res.status(403).json({
          message: 'Please upload your photo on your Dashboard before starting the exam.',
          photoRequired: true,
        });
      }
    }

    // Equal difficulty quota for all candidates: 10 Easy, 8 Moderate, 7 Tough
    const quota = { easy: 10, moderate: 8, tough: 7 };

    // Use MongoDB $sample aggregation for random question sampling
    const [easyQuestions, moderateQuestions, toughQuestions] = await Promise.all([
      Question.aggregate([
        { $match: { department, difficulty: 'EASY' } },
        { $sample: { size: quota.easy } },
      ]),
      Question.aggregate([
        { $match: { department, difficulty: 'MODERATE' } },
        { $sample: { size: quota.moderate } },
      ]),
      Question.aggregate([
        { $match: { department, difficulty: 'TOUGH' } },
        { $sample: { size: quota.tough } },
      ]),
    ]);

    // Combine all sampled questions
    let allQuestions = [...easyQuestions, ...moderateQuestions, ...toughQuestions];

    // Fallback: If department bank has fewer questions than quota, fill with any difficulty in the same department only
    if (allQuestions.length < 25) {
      const existingIds = allQuestions.map((q) => q._id);
      const remainingNeeded = 25 - allQuestions.length;
      const fallbackQuestions = await Question.aggregate([
        { $match: { department, _id: { $nin: existingIds } } },
        { $sample: { size: remainingNeeded } },
      ]);
      allQuestions = [...allQuestions, ...fallbackQuestions];
    }

    if (allQuestions.length === 0) {
      return res.status(404).json({
        message: `No questions found for your department (${department}). Please contact Admin to upload questions for this department.`,
      });
    }

    // Consume one attempt only after verifying questions exist for this department
    if (employee.role !== 'ADMIN') {
      employee.examAccess.attemptsUsed = (employee.examAccess.attemptsUsed || 0) + 1;
      employee.examAccess.status = 'IN_PROGRESS';
      employee.examAccess.lastAttemptAt = new Date();
      if (employee.examAccess.attemptsUsed >= employee.examAccess.attemptsAllowed) {
        employee.examAccess.isLinkActive = false;
      }
      await employee.save();
    }

    // Jumble/Shuffle all department questions
    const shuffledQuestions = shuffleArray(allQuestions);

    // Prepare questions for frontend: Shuffle options & record mapping, strip correct answers
    const clientQuestions = shuffledQuestions.map((q, index) => {
      const qType = q.questionType || 'MCQ';
      let shuffledOptions = [];
      let optionMapping = [];

      if (qType !== 'FILL_BLANK' && q.options && q.options.length > 0) {
        const optionsWithIndices = q.options.map((optText, origIdx) => ({
          text: optText,
          origIdx: origIdx,
        }));
        const shuffled = shuffleArray(optionsWithIndices);
        shuffledOptions = shuffled.map((o) => o.text);
        optionMapping = shuffled.map((o) => o.origIdx);
      }

      return {
        questionId: q._id,
        sequence: index + 1,
        questionType: qType,
        imageUrl: q.imageUrl || '',
        questionText: q.questionText,
        difficulty: q.difficulty,
        department: q.department,
        options: shuffledOptions,
        optionMapping: optionMapping,
      };
    });

    res.json({
      department,
      level,
      totalQuestions: clientQuestions.length,
      quota,
      questions: clientQuestions,
    });
  } catch (error) {
    console.error('Error starting exam:', error);
    res.status(500).json({ message: 'Error generating exam questions' });
  }
};

// Submit Exam and Calculate Result
const submitExam = async (req, res) => {
  try {
    const employeeId = req.user.id;
    const employee = await Employee.findById(employeeId);
    const { answers, proctoringSnapshots, cameraStatus } = req.body; // Array of { questionId, selectedOptionIndex, selectedOptionIndices, selectedTextAnswer, optionMapping }

    if (!answers || !Array.isArray(answers)) {
      return res.status(400).json({ message: 'Invalid submission data' });
    }

    const questionIds = answers.map((a) => a.questionId);
    const dbQuestions = await Question.find({ _id: { $in: questionIds } });
    const questionMap = new Map(dbQuestions.map((q) => [q._id.toString(), q]));

    let totalScore = 0;
    let easyTotal = 0, easyCorrect = 0;
    let moderateTotal = 0, moderateCorrect = 0;
    let toughTotal = 0, toughCorrect = 0;

    const detailedAnswers = answers.map((userAns) => {
      const dbQ = questionMap.get(userAns.questionId);
      if (!dbQ) return null;

      const qType = dbQ.questionType || 'MCQ';

      // Track difficulty counts
      if (dbQ.difficulty === 'EASY') easyTotal++;
      else if (dbQ.difficulty === 'MODERATE') moderateTotal++;
      else if (dbQ.difficulty === 'TOUGH') toughTotal++;

      let isCorrect = false;
      let originalSelectedIdx = null;
      let originalSelectedIndices = [];
      let userTextAns = '';

      if (qType === 'FILL_BLANK') {
        userTextAns = (userAns.selectedTextAnswer || '').trim();
        const targetText = (dbQ.correctTextAnswer || '').trim();
        if (userTextAns && targetText && userTextAns.toLowerCase() === targetText.toLowerCase()) {
          isCorrect = true;
        }
      } else if (qType === 'MULTIPLE') {
        if (Array.isArray(userAns.selectedOptionIndices) && userAns.optionMapping) {
          originalSelectedIndices = userAns.selectedOptionIndices
            .map((idx) => userAns.optionMapping[idx])
            .filter((val) => val !== undefined && val !== null)
            .sort((a, b) => a - b);
        } else if (userAns.selectedOptionIndex !== null && userAns.selectedOptionIndex !== undefined && userAns.optionMapping) {
          originalSelectedIndices = [userAns.optionMapping[userAns.selectedOptionIndex]];
        }

        const targetOptions = (dbQ.correctOptions && dbQ.correctOptions.length > 0)
          ? [...dbQ.correctOptions].sort((a, b) => a - b)
          : [dbQ.correctOptionIndex || 0];

        if (
          originalSelectedIndices.length === targetOptions.length &&
          originalSelectedIndices.every((val, i) => val === targetOptions[i])
        ) {
          isCorrect = true;
        }
      } else {
        // Standard MCQ
        if (
          userAns.selectedOptionIndex !== null &&
          userAns.selectedOptionIndex !== undefined &&
          userAns.optionMapping
        ) {
          originalSelectedIdx = userAns.optionMapping[userAns.selectedOptionIndex];
        }
        if (originalSelectedIdx === dbQ.correctOptionIndex) {
          isCorrect = true;
        }
      }

      if (isCorrect) {
        totalScore += 1;
        if (dbQ.difficulty === 'EASY') easyCorrect++;
        else if (dbQ.difficulty === 'MODERATE') moderateCorrect++;
        else if (dbQ.difficulty === 'TOUGH') toughCorrect++;
      }

      return {
        questionId: dbQ._id,
        questionType: qType,
        imageUrl: dbQ.imageUrl || '',
        questionText: dbQ.questionText,
        difficulty: dbQ.difficulty,
        options: dbQ.options,
        selectedOptionIndex: originalSelectedIdx,
        selectedOptionIndices: originalSelectedIndices,
        selectedTextAnswer: userTextAns,
        correctOptionIndex: dbQ.correctOptionIndex,
        correctOptions: dbQ.correctOptions || [dbQ.correctOptionIndex || 0],
        correctTextAnswer: dbQ.correctTextAnswer || '',
        explanation: dbQ.explanation || '',
        isCorrect,
      };
    }).filter(Boolean);

    const totalQuestions = detailedAnswers.length;
    const percentage = totalQuestions > 0 ? (totalScore / totalQuestions) * 100 : 0;
    const passPercentage = Number(process.env.PASS_PERCENTAGE || 40);
    const status = percentage >= passPercentage ? 'PASSED' : 'FAILED';
    const effectiveLevel = await resolveExamLevelForEmployee(employee._id);

    const examAttempt = new ExamAttempt({
      employee: employee._id,
      employeeId: employee.employeeId,
      employeeName: employee.name,
      department: employee.department,
      level: effectiveLevel,
      totalQuestions,
      score: totalScore,
      percentage: Math.round(percentage * 100) / 100,
      status,
      breakdown: {
        easyTotal,
        easyCorrect,
        moderateTotal,
        moderateCorrect,
        toughTotal,
        toughCorrect,
      },
      answers: detailedAnswers,
      certificatePhotoUrl: employee.profilePhotoUrl || '',
      cameraStatus: typeof cameraStatus === 'string' ? cameraStatus : 'NOT_CHECKED',
      proctoringSnapshots: Array.isArray(proctoringSnapshots)
        ? proctoringSnapshots.filter((u) => typeof u === 'string' && u.trim()).slice(0, 12)
        : [],
    });

    await examAttempt.save();

    // Mark employee exam status as COMPLETED and sync effective level
    if (employee && employee.examAccess) {
      employee.examAccess.status = 'COMPLETED';
      employee.level = effectiveLevel;
      await employee.save();
    }

    res.json({
      attemptId: examAttempt._id,
      score: totalScore,
      totalQuestions,
      percentage: examAttempt.percentage,
      status,
      breakdown: examAttempt.breakdown,
      completedAt: examAttempt.completedAt,
    });
  } catch (error) {
    console.error('Error submitting exam:', error);
    res.status(500).json({ message: 'Error submitting exam' });
  }
};

// Get Employee Exam History
const getMyAttempts = async (req, res) => {
  try {
    const attempts = await ExamAttempt.find({ employee: req.user.id })
      .select('-answers')
      .sort({ completedAt: -1 });
    res.json(attempts);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching attempts' });
  }
};

// Get Specific Attempt Details
const getAttemptDetails = async (req, res) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.id);
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    // Security check: must belong to employee or admin
    if (attempt.employee.toString() !== req.user.id && req.user.role !== 'ADMIN' && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'HOD') {
      return res.status(403).json({ message: 'Access denied' });
    }
    res.json(attempt);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching attempt details' });
  }
};

// Upload Employee Photo for Approved Certificate
const uploadCertificatePhoto = async (req, res) => {
  try {
    const attempt = await ExamAttempt.findById(req.params.id);
    if (!attempt) {
      return res.status(404).json({ message: 'Exam attempt not found.' });
    }
    if (attempt.employee.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You can only upload a photo for your own certificate.' });
    }
    if (attempt.status !== 'PASSED') {
      return res.status(403).json({ message: 'Certificates are only available for PASSED attempts.' });
    }
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Please select an image file (.jpg, .png, .webp).' });
    }

    const mime = (req.file.mimetype || '').toLowerCase();
    if (!mime.startsWith('image/')) {
      return res.status(400).json({ message: 'Only image files (JPG, PNG, WEBP) are allowed.' });
    }

    const photoUrl = saveImageToServer(req.file.buffer, mime);
    attempt.certificatePhotoUrl = photoUrl;
    await attempt.save();

    await Employee.findByIdAndUpdate(req.user.id, { profilePhotoUrl: photoUrl });
    await ExamAttempt.updateMany({ employee: req.user.id }, { $set: { certificatePhotoUrl: photoUrl } });

    res.json({
      message: 'Photo uploaded and saved to your profile!',
      certificatePhotoUrl: photoUrl,
      attempt,
    });
  } catch (error) {
    console.error('Error uploading certificate photo:', error);
    res.status(500).json({ message: 'Failed to upload certificate photo', error: error.message });
  }
};

// Save Optional Webcam Proctoring Snapshot During Exam
const uploadProctoringSnapshot = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'No snapshot image provided.' });
    }
    const mime = (req.file.mimetype || 'image/jpeg').toLowerCase();
    if (!mime.startsWith('image/')) {
      return res.status(400).json({ message: 'Only image snapshots are allowed.' });
    }
    const imageUrl = saveImageToServer(req.file.buffer, mime);
    res.json({ imageUrl });
  } catch (error) {
    console.error('Error saving proctoring snapshot:', error);
    res.status(500).json({ message: 'Failed to save snapshot' });
  }
};

module.exports = { startExam, submitExam, getMyAttempts, getAttemptDetails, uploadCertificatePhoto, uploadProctoringSnapshot };
