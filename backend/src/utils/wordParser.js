const mammoth = require('mammoth');
const { saveImageToServer } = require('./imageStorage');

/**
 * Parses a Word (.docx) file buffer into an array of Question objects.
 * Automatically extracts pasted images and saves them to the server's uploads/images directory.
 */
const parseWordDocument = async (fileBuffer, defaultDepartment = 'I&C') => {
  // Convert docx to HTML and save embedded images directly to the server
  const htmlResult = await mammoth.convertToHtml(
    { buffer: fileBuffer },
    {
      convertImage: mammoth.images.imgElement((image) => {
        return image.read().then((imageBuffer) => {
          const savedUrl = saveImageToServer(Buffer.from(imageBuffer), image.contentType || 'image/png');
          return {
            src: savedUrl,
          };
        });
      }),
    }
  );

  const html = htmlResult.value;

  let formattedText = html
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/(?:ul|ol)>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

  const lines = formattedText.split('\n').map((line) => line.trim()).filter(Boolean);

  const questions = [];
  let currentDept = defaultDepartment;
  let currentDifficulty = 'EASY';
  let currentType = 'MCQ';
  let currentMarks = 1;

  let currentQ = null;
  let inTemplateHeaderSample = false;

  const saveCurrentQuestion = () => {
    if (currentQ && currentQ.questionText) {
      const qIndex = questions.length + 1;
      const qPreview = currentQ.questionText.replace(/<[^>]*>/g, '').trim().slice(0, 50);
      const qType = currentQ.questionType || 'MCQ';
      let options = [];
      let correctOptionIndex = 0;
      let correctOptions = [];
      let correctTextAnswer = currentQ.correctTextAnswer || '';

      if (qType === 'FILL_BLANK') {
        options = [];
        if (!correctTextAnswer) {
          throw new Error(
            `Invalid Word format at Question ${qIndex} ("${qPreview}..."): Missing "Answer: <text>" for FILL_BLANK question.`
          );
        }
      } else {
        options = [...currentQ.options];
        if (options.length < 4) {
          throw new Error(
            `Invalid Word format at Question ${qIndex} ("${qPreview}..."): Found ${options.length} option(s). All 4 options (A, B, C, D) are required.`
          );
        }
        options = options.slice(0, 4);

        if (qType === 'MULTIPLE') {
          if (!currentQ.correctOptions || currentQ.correctOptions.length === 0) {
            throw new Error(
              `Invalid Word format at Question ${qIndex} ("${qPreview}..."): Missing "Answer: A, C" line for MULTIPLE choice question.`
            );
          }
          correctOptions = currentQ.correctOptions;
          correctOptionIndex = correctOptions[0];
        } else {
          if (currentQ.correctOptionIndex < 0 || currentQ.correctOptionIndex > 3) {
            throw new Error(
              `Invalid Word format at Question ${qIndex} ("${qPreview}..."): Missing valid "Answer: A/B/C/D" line.`
            );
          }
          correctOptionIndex = currentQ.correctOptionIndex;
          correctOptions = [correctOptionIndex];
        }
      }

      const matchedDept = (currentQ.department || currentDept || defaultDepartment).trim();

      questions.push({
        department: matchedDept,
        difficulty: currentQ.difficulty || currentDifficulty,
        questionType: qType,
        imageUrl: currentQ.imageUrl || '',
        questionText: currentQ.questionText.replace(/<[^>]*>/g, '').trim(),
        options,
        correctOptionIndex,
        correctOptions,
        correctTextAnswer,
        marks: currentQ.marks || currentMarks || 1,
        explanation: (currentQ.explanation || '').replace(/<[^>]*>/g, '').trim(),
      });
    }
    currentQ = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const cleanLine = rawLine.replace(/<[^>]*>/g, '').trim();

    // Extract embedded image tag if present
    const imgMatch = rawLine.match(/<img[^>]+src=["']([^"']+)["']/i);
    const lineImageUrl = imgMatch ? imgMatch[1] : '';

    // Skip template instruction & header sample block at top of document
    if (/^Sample Question Format/i.test(cleanLine)) {
      inTemplateHeaderSample = true;
      continue;
    }
    if (/^-{5,}/.test(cleanLine)) {
      inTemplateHeaderSample = false;
      continue;
    }
    if (inTemplateHeaderSample && /^Explanation:\s*Optional explanation here\.?$/i.test(cleanLine)) {
      inTemplateHeaderSample = false;
      continue;
    }
    if (
      inTemplateHeaderSample ||
      /^Instructions for/i.test(cleanLine) ||
      /DEPARTMENT QUESTION BANK TEMPLATE/i.test(cleanLine) ||
      /^[1-4]\.\s*(Department:|For MCQs|For Fill-in-the-Blanks|Pictures\/Diagrams)/i.test(cleanLine)
    ) {
      continue;
    }

    // 1-4. Detect Metadata tags ([Department: ...], [Type: ...], [Difficulty: ...], [Marks: ...])
    const deptMatch = cleanLine.match(/\[(?:Department|Dept)\s*:\s*([^\]\n]+)\]/i);
    const typeMatch = cleanLine.match(/\[(?:Question\s*Type|Type)\s*:\s*(MCQ|MULTIPLE|FILL_BLANK|FILL\s*IN\s*THE\s*BLANK|CHECKBOX)\]/i);
    const diffMatch = cleanLine.match(/\[Difficulty\s*:\s*(EASY|MEDIUM|MODERATE|HARD|TOUGH|COMPLEX)\]/i);
    const marksMatch = cleanLine.match(/\[Marks?\s*:\s*(\d+)\]/i);
    const cleanQuestionLine = cleanLine.replace(/\[(?:Department|Dept|Question\s*Type|Type|Difficulty|Marks?)\s*:[^\]]+\]/gi, '').trim();
    const isQuestionLine = /^(?:Q(?:uestion)?\s*\d*[\.\:]|\d+[\.\)])\s*(.+)/i.test(cleanQuestionLine);

    if (deptMatch || typeMatch || diffMatch || marksMatch) {
      if (deptMatch) {
        saveCurrentQuestion();
        currentDept = deptMatch[1].trim();
      }
      if (typeMatch) {
        let tStr = typeMatch[1].toUpperCase();
        if (tStr.includes('FILL')) tStr = 'FILL_BLANK';
        else if (tStr.includes('MULTI') || tStr.includes('CHECK')) tStr = 'MULTIPLE';
        else tStr = 'MCQ';
        if (currentQ && !isQuestionLine) currentQ.questionType = tStr;
        else currentType = tStr;
      }
      if (diffMatch) {
        let diffStr = diffMatch[1].toUpperCase();
        if (diffStr === 'MEDIUM') diffStr = 'MODERATE';
        else if (diffStr === 'COMPLEX' || diffStr === 'HARD') diffStr = 'TOUGH';
        if (currentQ && !isQuestionLine) currentQ.difficulty = diffStr;
        else currentDifficulty = diffStr;
      }
      if (marksMatch) {
        const parsedM = parseInt(marksMatch[1], 10);
        if (!isNaN(parsedM)) {
          if (currentQ && !isQuestionLine) currentQ.marks = parsedM;
          else currentMarks = parsedM;
        }
      }
      if (!isQuestionLine) {
        continue;
      }
    }

    // 5. Detect Question Start
    const qMatch = cleanQuestionLine.match(/^(?:Q(?:uestion)?\s*\d*[\.\:]?|\d+[\.\)])\s*(.+)/i);
    if (qMatch) {
      saveCurrentQuestion();
      currentQ = {
        department: currentDept,
        difficulty: currentDifficulty,
        questionType: currentType,
        imageUrl: lineImageUrl,
        questionText: qMatch[1].trim(),
        options: [],
        correctOptionIndex: -1,
        correctOptions: [],
        correctTextAnswer: '',
        marks: currentMarks,
        explanation: '',
      };
      continue;
    }

    // Attach image to current question if found in subsequent paragraph
    if (lineImageUrl && currentQ) {
      currentQ.imageUrl = lineImageUrl;
      if (!cleanLine) continue;
    }

    // 6. Detect Explicit Answer line (checked BEFORE options so "Answer: D" never matches "A...")
    const ansMatch = cleanLine.match(/^(?:Answer|Correct\s*Option|Ans)\s*:\s*(.+)/i);
    if (ansMatch && currentQ) {
      const ansVal = ansMatch[1].trim();
      if (currentQ.questionType === 'FILL_BLANK') {
        currentQ.correctTextAnswer = ansVal;
      } else {
        const chars = ansVal.toUpperCase().split(/[\s,]+/);
        const map = { 'A': 0, 'B': 1, 'C': 2, 'D': 3, '1': 0, '2': 1, '3': 2, '4': 3 };
        const found = [];
        chars.forEach((c) => {
          if (map[c] !== undefined) found.push(map[c]);
        });
        if (found.length > 0) {
          currentQ.correctOptions = found;
          currentQ.correctOptionIndex = found[0];
          if (found.length > 1) {
            currentQ.questionType = 'MULTIPLE';
          }
        }
      }
      continue;
    }

    // 7. Detect Option (supports typed A-D / 1-4 with delimiter or MS Word list items when < 4 options)
    const optMatch = cleanLine.match(/^(?:[\(\[]([A-D1-4])[\)\.]?|([A-D1-4])[\)\.\:\-]|Option\s+([A-D]))\s*(.+)/i);
    const bulletOptMatch =
      !optMatch && currentQ && currentQ.questionType !== 'FILL_BLANK' && currentQ.options.length < 4
        ? cleanLine.match(/^•\s*(.+)/)
        : null;
    if ((optMatch || bulletOptMatch) && currentQ) {
      const optText = (optMatch ? optMatch[4] : bulletOptMatch[1]).trim();
      const optionIndex = currentQ.options.length;
      currentQ.options.push(optText);

      if (/<(?:strong|b)>/i.test(rawLine) || /\(Correct\)/i.test(cleanLine) || /\[Correct\]/i.test(cleanLine)) {
        currentQ.correctOptionIndex = optionIndex;
        if (!currentQ.correctOptions.includes(optionIndex)) {
          currentQ.correctOptions.push(optionIndex);
        }
      }
      continue;
    }

    // 8. Detect Explanation
    const expMatch = cleanLine.match(/^Explanation\s*:\s*(.+)/i);
    if (expMatch && currentQ) {
      currentQ.explanation = expMatch[1].trim();
      continue;
    }

    if (currentQ) {
      if (currentQ.options.length === 0) {
        currentQ.questionText += ' ' + cleanLine;
      } else if (currentQ.explanation) {
        currentQ.explanation += ' ' + cleanLine;
      }
    }
  }

  saveCurrentQuestion();

  if (questions.length === 0) {
    throw new Error(
      'Invalid Word format: No valid questions found. Please follow the template format ([Difficulty: EASY] [Type: MCQ] [Marks: 1], Q1. Question, A-D options, Answer: A/B/C/D) below the dashed line.'
    );
  }

  return questions;
};

module.exports = { parseWordDocument };
