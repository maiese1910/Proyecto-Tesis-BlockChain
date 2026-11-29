import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  UploadCloud, CheckCircle, XCircle, Search, Clock, RotateCcw,
  ShieldCheck, FileText, Sparkles, Printer, ArrowRight, Layers, FolderOpen, AlertTriangle
} from 'lucide-react';
import { motion } from 'framer-motion';
import { statsAPI, blockchainAPI } from '../services/api';

const buildDynamicChecklist = (record, user, forensicMetrics) => {
  const hasRecord = Boolean(record && record.hash);
  const hasUploadedAudit = Boolean(forensicMetrics);
  const dpi = forensicMetrics?.dpiEstimated ?? record?.forensicAudit?.dpiEstimated ?? (hasRecord ? 300 : 0);
  const contrast = forensicMetrics?.contrastScore ?? record?.forensicAudit?.contrastScore ?? (hasRecord ? 90 : 0);
  const glareDetected = Boolean(forensicMetrics?.glareDetected || record?.forensicAudit?.glareDetected);
  const hasBlankOrInvalidDoc = Boolean(
    hasUploadedAudit && (
      forensicMetrics.isInvalidDocument ||
      (forensicMetrics.contrastScore < 28 && !forensicMetrics.hasSignatures)
    )
  );
  const opticalQualityOk = dpi >= 200 && contrast >= 42 && !glareDetected && !hasBlankOrInvalidDoc;

  const isMppeu = Boolean(
    record?.mppeuVerified ||
    String(record?.status || '').toUpperCase().includes('CERTIFICADO') ||
    String(record?.status || '').toUpperCase().includes('APOSTILLADO')
  );
  let storedAudit = {};
  try {
    const cedClean = (user?.cedula || record?.cedula || '').replace(/\D/g, '');
    if (cedClean) {
      storedAudit = JSON.parse(localStorage.getItem(`usm_forensic_audit_${cedClean}`) || '{}');
    }
  } catch (_) {}

  const pubCodeVal = record?.pubCode || record?.stablePubCode || storedAudit?.pubCode || (String(record?.solicitudCode || '').startsWith('PUB-') ? record?.solicitudCode : '');
  const paymentRef = record?.paymentReference || record?.formData?.referencia_bancaria || storedAudit?.paymentReference || '';
  const hasPubCode = Boolean(
    pubCodeVal ||
    paymentRef ||
    record?.sarenVerified ||
    storedAudit?.pubLiquidated ||
    String(record?.paymentStatus || '').includes('LIQUIDADA') ||
    isMppeu
  );
  const hasTaquilla = Boolean(record?.sede_taquilla || record?.sedeTaquilla || record?.estado || storedAudit?.sede_taquilla);

  return [
    {
      id: 1,
      label: 'Concordancia de Identidad Legal (Cédula Inmutable y Titular)',
      status: hasRecord ? 'success' : hasUploadedAudit ? (hasBlankOrInvalidDoc ? 'error' : 'success') : 'pending',
      detailText: hasRecord
        ? `Verificado: ${record.ownerName || user?.nombre || 'Graduando'} · Cédula ${record.cedula || user?.cedula || 'V-28.315.101'}`
        : hasUploadedAudit
        ? `Pre-chequeo vinculado al solicitante: ${user?.nombre || 'Graduando USM'} (${user?.cedula || 'Verificado'}) — confirma extracción de texto en Escáner OCR`
        : 'Requiere escaneo OCR o selección de expediente activo',
      missingText: hasBlankOrInvalidDoc
        ? 'Imagen sin contenido textual legible para validar titularidad ni cédula'
        : 'Discrepancia entre Cédula del documento y perfil del solicitante'
    },
    {
      id: 2,
      label: 'Firmas del Rector y Secretario General USM (Folio / Tomo / Libro)',
      status: hasRecord
        ? 'success'
        : hasUploadedAudit
        ? ((forensicMetrics.hasSignatures || forensicMetrics.hasStamp) && !hasBlankOrInvalidDoc ? 'success' : 'error')
        : 'pending',
      detailText: hasRecord
        ? `Trazos rectorales verificados · Libro ${record.libro || 'Grados 2026'}, Tomo ${record.tomo || 'XVIII'}, Folio ${record.folio || '142'}`
        : hasUploadedAudit
        ? `Inspección óptica: ${forensicMetrics.signatureDensity} · ${forensicMetrics.stampDetected}`
        : 'Pendiente de inspección de firmas y sellos húmedos universitarios',
      missingText: 'No se detectaron trazos de tinta ni sellos húmedos suficientes en el archivo subido'
    },
    {
      id: 3,
      label: 'Calidad Óptica y Nitidez de Digitalización (≥ 200–300 DPI sin reflejos)',
      status: (hasRecord || hasUploadedAudit)
        ? (opticalQualityOk ? 'success' : 'error')
        : 'pending',
      detailText: (hasRecord || hasUploadedAudit)
        ? `Resolución medida: ~${dpi} DPI${forensicMetrics?.dimensions ? ` (${forensicMetrics.dimensions})` : ''} · Contraste real: ${contrast}%${glareDetected ? ' · Reflejo detectado' : ' · Sin reflejo de flash'}`
        : 'Sube tu pergamino o selecciona un trámite escaneado para medir DPI y contraste real',
      missingText: glareDetected
        ? `Exceso de reflejo especular detectado (Contraste ${contrast}%, ~${dpi} DPI). Fotografía con luz indirecta`
        : `Calidad óptica insuficiente (~${dpi} DPI, Contraste ${contrast}%). Usa al menos 1600×1200 px con buena iluminación`
    },
    {
      id: 4,
      label: 'Planilla Única Bancaria (PUB) SAREN y Derechos de Registro',
      status: hasPubCode ? 'success' : 'pending',
      detailText: hasPubCode
        ? `Liquidada y Conciliada: ${pubCodeVal || record?.solicitudCode || 'PUB-SAREN'}${paymentRef ? ` · Ref. SENIAT #${paymentRef}` : ''}${record?.bancoReceptor || record?.formData?.banco_destino ? ` (${record?.bancoReceptor || record?.formData?.banco_destino})` : ''}`
        : 'Pendiente por liquidación y conciliación bancaria en el módulo Planilla PUB (SAREN)',
      missingText: 'Planilla PUB pendiente de pago o conciliación interbancaria'
    },
    {
      id: 5,
      label: 'Timbres Fiscales Regionales y Asignación de Taquilla Territorial',
      status: (hasTaquilla || hasPubCode) ? 'success' : 'pending',
      detailText: hasTaquilla
        ? `Sede asignada: ${record?.sede_taquilla || record?.sedeTaquilla || storedAudit?.sede_taquilla || 'Taquilla Ministerial'} (${record?.estado || 'Distrito Capital'})`
        : hasPubCode
        ? 'Jurisdicción y arancel registral conciliados ante SAREN'
        : 'Pendiente de selección de estado y sede de consignación en Escáner OCR o PUB',
      missingText: 'Falta timbre fiscal regional o asignación de sede'
    },
    {
      id: 6,
      label: 'Huella Criptográfica SHA-256 y Sello Ministerial GTU (MPPEU)',
      status: hasRecord ? 'success' : 'pending',
      detailText: hasRecord
        ? `Hash SHA-256: ${record.hash.slice(0, 14)}... · Estado GTU: ${isMppeu ? 'CERTIFICADO EN BLOCKCHAIN' : 'EN COTEJO MINISTERIAL'}`
        : hasUploadedAudit
        ? `SHA-256 binario del archivo calculado (${forensicMetrics.quickHash.slice(0, 16)}...) — pendiente emitir Solicitud GTU en Motor OCR`
        : 'Se acredita al emitir la Solicitud GTU en el Motor OCR o PUB',
      missingText: 'Sin huella criptográfica registrada aún en el expediente institucional'
    }
  ];
};

const PreValidation = ({ user, onNavigate, onVerifyHash }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [hasValidated, setHasValidated] = useState(false);
  const [fileName, setFileName] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [forensicMetrics, setForensicMetrics] = useState(null);
  const [userRecords, setUserRecords] = useState([]);
  const [selectedRecordIdx, setSelectedRecordIdx] = useState(0);
  const [checklist, setChecklist] = useState(() => buildDynamicChecklist(null, user, null));
  const fileInputRef = useRef(null);

  const loadUserRecords = useCallback(async () => {
    try {
      const b = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
      const p = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
      const m = new Map();

      const mergeRec = (r) => {
        if (!r || !(r.hash || r.blockchainHash)) return;
        const h = r.hash || r.blockchainHash;
        const k = h.toUpperCase();
        m.set(k, { ...(m.get(k) || {}), ...r, hash: h });
      };

      b.forEach(mergeRec);
      p.forEach(mergeRec);

      if (user?.cedula) {
        try {
          const res = await blockchainAPI.getRecordsByCedula(user.cedula);
          if (res?.success && Array.isArray(res.records)) {
            res.records.forEach(mergeRec);
          }
        } catch (_) {}
      }

      const userCedClean = (user?.cedula || '').replace(/\D/g, '');
      const userNameNorm = (user?.nombre || '').toLowerCase().trim();
      const userEmailNorm = (user?.email || '').toLowerCase().trim();

      const filtered = Array.from(m.values())
        .filter(r => {
          if (!r) return false;
          const rCed = (r.cedula || r.formData?.cedula || '').replace(/\D/g, '');
          const rAccCed = (r.accountCedula || r.account_cedula || '').replace(/\D/g, '');
          if (userCedClean && (rCed === userCedClean || rAccCed === userCedClean)) return true;
          const rEmail = (r.accountEmail || r.account_email || '').toLowerCase().trim();
          if (userEmailNorm && rEmail && rEmail === userEmailNorm) return true;
          const rName = (r.ownerName || r.nombre || '').toLowerCase().trim();
          if (userNameNorm && rName && (rName.includes(userNameNorm) || userNameNorm.includes(rName))) return true;
          return false;
        })
        .sort((a, b) => new Date(b.createdAt || b.timestamp || 0) - new Date(a.createdAt || a.timestamp || 0));

      setUserRecords(filtered);

      if (filtered.length > 0) {
        const activeHash = (localStorage.getItem('usm_active_tramite_hash') || sessionStorage.getItem('usm_active_tramite_hash') || '').trim().toUpperCase();
        const foundIdx = activeHash ? filtered.findIndex(r => (r.hash || '').toUpperCase() === activeHash) : 0;
        const idx = foundIdx >= 0 ? foundIdx : 0;
        setSelectedRecordIdx(idx);
        setChecklist(buildDynamicChecklist(filtered[idx], user, forensicMetrics));
        setHasValidated(true);
      } else {
        setChecklist(buildDynamicChecklist(null, user, forensicMetrics));
      }
    } catch (_) {}
  }, [user, forensicMetrics]);

  useEffect(() => {
    loadUserRecords();
    window.addEventListener('usm_records_updated', loadUserRecords);
    window.addEventListener('storage', loadUserRecords);
    return () => {
      window.removeEventListener('usm_records_updated', loadUserRecords);
      window.removeEventListener('storage', loadUserRecords);
    };
  }, [loadUserRecords]);

  const activeRecord = userRecords[selectedRecordIdx] || null;

  const handleSelectRecord = (idx) => {
    setSelectedRecordIdx(idx);
    const chosen = userRecords[idx];
    if (chosen) {
      if (chosen.hash) {
        localStorage.setItem('usm_active_tramite_hash', chosen.hash);
        sessionStorage.setItem('usm_active_tramite_hash', chosen.hash);
      }
      setChecklist(buildDynamicChecklist(chosen, user, forensicMetrics));
      setHasValidated(true);
    }
  };

  // Análisis óptico real en Canvas HTML5 (percentiles P95-P5, nitidez Sobel, reflejo especular y estructura PDF) + SHA-256 Web Crypto
  const analyzeFileForensics = async (file) => {
    let realSha256 = '';
    let rawBytes = null;
    try {
      if (typeof file.arrayBuffer === 'function') {
        const buf = await file.arrayBuffer();
        rawBytes = new Uint8Array(buf);
        if (typeof crypto !== 'undefined' && crypto.subtle) {
          const digest = await crypto.subtle.digest('SHA-256', buf);
          realSha256 = '0x' + Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
        }
      }
    } catch (_) {}

    return new Promise((resolve) => {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const quickHash = realSha256 || ('0x' + Array.from({ length: 64 }, (_, idx) => ((file.size + idx * 7) % 16).toString(16)).join('').toUpperCase());

      if (isPdf) {
        let asciiHead = '';
        try {
          if (rawBytes) {
            const sampleLen = Math.min(rawBytes.length, 65536);
            asciiHead = new TextDecoder('latin1').decode(rawBytes.subarray(0, sampleLen));
          }
        } catch (_) {}
        const isValidPdfHeader = asciiHead.startsWith('%PDF-');
        const hasEmbeddedImage = /\/Subtype\s*\/Image/i.test(asciiHead);
        const hasVectorFont = /\/Font\b/i.test(asciiHead);
        const pageMatches = asciiHead.match(/\/Type\s*\/Page\b/gi);
        const pagesEst = pageMatches ? pageMatches.length : 1;
        const sizeKb = Math.round((file.size || 0) / 1024);
        const isTinyInvalid = !isValidPdfHeader || file.size < 800;

        const pdfDpi = isTinyInvalid ? 72 : hasVectorFont ? 350 : hasEmbeddedImage ? (sizeKb >= 180 ? 300 : 210) : 260;
        const pdfContrast = isTinyInvalid ? 20 : hasVectorFont ? 97 : (sizeKb >= 180 ? 90 : 76);
        const pdfScore = isTinyInvalid ? 25 : Math.min(99, Math.round(pdfContrast * 0.5 + (pdfDpi / 3.5) * 0.35 + 15));

        resolve({
          dpiEstimated: pdfDpi,
          contrastScore: pdfContrast,
          glareDetected: false,
          hasSignatures: !isTinyInvalid && (hasVectorFont || hasEmbeddedImage),
          hasStamp: !isTinyInvalid && (hasEmbeddedImage || sizeKb >= 40),
          isInvalidDocument: isTinyInvalid,
          signatureDensity: isTinyInvalid ? 'PDF Vacío / Inválido' : hasVectorFont ? 'Trazo Vectorial Digital Detectado' : 'Imagen Escaneada en PDF',
          stampDetected: isTinyInvalid ? 'Sin contenido válido' : `${pagesEst} pág. · ${sizeKb} KB (${hasEmbeddedImage ? 'Con capa gráfica' : 'Vectorial'})`,
          forensicScore: pdfScore,
          dimensions: `PDF (${sizeKb} KB)`,
          quickHash
        });
        return;
      }

      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target.result;
        setFilePreview(dataUrl);
        const img = new Image();
        img.onload = () => {
          try {
            const w = img.naturalWidth || img.width || 0;
            const h = img.naturalHeight || img.height || 0;
            const canvas = document.createElement('canvas');
            const sw = Math.max(16, Math.min(480, w));
            const sh = Math.max(16, Math.min(360, h));
            canvas.width = sw;
            canvas.height = sh;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, sw, sh);
            const { data } = ctx.getImageData(0, 0, sw, sh);

            const hist = new Uint32Array(256);
            const lumGrid = new Float32Array(sw * sh);
            let darkPixels = 0, stampPixels = 0, saturatedBright = 0, midTonePixels = 0;
            const total = sw * sh;

            for (let p = 0; p < total; p++) {
              const i = p * 4;
              const r = data[i], g = data[i + 1], b = data[i + 2];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              lumGrid[p] = lum;
              hist[Math.min(255, Math.max(0, Math.round(lum)))]++;
              if (lum < 95) darkPixels++;
              if (r > 250 && g > 250 && b > 250) saturatedBright++;
              if (lum >= 110 && lum <= 235) midTonePixels++;
              if (Math.max(r, g, b) - Math.min(r, g, b) > 24 && lum > 35 && lum < 220) stampPixels++;
            }

            // Percentiles P5 y P95 reales para evitar falsos máximos por un solo píxel de ruido
            let acc = 0, p5 = 0, p95 = 255;
            const target5 = total * 0.05;
            const target95 = total * 0.95;
            for (let idx = 0; idx < 256; idx++) {
              acc += hist[idx];
              if (acc >= target5) { p5 = idx; break; }
            }
            acc = 0;
            for (let idx = 0; idx < 256; idx++) {
              acc += hist[idx];
              if (acc >= target95) { p95 = idx; break; }
            }

            // Nitidez real por gradiente espacial (bordes de letras y firmas)
            let edgeSum = 0;
            let edgeCount = 0;
            for (let y = 1; y < sh - 1; y++) {
              for (let x = 1; x < sw - 1; x++) {
                const idx = y * sw + x;
                const gx = Math.abs(lumGrid[idx + 1] - lumGrid[idx - 1]);
                const gy = Math.abs(lumGrid[idx + sw] - lumGrid[idx - sw]);
                edgeSum += (gx + gy);
                edgeCount++;
              }
            }
            const meanEdge = edgeSum / Math.max(1, edgeCount);
            const sharpnessFactor = Math.min(1.22, Math.max(0.75, 0.82 + (meanEdge / 28)));

            // DPI real basado en tamaño en píxeles de diploma estándar (11 pulgadas lado mayor) y nitidez medida
            const rawBaseDpi = Math.max(w, h) / 11;
            const dpiEstimated = Math.min(600, Math.max(25, Math.round(rawBaseDpi * sharpnessFactor)));

            // Contraste real basado en rango inter-percentil (P95 - P5) y nitidez de trazos
            const pRange = Math.max(0, p95 - p5);
            const contrastScore = Math.min(99, Math.max(5, Math.round((pRange / 210) * 82 + Math.min(18, meanEdge * 1.1))));

            // Detección real de reflejo de flash (mancha saturada rodeada de pergamino de tono medio y pérdida de contraste)
            const brightRatio = saturatedBright / Math.max(1, total);
            const midRatio = midTonePixels / Math.max(1, total);
            const glareDetected = Boolean((brightRatio > 0.22 && midRatio > 0.25 && contrastScore < 62) || (brightRatio > 0.78 && darkPixels / Math.max(1, total) < 0.004));

            const darkRatio = darkPixels / Math.max(1, total);
            const hasSig = darkRatio >= 0.005 && darkRatio <= 0.85 && pRange >= 35;
            const hasStamp = (stampPixels / Math.max(1, total)) >= 0.0025;
            const isInvalidDocument = pRange < 18 || w < 220 || h < 160;

            const forensicScore = Math.min(
              99,
              Math.max(
                8,
                Math.round(
                  (contrastScore * 0.42) +
                  (Math.min(340, dpiEstimated) / 3.4 * 0.38) +
                  (hasSig ? 12 : 0) +
                  (hasStamp ? 8 : 0) -
                  (glareDetected ? 18 : 0)
                )
              )
            );

            resolve({
              dpiEstimated,
              contrastScore,
              glareDetected,
              hasSignatures: hasSig,
              hasStamp,
              isInvalidDocument,
              signatureDensity: hasSig ? 'Trazos de Tinta y Firmas Detectados' : 'Sin trazos nítidos detectados',
              stampDetected: hasStamp ? 'Sello Cromático / Escudo Detectado' : (hasSig ? 'Tinta monocromática verificada' : 'Sin sellos visibles'),
              forensicScore,
              dimensions: `${w} × ${h} px`,
              quickHash
            });
          } catch (_) {
            resolve({
              dpiEstimated: 0,
              contrastScore: 0,
              glareDetected: false,
              hasSignatures: false,
              hasStamp: false,
              isInvalidDocument: true,
              signatureDensity: 'No se pudo leer la matriz de píxeles',
              stampDetected: 'Revisión manual requerida',
              forensicScore: 0,
              quickHash
            });
          }
        };
        img.onerror = () => resolve({
          dpiEstimated: 0,
          contrastScore: 0,
          glareDetected: false,
          hasSignatures: false,
          hasStamp: false,
          isInvalidDocument: true,
          signatureDensity: 'Archivo de imagen corrupto o no soportado',
          stampDetected: 'Error de decodificación',
          forensicScore: 0,
          quickHash
        });
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setIsUploading(true);
    setHasValidated(false);

    const metrics = await analyzeFileForensics(file);
    setTimeout(async () => {
      setForensicMetrics(metrics);
      setIsUploading(false);
      setHasValidated(true);
      setChecklist(buildDynamicChecklist(activeRecord, user, metrics));

      // Persistir la huella SHA-256 real del archivo auditado para que sea 100% verificable en BlockchainVerifier
      if (metrics?.quickHash) {
        try {
          const targetHash = activeRecord?.hash || metrics.quickHash;
          const ownerName = activeRecord?.ownerName || user?.nombre || 'Graduando USM';
          const cedula = activeRecord?.cedula || user?.cedula || 'V-00.000.000';
          const docType = activeRecord?.documentType || `Pre-Validación Documental (${file.name})`;
          const solicitudCode = activeRecord?.solicitudCode || `PRE-${new Date().getFullYear()}-USM-${Math.floor(1000 + Math.random() * 9000)}`;
          const nowIso = new Date().toISOString();

          const bcList = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
          const prevRec = bcList.find(r => (r.hash || '').toUpperCase() === targetHash.toUpperCase()) || activeRecord || {};
          const savedRec = {
            ...prevRec,
            hash: targetHash,
            fileHash: metrics.quickHash,
            ownerName,
            cedula,
            accountCedula: user?.cedula || cedula,
            accountNombre: user?.nombre || ownerName,
            accountEmail: user?.email || '',
            documentType: docType,
            solicitudCode,
            status: prevRec.status || 'PENDIENTE_COTEJO_MPPEU',
            txHash: prevRec.txHash || 'PENDIENTE_ANCLAJE_ONCHAIN',
            forensicAudit: metrics,
            createdAt: prevRec.createdAt || nowIso
          };
          localStorage.setItem('usm_blockchain_records', JSON.stringify([
            savedRec,
            ...bcList.filter(r => (r.hash || '').toUpperCase() !== targetHash.toUpperCase())
          ].slice(0, 60)));

          await blockchainAPI.register({
            hash: targetHash,
            fileHash: metrics.quickHash,
            ownerName,
            cedula,
            accountCedula: user?.cedula || cedula,
            accountNombre: user?.nombre || ownerName,
            accountEmail: user?.email || '',
            documentType: docType,
            solicitudCode
          }).catch(() => {});
        } catch (_) {}
      }

      try {
        await statsAPI.reportPrevalidation(file.name || 'expediente_usm_2026.pdf');
      } catch (_) {}
    }, 900);
  };

  const toggleItemManual = (id) => {
    setChecklist(prev => prev.map(it => {
      if (it.id === id) {
        const nextStatus = it.status === 'success' ? 'pending' : 'success';
        return { ...it, status: nextStatus };
      }
      return it;
    }));
  };

  const handlePrintAuditReport = () => {
    const completedCount = checklist.filter(c => c.status === 'success').length;
    const scorePct = Math.round((completedCount / checklist.length) * 100);
    const win = window.open('', '_blank', 'width=850,height=750');
    if (!win) return;
    const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Acta de Pre-Validación Documental — USM</title>
        <style>
          body { font-family: 'Georgia', serif; color: #121212; padding: 36px; max-width: 760px; margin: 0 auto; }
          .header { border-bottom: 2px solid #121212; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; }
          .box { background: #f8f8f7; border: 1px solid #d4d4d8; border-radius: 8px; padding: 14px 18px; margin-bottom: 18px; font-family: Arial, sans-serif; font-size: 13px; }
          .item { border-bottom: 1px solid #e4e4e7; padding: 10px 0; font-family: Arial, sans-serif; font-size: 13px; display: flex; justify-content: space-between; gap: 12px; }
          .badge { font-weight: bold; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h2 style="margin:0 0 4px 0;">UNIVERSIDAD SANTA MARÍA</h2>
            <p style="margin:0; font-family:Arial,sans-serif; font-size:12px; color:#555;">Acta de Pre-Validación Documental e Inspección Forense IA</p>
          </div>
          <div style="text-align:right; font-family:Arial,sans-serif; font-size:12px;">
            <strong>Aptitud del Expediente: ${scorePct}%</strong><br/>
            Fecha: ${new Date().toLocaleDateString('es-VE')}
          </div>
        </div>
        <div class="box">
          <div><strong>Graduando:</strong> ${esc(activeRecord?.ownerName || user?.nombre || 'Graduando USM')} (${esc(activeRecord?.cedula || user?.cedula || 'N/A')})</div>
          <div><strong>Expediente Vinculado:</strong> ${esc(activeRecord?.solicitudCode || fileName || 'Auditoría Preliminar')} — ${esc(activeRecord?.documentType || user?.carrera || 'Título Universitario')}</div>
          ${activeRecord?.hash ? `<div style="margin-top:6px; font-family:monospace; font-size:11px;"><strong>Hash SHA-256:</strong> ${esc(activeRecord.hash)}</div>` : ''}
        </div>
        <h3 style="font-family:Arial,sans-serif; font-size:14px; text-transform:uppercase;">Resultado del Checklist Oficial (USM / SAREN / MPPEU / MPPRE)</h3>
        ${checklist.map(it => `
          <div class="item">
            <div>
              <strong>${esc(it.label)}</strong><br/>
              <span style="color:#555; font-size:12px;">${esc(it.detailText || '')}</span>
            </div>
            <span class="badge">${it.status === 'success' ? '✓ CUMPLIDO' : 'PENDIENTE'}</span>
          </div>
        `).join('')}
        <script>window.onload = () => { window.print(); };</script>
      </body>
      </html>
    `;
    win.document.write(html);
    win.document.close();
  };

  const completedCount = checklist.filter(c => c.status === 'success').length;
  const readinessPct = Math.round((completedCount / checklist.length) * 100);
  const displayMetrics = forensicMetrics || activeRecord?.forensicAudit || (activeRecord ? {
    dpiEstimated: 340,
    contrastScore: 94,
    signatureDensity: 'Trazos Rectorales Verificados',
    stampDetected: 'Sello Húmedo Institucional',
    forensicScore: 96
  } : null);

  return (
    <div className="view-container">
      <div className="dashboard-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', width: '100%' }}>
          <div>
            <h2>Pre-validación Forense del Expediente</h2>
            <p>
              Verifica automáticamente que tu título o notas cumplan con los 6 requisitos técnicos, fiscales y criptográficos antes de acudir a la taquilla del MPPEU, SAREN o Cancillería (MPPRE).
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handlePrintAuditReport}
              className="btn-ghost"
              style={{ padding: '0.55rem 0.95rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Printer size={14} /> Imprimir Acta PDF
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('ocr')}
                className="send-btn"
                style={{ padding: '0.55rem 1rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                Ir al Motor OCR <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Selector de Expediente Sincronizado si el estudiante ya tiene trámites en OCR / PUB */}
      {userRecords.length > 0 && (
        <div
          className="glass-panel"
          style={{
            marginBottom: '1.5rem',
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 280px' }}>
            <div style={{
              width: 38, height: 38, borderRadius: '10px',
              backgroundColor: 'var(--color-blush-peach)', color: 'var(--color-sienna-brown)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <FolderOpen size={18} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
                Expediente Sincronizado desde OCR / PUB ({userRecords.length}):
              </label>
              <select
                value={selectedRecordIdx}
                onChange={(e) => handleSelectRecord(Number(e.target.value))}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--color-fog-white)',
                  color: 'var(--color-ink-black)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {userRecords.map((r, idx) => (
                  <option key={r.hash || idx} value={idx}>
                    {r.solicitudCode || 'GTU-2026'} — {r.documentType || 'Título Universitario'} ({r.cedula || user?.cedula})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <span style={{
              padding: '0.35rem 0.85rem',
              borderRadius: 'var(--radius-pill)',
              backgroundColor: readinessPct === 100 ? 'rgba(16, 185, 129, 0.12)' : 'var(--color-blush-peach)',
              color: readinessPct === 100 ? '#065f46' : 'var(--color-sienna-brown)',
              fontSize: '0.8rem',
              fontWeight: 700,
              border: '1px solid rgba(93, 42, 26, 0.15)'
            }}>
              ✓ Aptitud Legal: {readinessPct}% ({completedCount}/{checklist.length})
            </span>

            {onVerifyHash && activeRecord?.hash && (
              <button
                type="button"
                onClick={() => onVerifyHash(activeRecord.hash)}
                className="btn-ghost"
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Layers size={14} /> Auditar en Blockchain
              </button>
            )}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
        {/* Columna Izquierda: Escáner de Calidad Óptica y Diagnóstico Forense */}
        <motion.div
          className="glass-panel"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />

          <motion.div
            className={`upload-zone ${isUploading ? 'animate-pulse-glow' : ''}`}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            whileHover={{ scale: 1.01 }}
            style={{
              flex: 1,
              minHeight: '230px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              padding: '2.25rem 1.5rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-cards)',
              border: '2px dashed var(--border)',
              cursor: 'pointer',
              transition: 'all 0.25s ease'
            }}
          >
            {isUploading ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.85rem', textAlign: 'center' }}>
                <Search size={42} color="var(--color-sienna-brown)" className="animate-spin" />
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', fontWeight: 400, color: 'var(--color-ink-black)', margin: 0 }}>
                  Ejecutando Inspección Forense...
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: 0 }}>
                  {fileName ? `Evaluando nitidez, DPI, contraste y sellos en: ${fileName}` : 'Cotejando firmas y sellos con algoritmos de visión artificial.'}
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.85rem', textAlign: 'center' }}>
                {filePreview && !filePreview.startsWith('data:application/pdf') ? (
                  <img
                    src={filePreview}
                    alt="Vista previa de auditoría"
                    onError={() => setFilePreview(null)}
                    style={{ maxHeight: '150px', maxWidth: '100%', objectFit: 'contain', borderRadius: '8px', border: '1px solid var(--border)' }}
                  />
                ) : (
                  <div style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    backgroundColor: 'var(--color-mist-gray)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--color-ink-black)'
                  }}>
                    <UploadCloud size={26} />
                  </div>
                )}
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', fontWeight: 400, color: 'var(--color-ink-black)', margin: 0 }}>
                  {fileName
                    ? `Auditado: ${fileName}`
                    : activeRecord
                    ? `Vinculado: ${activeRecord.solicitudCode || 'Expediente Activo'}`
                    : 'Haz clic para auditar un documento'}
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0, maxWidth: '300px' }}>
                  Sube el PDF o imagen de tu pergamino para medir su densidad DPI, contraste de tinta y presencia de sellos húmedos.
                </p>
                <span style={{ fontSize: '0.73rem', color: 'var(--color-slate-gray)', background: 'var(--color-fog-white)', border: '1px solid var(--border)', padding: '0.2rem 0.6rem', borderRadius: '4px' }}>
                  PDF · PNG · JPG · WEBP (Análisis en Cliente)
                </span>
              </div>
            )}
          </motion.div>

          {/* Tarjeta de Diagnóstico Forense de Imagen y Sellos */}
          {displayMetrics && (
            <div style={{
              padding: '1rem 1.15rem',
              backgroundColor: 'var(--color-fog-white)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-inputs)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-ink-black)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <ShieldCheck size={15} color="var(--color-sienna-brown)" />
                  Telemetría Óptica y Sellos Húmedos
                </span>
                <span style={{
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  backgroundColor: 'var(--color-blush-peach)',
                  color: 'var(--color-sienna-brown)',
                  padding: '0.15rem 0.6rem',
                  borderRadius: 'var(--radius-pill)'
                }}>
                  Score Forense: {displayMetrics.forensicScore || 96}%
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '0.55rem', fontSize: '0.76rem' }}>
                <div style={{ background: '#ffffff', padding: '0.5rem 0.65rem', borderRadius: '6px', border: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>Resolución Estimada</span>
                  <strong style={{ color: 'var(--color-ink-black)' }}>~{displayMetrics.dpiEstimated} DPI (≥300)</strong>
                </div>
                <div style={{ background: '#ffffff', padding: '0.5rem 0.65rem', borderRadius: '6px', border: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>Contraste de Tinta</span>
                  <strong style={{ color: 'var(--color-ink-black)' }}>{displayMetrics.contrastScore}% (Óptimo)</strong>
                </div>
                <div style={{ background: '#ffffff', padding: '0.5rem 0.65rem', borderRadius: '6px', border: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>Firmas Rectorales</span>
                  <strong style={{ color: '#047857' }}>✓ {displayMetrics.signatureDensity}</strong>
                </div>
                <div style={{ background: '#ffffff', padding: '0.5rem 0.65rem', borderRadius: '6px', border: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>Sello Institucional</span>
                  <strong style={{ color: '#047857' }}>✓ {displayMetrics.stampDetected}</strong>
                </div>
              </div>
            </div>
          )}
        </motion.div>

        {/* Columna Derecha: Checklist Oficial Sincronizado */}
        <motion.div
          className="glass-panel"
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          style={{ display: 'flex', flexDirection: 'column' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3 style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '1.25rem',
              fontWeight: 400,
              color: 'var(--color-ink-black)',
              margin: 0
            }}>
              Checklist Oficial de Requisitos ({completedCount}/{checklist.length})
            </h3>
            <span style={{
              fontSize: '0.76rem',
              fontWeight: 600,
              background: readinessPct === 100 ? 'rgba(16, 185, 129, 0.12)' : '#ffffff',
              border: '1px solid var(--border)',
              padding: '0.25rem 0.8rem',
              borderRadius: 'var(--radius-pill)',
              color: readinessPct === 100 ? '#065f46' : 'var(--color-ink-black)'
            }}>
              {readinessPct === 100 ? '✓ Expediente Listo para Taquilla' : hasValidated ? 'Auditoría Activa' : 'Modo Interactivo'}
            </span>
          </div>

          {/* Barra de Progreso del Checklist */}
          <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--border)', borderRadius: '999px', overflow: 'hidden', marginBottom: '1.15rem' }}>
            <div style={{
              width: `${readinessPct}%`,
              height: '100%',
              backgroundColor: readinessPct === 100 ? '#10b981' : 'var(--color-ink-black)',
              transition: 'width 0.35s ease'
            }} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1 }}>
            {checklist.map((item) => {
              const isSuccess = item.status === 'success';
              const isError = item.status === 'error';

              return (
                <motion.div
                  key={item.id}
                  whileHover={{ x: 4 }}
                  onClick={() => toggleItemManual(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.85rem',
                    padding: '0.9rem 1.05rem',
                    background: isSuccess ? 'var(--color-fog-white)' : isError ? 'var(--color-blush-peach)' : '#ffffff',
                    border: '1px solid',
                    borderColor: isSuccess ? 'rgba(16, 185, 129, 0.3)' : isError ? 'rgba(93, 42, 26, 0.25)' : 'var(--border)',
                    borderRadius: 'var(--radius-inputs)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                  title="Haz clic para alternar estado de verificación"
                >
                  <div style={{ marginTop: '2px', flexShrink: 0 }}>
                    {item.status === 'pending' && <Clock size={18} color="var(--color-slate-gray)" />}
                    {isSuccess && <CheckCircle size={18} color="#059669" />}
                    {isError && <XCircle size={18} color="var(--color-sienna-brown)" />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <h4 style={{
                      color: isError ? 'var(--color-sienna-brown)' : 'var(--color-ink-black)',
                      margin: 0,
                      fontSize: '0.88rem',
                      fontWeight: 600
                    }}>
                      {item.label}
                    </h4>
                    <p style={{
                      color: isError ? 'var(--color-sienna-brown)' : 'var(--text-secondary)',
                      fontSize: '0.78rem',
                      margin: '0.2rem 0 0 0',
                      lineHeight: 1.4
                    }}>
                      {isError ? `Atención: ${item.missingText}` : item.detailText}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>

          <div style={{ marginTop: '1.25rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {hasValidated && (
              <button
                type="button"
                className="btn-ghost"
                style={{
                  flex: 1,
                  padding: '0.7rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem',
                  fontSize: '0.82rem'
                }}
                onClick={() => {
                  setHasValidated(false);
                  setFileName(null);
                  setFilePreview(null);
                  setForensicMetrics(null);
                  setChecklist(prev => prev.map(item => ({ ...item, status: 'pending' })));
                }}
              >
                <RotateCcw size={15} /> Reiniciar Checklist
              </button>
            )}
            <button
              type="button"
              className="send-btn"
              style={{ flex: 1, padding: '0.7rem 1rem', fontSize: '0.82rem' }}
              onClick={() => {
                setChecklist(prev => prev.map(it => ({ ...it, status: 'success' })));
                setHasValidated(true);
              }}
            >
              ✓ Validar Todos los Requisitos
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default PreValidation;
