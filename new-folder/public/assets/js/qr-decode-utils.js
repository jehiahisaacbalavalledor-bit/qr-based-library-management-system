/**
 * Shared QR Pixel Preprocessing, jsQR Adaptive Thresholding & BarcodeDetector Helper
 * Reused across the Login QR Scanner and Circulation Desk Scanner without duplicating logic.
 */
(function (global) {
  'use strict';

  let decodeCanvas = null;

  function computeOtsuThreshold(rgba) {
    const hist = new Uint32Array(256);
    const totalPixels = rgba.length >> 2;
    for (let i = 0; i < rgba.length; i += 4) {
      const a = rgba[i + 3];
      const lum = a < 128 ? 255 : ((77 * rgba[i] + 150 * rgba[i + 1] + 29 * rgba[i + 2]) >> 8);
      hist[lum]++;
    }
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let thresholdSum = 0;
    let thresholdCount = 0;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = totalPixels - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const betweenVar = wB * wF * (mB - mF) * (mB - mF);
      if (betweenVar > maxVar) {
        maxVar = betweenVar;
        thresholdSum = t;
        thresholdCount = 1;
      } else if (betweenVar === maxVar) {
        thresholdSum += t;
        thresholdCount++;
      }
    }
    return thresholdCount > 0 ? Math.round(thresholdSum / thresholdCount) : 128;
  }

  function runJsQrOnCanvasRegion(source, sx, sy, sw, sh, targetW, targetH, mirror = false) {
    if (typeof global.jsQR !== 'function' || targetW < 32 || targetH < 32) return null;
    if (!decodeCanvas) decodeCanvas = document.createElement('canvas');
    if (decodeCanvas.width !== targetW) decodeCanvas.width = targetW;
    if (decodeCanvas.height !== targetH) decodeCanvas.height = targetH;
    const ctx = decodeCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = !(targetW > sw || targetH > sh);
    if (mirror) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const direct = global.jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'attemptBoth' });
    if (direct && direct.data) return direct.data;

    // Adaptive Otsu binarization for colored QR codes (e.g. CvSU green) & varying lighting
    const cutoff = computeOtsuThreshold(imgData.data);
    const binarized = new Uint8ClampedArray(imgData.data);
    for (let i = 0; i < binarized.length; i += 4) {
      const a = binarized[i + 3];
      const lum = a < 128 ? 255 : ((77 * binarized[i] + 150 * binarized[i + 1] + 29 * binarized[i + 2]) >> 8);
      const bw = lum < cutoff ? 0 : 255;
      binarized[i] = bw;
      binarized[i + 1] = bw;
      binarized[i + 2] = bw;
      binarized[i + 3] = 255;
    }
    const bwMatch = global.jsQR(binarized, targetW, targetH, { inversionAttempts: 'attemptBoth' });
    return bwMatch && bwMatch.data ? bwMatch.data : null;
  }

  function decodeCameraFrame(video, frameCount = 0) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || typeof global.jsQR !== 'function') return null;

    const roiSide = Math.round(Math.min(vw, vh) * 0.72);
    const rx = Math.max(0, Math.round((vw - roiSide) / 2));
    const ry = Math.max(0, Math.round((vh - roiSide) / 2));
    const roiTarget = Math.min(640, Math.max(420, roiSide));
    const centerHit = runJsQrOnCanvasRegion(video, rx, ry, roiSide, roiSide, roiTarget, roiTarget, false);
    if (centerHit) return centerHit;

    const fullScale = Math.min(1, 640 / Math.max(vw, vh));
    const fw = Math.max(160, Math.round(vw * fullScale));
    const fh = Math.max(120, Math.round(vh * fullScale));
    const fullHit = runJsQrOnCanvasRegion(video, 0, 0, vw, vh, fw, fh, false);
    if (fullHit) return fullHit;

    if (frameCount % 3 === 0) {
      return runJsQrOnCanvasRegion(video, rx, ry, roiSide, roiSide, roiTarget, roiTarget, true);
    }
    return null;
  }

  function decodeQrFromImageElement(img) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    const attempts = [
      { sx: 0, sy: 0, sw: w, sh: h, tw: w, th: h },
      { sx: 0, sy: 0, sw: w, sh: h, tw: Math.max(420, Math.min(900, Math.round(w * 1.5))), th: Math.max(420, Math.min(900, Math.round(h * 1.5))) }
    ];
    if (w > 900 || h > 900) {
      const scale = 800 / Math.max(w, h);
      attempts.push({ sx: 0, sy: 0, sw: w, sh: h, tw: Math.round(w * scale), th: Math.round(h * scale) });
    }
    const cw = Math.round(w * 0.78);
    const ch = Math.round(h * 0.72);
    const cx = Math.round((w - cw) / 2);
    const cy = Math.round((h - ch) / 2);
    attempts.push({ sx: cx, sy: cy, sw: cw, sh: ch, tw: Math.max(480, cw), th: Math.max(480, ch) });

    const ly = Math.round(h * 0.16);
    const lh = Math.round(h * 0.72);
    attempts.push({ sx: Math.round(w * 0.08), sy: ly, sw: Math.round(w * 0.84), sh: lh, tw: 560, th: Math.round(560 * (lh / (w * 0.84))) });

    for (const a of attempts) {
      const decoded = runJsQrOnCanvasRegion(img, a.sx, a.sy, a.sw, a.sh, Math.max(64, a.tw), Math.max(64, a.th));
      if (decoded) return decoded;
    }
    return null;
  }

  async function initQrBarcodeDetector() {
    if (!('BarcodeDetector' in global)) return null;
    try {
      const formats = typeof global.BarcodeDetector.getSupportedFormats === 'function'
        ? await global.BarcodeDetector.getSupportedFormats()
        : ['qr_code'];
      if (Array.isArray(formats) && formats.includes('qr_code')) {
        return new global.BarcodeDetector({ formats: ['qr_code'] });
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function decodeUploadedQrFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        resolve(null);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = async function () {
        try {
          let decoded = decodeQrFromImageElement(img);
          if (!decoded) {
            const detector = await initQrBarcodeDetector();
            if (detector) {
              try {
                const barcodes = await detector.detect(img);
                if (barcodes && barcodes.length > 0) decoded = barcodes[0].rawValue;
              } catch (bdErr) {}
            }
          }
          resolve(decoded || null);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Invalid image file selected.'));
      };
      img.src = objectUrl;
    });
  }

  global.CvsuQrDecode = {
    computeOtsuThreshold,
    runJsQrOnCanvasRegion,
    decodeCameraFrame,
    decodeQrFromImageElement,
    initQrBarcodeDetector,
    decodeUploadedQrFile
  };
})(window);
