/**
 * Shared QR Pass Rendering, PNG Export & Print Utilities
 * Used cleanly across Student Dashboard and Admin/Staff Console without duplication.
 */
(function (global) {
  'use strict';

  function buildStudentPayload(stu) {
    const payload = {
      type: 'CVSU_STUDENT_ID',
      studentNo: stu.studentNumber || stu.student_number || '',
      name: stu.fullName || stu.full_name || '',
      course: stu.course || 'BS Information Technology',
      yearLevel: stu.yearLevel || stu.year_level || '1st Year',
      campus: stu.campus || 'Imus Campus'
    };
    const token = stu.qrLoginToken || stu.qr_login_token || stu.loginToken || '';
    if (token) payload.loginToken = token;
    return payload;
  }

  function buildStaffPayload(staff) {
    const payload = {
      type: 'CVSU_STAFF_QR',
      employeeId: staff.employeeId || staff.employee_id || '',
      name: staff.fullName || staff.full_name || '',
      role: staff.role || 'Circulation Desk Officer'
    };
    const token = staff.qrLoginToken || staff.qr_login_token || staff.loginToken || '';
    if (token) payload.loginToken = token;
    return payload;
  }

  function renderQrToBox(containerEl, payloadObj, size = 176, darkColor = '#00875a') {
    if (!containerEl || typeof global.QRCode === 'undefined') return;
    containerEl.innerHTML = '';
    new global.QRCode(containerEl, {
      text: JSON.stringify(payloadObj),
      width: size,
      height: size,
      correctLevel: 1,
      colorDark: darkColor,
      colorLight: '#ffffff'
    });
  }

  function escapeCardHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function createPassCardCanvasDataUrl(payloadObj, opts = {}) {
    if (typeof global.QRCode === 'undefined') return '';
    const temp = document.createElement('div');
    temp.style.position = 'absolute';
    temp.style.left = '-9999px';
    temp.style.top = '-9999px';
    document.body.appendChild(temp);

    try {
      const qrSize = 320;
      renderQrToBox(temp, payloadObj, qrSize, opts.darkColor || '#00875a');
      const qrCanvas = temp.querySelector('canvas');
      if (!qrCanvas) return '';

      const cardW = 460;
      const cardH = 560;
      const out = document.createElement('canvas');
      out.width = cardW;
      out.height = cardH;
      const ctx = out.getContext('2d');
      if (!ctx) return qrCanvas.toDataURL('image/png');

      // White card background with crisp border and generous quiet zone around QR
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cardW, cardH);

      ctx.strokeStyle = opts.accentColor || '#00875a';
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, cardW - 24, cardH - 24);

      ctx.fillStyle = opts.accentColor || '#00875a';
      ctx.fillRect(12, 12, cardW - 24, 62);

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 17px Segoe UI, Arial, sans-serif';
      ctx.fillText(opts.headerTitle || 'CvSU IMUS LIBRARY QR PASS', cardW / 2, 42);
      ctx.font = '12px Segoe UI, Arial, sans-serif';
      ctx.fillText(opts.subHeader || 'Login & Circulation Verification Pass', cardW / 2, 62);

      // Draw QR centered with generous white margin (>= 40px) for reliable jsQR scanning
      ctx.drawImage(qrCanvas, (cardW - qrSize) / 2, 96, qrSize, qrSize);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.fillText(opts.primaryId || '', cardW / 2, 456);

      ctx.font = 'bold 17px Segoe UI, Arial, sans-serif';
      ctx.fillText(opts.fullName || '', cardW / 2, 486);

      ctx.fillStyle = '#475569';
      ctx.font = '13px Segoe UI, Arial, sans-serif';
      ctx.fillText(opts.metaLine || '', cardW / 2, 512);

      ctx.fillStyle = '#0f766e';
      ctx.font = 'bold 11px Segoe UI, Arial, sans-serif';
      ctx.fillText(opts.validityNote || 'Permanent QR Pass • No Expiration', cardW / 2, 536);

      return out.toDataURL('image/png');
    } finally {
      temp.remove();
    }
  }

  function downloadPassPng(payloadObj, opts, filename) {
    const dataUrl = createPassCardCanvasDataUrl(payloadObj, opts);
    if (!dataUrl) return false;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename || 'cvsu-library-qr-pass.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }

  function printPassCard(payloadObj, opts = {}) {
    const dataUrl = createPassCardCanvasDataUrl(payloadObj, opts);
    if (!dataUrl) return false;
    const win = global.open('', '_blank', 'width=520,height=660');
    if (!win) return false;
    win.document.write(`<!DOCTYPE html><html><head><title>${escapeCardHtml(opts.headerTitle || 'CvSU QR Pass')}</title></head>`
      + `<body style="margin:0;padding:24px;display:flex;justify-content:center;background:#f8fafc;font-family:Arial,sans-serif;">`
      + `<img src="${dataUrl}" alt="CvSU QR Pass" style="width:360px;max-width:100%;height:auto;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,0.08);">`
      + `<script>window.onload=function(){window.print();};<\/script></body></html>`);
    win.document.close();
    return true;
  }

  global.CvsuQrPassUtils = {
    buildStudentPayload,
    buildStaffPayload,
    renderQrToBox,
    createPassCardCanvasDataUrl,
    downloadPassPng,
    printPassCard
  };
})(window);
