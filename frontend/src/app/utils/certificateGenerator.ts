import JSZip from 'jszip';

export function resolveMediaUrl(url?: string): string {
  if (!url) return '';
  const apiBase = ((window as any).runtimeConfig?.apiUrl || '/api').replace(/\/api\/?$/, '');
  const relativeMatch = url.match(/\/uploads\/images\/[^/?#]+/i);
  if (relativeMatch) {
    return `${apiBase}${relativeMatch[0]}`;
  }
  return url;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderCertificateCanvas(attempt: any): Promise<HTMLCanvasElement | null> {
  const width = 1400;
  const height = 990;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Clean off-white certificate background
  ctx.fillStyle = '#fcfcf8';
  ctx.fillRect(0, 0, width, height);

  // Outer Navy Border
  ctx.strokeStyle = '#0d2b52';
  ctx.lineWidth = 14;
  ctx.strokeRect(28, 28, width - 56, height - 56);

  // Inner Gold Accent Border
  ctx.strokeStyle = '#c99b3b';
  ctx.lineWidth = 3;
  ctx.strokeRect(46, 46, width - 92, height - 92);

  // Load HBL Logo & Employee Photo
  const [logoImg, photoImg] = await Promise.all([
    loadImage('hbl_logo.jpg'),
    loadImage(resolveMediaUrl(attempt?.certificatePhotoUrl)),
  ]);

  if (logoImg) {
    // Draw logo cleanly on matching light background (no white box)
    const maxLogoH = 74;
    const ratio = logoImg.width / (logoImg.height || 1);
    const drawW = maxLogoH * ratio;
    ctx.drawImage(logoImg, 84, 72, drawW, maxLogoH);
  }

  // Header Title
  ctx.fillStyle = '#0d2b52';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('CERTIFICATE OF TECHNICAL COMPETENCY', width / 2 + 65, 122);

  // Header bottom accent bar
  ctx.fillStyle = '#0d2b52';
  ctx.fillRect(68, 172, width - 136, 4);

  // Employee Photo Frame on Right Side
  const photoX = 1070;
  const photoY = 250;
  const photoW = 210;
  const photoH = 250;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(photoX - 8, photoY - 8, photoW + 16, photoH + 16);
  ctx.strokeStyle = '#0d2b52';
  ctx.lineWidth = 3;
  ctx.strokeRect(photoX - 8, photoY - 8, photoW + 16, photoH + 16);

  if (photoImg) {
    // Aspect-fit / cover inside frame
    const scale = Math.max(photoW / photoImg.width, photoH / photoImg.height);
    const drawW = photoImg.width * scale;
    const drawH = photoImg.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(photoX, photoY, photoW, photoH);
    ctx.clip();
    ctx.drawImage(photoImg, photoX + (photoW - drawW) / 2, photoY + (photoH - drawH) / 2, drawW, drawH);
    ctx.restore();
  } else {
    ctx.fillStyle = '#e9ecef';
    ctx.fillRect(photoX, photoY, photoW, photoH);
    ctx.fillStyle = '#6c757d';
    ctx.font = 'bold 16px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CANDIDATE PHOTO', photoX + photoW / 2, photoY + photoH / 2);
  }

  // Main Body Text (centered in left/main content area)
  const textCenterX = 560;
  ctx.textAlign = 'center';

  ctx.fillStyle = '#555555';
  ctx.font = 'italic 25px Georgia, serif';
  ctx.fillText('This is to certify', textCenterX, 280);

  ctx.fillStyle = '#0d2b52';
  ctx.font = 'bold 44px Inter, Arial, sans-serif';
  ctx.fillText(String(attempt?.employeeName || 'Candidate').toUpperCase(), textCenterX, 350);

  ctx.fillStyle = '#495057';
  ctx.font = 'bold 22px Inter, Arial, sans-serif';
  ctx.fillText(`Employee ID: ${attempt?.employeeId || '-'}`, textCenterX, 396);

  const levelLabelMap: Record<string, string> = { L1: 'Phase I', L2: 'Phase II', L3: 'Phase III' };
  const certLevel = levelLabelMap[attempt?.level] || attempt?.level || 'Phase I';

  ctx.fillStyle = '#333333';
  ctx.font = '24px Inter, Arial, sans-serif';
  ctx.fillText(
    `for successfully completing ${certLevel} of the Online Competency Assessment`,
    textCenterX,
    475
  );

  // Left Box: Department
  const boxY = 545;
  const boxH = 96;
  const deptBoxX = 130;
  const deptBoxW = 440;
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.fillRect(deptBoxX, boxY, deptBoxW, boxH);
  ctx.strokeRect(deptBoxX, boxY, deptBoxW, boxH);

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px Inter, Arial, sans-serif';
  ctx.fillText('DEPARTMENT', deptBoxX + deptBoxW / 2, boxY + 34);

  ctx.fillStyle = '#0d2b52';
  ctx.font = 'bold 26px Inter, Arial, sans-serif';
  ctx.fillText(`${attempt?.department || '-'}`, deptBoxX + deptBoxW / 2, boxY + 70);

  // Right Box: Marks
  const marksBoxX = 610;
  const marksBoxW = 500;
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.fillRect(marksBoxX, boxY, marksBoxW, boxH);
  ctx.strokeRect(marksBoxX, boxY, marksBoxW, boxH);

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px Inter, Arial, sans-serif';
  ctx.fillText('MARKS', marksBoxX + marksBoxW / 2, boxY + 34);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px Inter, Arial, sans-serif';
  ctx.fillText(
    `${attempt?.score ?? 0} / ${attempt?.totalQuestions ?? 25}  (${attempt?.percentage ?? 0}%)  •  ${attempt?.status || 'PASSED'}`,
    marksBoxX + marksBoxW / 2,
    boxY + 70
  );

  // Footer Signatures & Metadata
  const completedDate = attempt?.completedAt
    ? new Date(attempt.completedAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN');

  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;

  // Left: Date of Completion
  ctx.beginPath();
  ctx.moveTo(120, 840);
  ctx.lineTo(390, 840);
  ctx.stroke();
  ctx.fillStyle = '#0d2b52';
  ctx.font = 'bold 20px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(completedDate, 255, 825);
  ctx.fillStyle = '#64748b';
  ctx.font = '16px Inter, Arial, sans-serif';
  ctx.fillText('Date of Assessment', 255, 868);

  // Center: Certificate ID
  ctx.fillStyle = '#64748b';
  ctx.font = '15px monospace';
  ctx.fillText(`Certificate ID: ${String(attempt?._id || '').slice(-10).toUpperCase()}`, width / 2, 868);

  // Right: Approved By
  ctx.beginPath();
  ctx.moveTo(980, 840);
  ctx.lineTo(1280, 840);
  ctx.stroke();
  ctx.fillStyle = '#0d2b52';
  ctx.font = 'bold 20px Inter, Arial, sans-serif';
  ctx.fillText(attempt?.certificateApprovedBy || 'Reporting Manager / Admin', 1130, 825);
  ctx.fillStyle = '#64748b';
  ctx.font = '16px Inter, Arial, sans-serif';
  ctx.fillText('Authorized By', 1130, 868);

  return canvas;
}

function buildCertificateFilename(attempt: any): string {
  const safeEmp = String(attempt?.employeeId || 'Employee').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeName = String(attempt?.employeeName || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeLevel = String(attempt?.level || 'L1').replace(/[^a-zA-Z0-9_-]/g, '_');
  return safeName
    ? `HBL_Certificate_${safeEmp}_${safeName}_${safeLevel}.png`
    : `HBL_Certificate_${safeEmp}_${safeLevel}.png`;
}

export async function createCertificateDataUrl(attempt: any): Promise<string> {
  const canvas = await renderCertificateCanvas(attempt);
  return canvas ? canvas.toDataURL('image/png') : '';
}

export async function downloadCertificatePng(attempt: any): Promise<void> {
  const canvas = await renderCertificateCanvas(attempt);
  if (!canvas) return;
  const link = document.createElement('a');
  link.download = buildCertificateFilename(attempt);
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function getAttemptMonthKey(attempt: any): string {
  const raw = attempt?.completedAt || attempt?.createdAt;
  if (!raw) return 'Other';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return 'Other';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export async function downloadCertificatesZip(attempts: any[], monthTag?: string): Promise<number> {
  if (!attempts || attempts.length === 0) return 0;
  const zip = new JSZip();
  const rootFolder = zip.folder('HBL_Certificates');
  if (!rootFolder) return 0;

  let count = 0;
  for (const attempt of attempts) {
    const canvas = await renderCertificateCanvas(attempt);
    if (!canvas) continue;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (blob) {
      const monthSub = getAttemptMonthKey(attempt);
      const targetFolder = rootFolder.folder(monthSub) || rootFolder;
      targetFolder.file(buildCertificateFilename(attempt), blob);
      count++;
    }
  }

  if (count === 0) return 0;
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const link = document.createElement('a');
  link.href = url;
  const suffix = monthTag && monthTag !== 'all' ? monthTag : new Date().toISOString().slice(0, 10);
  link.download = `HBL_Certificates_${suffix}.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return count;
}
