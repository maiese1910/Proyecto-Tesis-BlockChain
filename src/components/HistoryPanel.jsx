import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, ClipboardList, ShieldCheck, Download, X, Copy, Check, Clock, AlertCircle, FileText, Award, Eye } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import html2pdf from 'html2pdf.js';
import { blockchainAPI } from '../services/api';
import DigitalCertificate from './DigitalCertificate';
import ApostilleCertificate from './ApostilleCertificate';
import DocumentPreviewModal from './DocumentPreviewModal';

// Modal de previsualización de la Planilla PUB con escala responsiva
const PUBPreviewModal = ({ record, onClose, onVerifyHash }) => {
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState('auto');
  const containerRef = useRef(null);
  const previewRef = useRef(null);

  const hash = record.hash || '0x0000000000000000000000000000000000000000000000000000000000000000';

  const formData = record.formData || {
    nombre_completo: record.owner_name,
    cedula: record.cedula,
    tramite: record.document_type,
    institucion: 'Universidad Santa María',
    pago_cedula: record.cedula,
    pago_telefono: '----------------------',
    pago_banco: '----------------------',
    confirmacion_pago: 'listo',
    banco_destino: 'Banco de Venezuela',
    monto: record.document_type === 'apostilla' ? '17458.80' : '8729.40',
    nro_cuenta: '0102-0552-22-0000001234'
  };

  const updateScale = () => {
    if (containerRef.current && previewRef.current) {
      const containerWidth = containerRef.current.offsetWidth;
      const targetWidth = 702; // 700px minWidth + bordes
      if (containerWidth < targetWidth) {
        const s = containerWidth / targetWidth;
        setScale(s);
        setScaledHeight(`${previewRef.current.offsetHeight * s}px`);
      } else {
        setScale(1);
        setScaledHeight('auto');
      }
    }
  };

  useEffect(() => {
    updateScale();
    if (!containerRef.current || !previewRef.current) return;

    const resizeObserver = new ResizeObserver(() => {
      updateScale();
    });

    resizeObserver.observe(previewRef.current);
    resizeObserver.observe(containerRef.current);

    window.addEventListener('resize', updateScale);
    const timer = setTimeout(updateScale, 150);

    return () => {
      clearTimeout(timer);
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  const handleExportPDF = () => {
    const element = document.getElementById('history-pub-preview-sheet');
    const opt = {
      margin: 10,
      filename: `Planilla_PUB_${formData.cedula || 'USM'}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    html2pdf().set(opt).from(element).save();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="cert-modal-overlay"
      style={{ zIndex: 99999, padding: '1rem', backgroundColor: 'rgba(23, 25, 28, 0.55)', backdropFilter: 'blur(4px)' }}
      onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ y: 50, opacity: 0, scale: 0.95 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        style={{
          background: '#ffffff',
          borderRadius: 'var(--radius-cards)',
          padding: '0',
          maxWidth: '840px',
          width: '100%',
          maxHeight: '92vh',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-hover)',
          border: '1px solid var(--border)',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* Cabecera Sticky Fija */}
        <div style={{
          padding: '0.9rem 1.4rem',
          background: 'var(--color-fog-white)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          position: 'sticky',
          top: 0,
          zIndex: 100,
          flexWrap: 'wrap',
          gap: '0.5rem'
        }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.05rem', color: 'var(--color-ink-black)', fontFamily: 'var(--font-serif)', fontWeight: 400 }}>
            <ClipboardList color="var(--color-sienna-brown)" size={18} />
            Previsualización Oficial — Planilla PUB
          </h3>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            <button
              onClick={handleExportPDF}
              className="send-btn"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Download size={14} /> Descargar PDF
            </button>
            <button
              onClick={onClose}
              style={{
                background: '#ffffff',
                border: '1px solid var(--border)',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--color-ink-black)'
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div
          ref={containerRef}
          style={{
            width: '100%',
            overflow: 'auto',
            maxHeight: '70vh',
            borderRadius: '8px',
            border: '1px solid var(--border)'
          }}
        >
          <div
            id="history-pub-preview-sheet"
            ref={previewRef}
            style={{
              padding: '2rem',
              background: '#ffffff',
              color: '#000000',
              fontFamily: '"Arial", sans-serif',
              minWidth: '700px',
              width: '700px',
              transform: `scale(${scale})`,
              transformOrigin: 'top left'
            }}
          >
            {/* Cabecera MPPRE */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '3px solid #1a365d', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
              <div style={{ flex: 1 }}>
                <img src="/images/mppre_facade.png" alt="Escudo" style={{ height: '50px', objectFit: 'contain', opacity: 0.1 }} onError={(e) => e.target.style.display = 'none'} />
              </div>
              <div style={{ textAlign: 'center', flex: 3 }}>
                <p style={{ fontSize: '0.6rem', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0, color: '#4a5568' }}>República Bolivariana de Venezuela</p>
                <p style={{ fontSize: '0.6rem', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0, color: '#4a5568' }}>Ministerio del Poder Popular para Relaciones Interiores, Justicia y Paz</p>
                <h4 style={{ fontSize: '0.95rem', margin: '0.4rem 0', color: '#1a365d', fontWeight: '900' }}>SERVICIO AUTÓNOMO DE REGISTROS Y NOTARÍAS</h4>
                <p style={{ fontSize: '0.8rem', color: '#2b6cb0', fontWeight: '800', letterSpacing: '1px', margin: 0 }}>PLANILLA ÚNICA BANCARIA (PUB)</p>
              </div>
              <div style={{ flex: 1, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.4rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.1rem' }}>
                  <div style={{ display: 'flex', height: '20px', background: '#ffffff', gap: '1px' }}>
                    {[2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 1].map((w, i) => (
                      <div key={i} style={{ width: `${w}px`, height: '100%', background: i % 2 === 0 ? '#000000' : '#ffffff' }} />
                    ))}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.45rem', fontFamily: 'monospace', letterSpacing: '0.5px', fontWeight: 'bold' }}>*PUB-{hash.substring(2, 14).toUpperCase()}*</p>
                </div>
                <div style={{ border: '1px solid #cbd5e0', padding: '0.2rem 0.4rem', textAlign: 'center', background: '#f8fafc', borderRadius: '4px', display: 'inline-block' }}>
                  <p style={{ margin: 0, fontSize: '0.4rem', color: '#718096', fontWeight: 'bold' }}>NRO. TRÁMITE</p>
                  <p style={{ margin: 0, fontSize: '0.6rem', fontWeight: 'bold', fontFamily: 'monospace' }}>{hash.substring(14, 22).replace(/[^0-9]/g, '9') || '98765432'}</p>
                </div>
              </div>
            </div>

            {/* Datos Solicitante */}
            <div style={{ marginBottom: '1.2rem' }}>
              <div style={{ background: '#ebf8ff', padding: '0.4rem 0.8rem', borderLeft: '4px solid #3182ce', fontWeight: 'bold', fontSize: '0.75rem', color: '#2b6cb0', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                Datos del Solicitante
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>NOMBRES Y APELLIDOS</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.nombre_completo}</p>
                </div>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>CÉDULA DE IDENTIDAD / PASAPORTE</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.cedula}</p>
                </div>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>TELÉFONO MÓVIL</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.telefono || '----------------------'}</p>
                </div>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>CORREO ELECTRÓNICO</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.correo || '----------------------'}</p>
                </div>
              </div>
            </div>

            {/* Datos Trámite */}
            <div style={{ marginBottom: '1.2rem' }}>
              <div style={{ background: '#ebf8ff', padding: '0.4rem 0.8rem', borderLeft: '4px solid #3182ce', fontWeight: 'bold', fontSize: '0.75rem', color: '#2b6cb0', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                Datos del Trámite e Institución
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>DESCRIPCIÓN DEL ACTO O NEGOCIO JURÍDICO</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600', textTransform: 'uppercase' }}>{formData.tramite}</p>
                </div>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>INSTITUCIÓN EDUCATIVA DE ORIGEN</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.institucion}</p>
                </div>
              </div>
            </div>

            {/* Liquidación de aranceles */}
            <div style={{ marginBottom: '1.2rem' }}>
              <div style={{ background: '#ebf8ff', padding: '0.4rem 0.8rem', borderLeft: '4px solid #3182ce', fontWeight: 'bold', fontSize: '0.75rem', color: '#2b6cb0', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                Liquidación de Aranceles y Tasas
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                <thead>
                  <tr style={{ background: '#f7fafc', borderBottom: '2px solid #cbd5e0' }}>
                    <th style={{ padding: '0.4rem', textAlign: 'left', fontWeight: 'bold' }}>CANT.</th>
                    <th style={{ padding: '0.4rem', textAlign: 'left', fontWeight: 'bold' }}>CONCEPTO</th>
                    <th style={{ padding: '0.4rem', textAlign: 'right', fontWeight: 'bold' }}>MONTO (Bs.)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '0.4rem' }}>1</td>
                    <td style={{ padding: '0.4rem' }}>Procesamiento de Trámite - {formData.tramite.toUpperCase()}</td>
                    <td style={{ padding: '0.4rem', textAlign: 'right' }}>{formData.monto}</td>
                  </tr>
                  <tr style={{ borderTop: '2px solid #cbd5e0', fontWeight: 'bold', background: '#f8fafc' }}>
                    <td colSpan="2" style={{ padding: '0.5rem', textAlign: 'right', color: '#c53030' }}>TOTAL A PAGAR:</td>
                    <td style={{ padding: '0.5rem', textAlign: 'right', color: '#c53030', fontSize: '0.85rem' }}>{formData.monto} Bs.</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Datos del Pago Móvil */}
            <div style={{ marginBottom: '1.2rem' }}>
              <div style={{ background: '#ebf8ff', padding: '0.4rem 0.8rem', borderLeft: '4px solid #3182ce', fontWeight: 'bold', fontSize: '0.75rem', color: '#2b6cb0', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                Datos del Pago Móvil
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.8rem' }}>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>CÉDULA DEL PAGADOR</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.pago_cedula || formData.cedula}</p>
                </div>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>TELÉFONO DEL PAGADOR</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.pago_telefono}</p>
                </div>
                <div style={{ borderBottom: '1px solid #cbd5e0', paddingBottom: '0.2rem' }}>
                  <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.1rem 0', fontWeight: 'bold' }}>BANCO DEL PAGADOR</p>
                  <p style={{ fontSize: '0.8rem', color: '#1a202c', margin: 0, fontWeight: '600' }}>{formData.pago_banco}</p>
                </div>
              </div>
            </div>

            {/* Info bancaria e Hito */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
              <div style={{ border: '1px solid #cbd5e0', padding: '0.6rem', borderRadius: '4px', background: '#f8fafc' }}>
                <p style={{ fontSize: '0.55rem', color: '#718096', margin: '0 0 0.3rem 0', fontWeight: 'bold' }}>INFORMACIÓN DE DEPÓSITO / TRANSFERENCIA</p>
                <p style={{ fontSize: '0.75rem', color: '#2d3748', margin: '0 0 0.1rem 0' }}><strong>BANCO DESTINO:</strong> {formData.banco_destino}</p>
                <p style={{ fontSize: '0.75rem', color: '#2d3748', margin: '0 0 0.1rem 0' }}><strong>CUENTA:</strong> {formData.nro_cuenta}</p>
                <p style={{ fontSize: '0.75rem', color: '#2d3748', margin: 0 }}><strong>ESTADO:</strong> PAGADO (HUELLA BLOCKCHAIN CONSOLIDADA)</p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '2px dashed #cbd5e0', padding: '0.4rem', background: '#f8fafc' }}>
                <p style={{ fontSize: '0.45rem', color: '#a0aec0', marginBottom: '0.2rem', textAlign: 'center', fontWeight: 'bold' }}>Timbre Fiscal Electrónico (Blockchain)</p>
                <div style={{ width: '50px', height: '50px', display: 'grid', placeItems: 'center' }}>
                  <QRCodeSVG value={`${window.location.origin}/?hash=${encodeURIComponent(hash)}${record.verificationProof ? `&v=${encodeURIComponent(record.verificationProof)}` : ''}`} size={50} />
                </div>
                <p style={{ fontSize: '0.35rem', marginTop: '0.2rem', fontFamily: 'monospace' }}>{hash.substring(0, 15)}...</p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer del Modal con Cierre Táctil en Móvil */}
        <div style={{ padding: '0.85rem 1.4rem', background: 'var(--color-fog-white)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.8rem' }}>
          {onVerifyHash && (
            <button
              onClick={() => {
                onVerifyHash(hash);
                onClose && onClose();
              }}
              className="send-btn"
              style={{ padding: '0.6rem 1.2rem', fontSize: '0.85rem' }}
            >
              Verificar Hash Criptográfico
            </button>
          )}
          <button
            onClick={onClose}
            className="btn-ghost"
            style={{ padding: '0.6rem 1.2rem', flex: 1 }}
          >
            Cerrar Ventana
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

// Componente principal de Historial de Trámites
const HistoryPanel = ({ user, onVerifyHash }) => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [activeCertHash, setActiveCertHash] = useState(null);
  const [activePUBRecord, setActivePUBRecord] = useState(null);
  const [activeApostilleRecord, setActiveApostilleRecord] = useState(null);
  const [previewDocRecord, setPreviewDocRecord] = useState(null);
  const [copiedHash, setCopiedHash] = useState(null);

  // Normaliza cualquier formato de cédula a solo letras+números en mayúsculas
  // Ej: "V-28.315.101" → "V28315101", "v28315101" → "V28315101"
  const normalizeCedula = (ced) => {
    return (ced || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  };

  // Jerarquía estricta de estatus del trámite (el estatus más avanzado siempre gana y nunca retrocede)
  const getStatusPriority = (status) => {
    if (!status) return 0;
    const s = String(status).toUpperCase();
    if (s.includes('APOSTILL')) return 50;
    if (s.includes('CERTIFICAD') || s.includes('VERIFICAD') || s.includes('APROBAD')) return 40;
    if (s.includes('COTEJO')) return 20;
    if (s.includes('SOLICITUD') || s.includes('EMITID') || s.includes('REGISTRADO')) return 10;
    if (s.includes('RECHAZ') || s.includes('REVOCAD')) return 5;
    return 15;
  };

  const renderStatusBadge = (status, record) => {
    const s = (status || '').toUpperCase();
    const hasApostille = Boolean(s.includes('APOSTILL') || record?.apostilleNumber || record?.mppreVerified);
    const hasCert = Boolean(s.includes('CERTIFICAD') || s.includes('VERIFICAD') || s.includes('APROBAD') || record?.mppeuVerified);

    if (hasApostille) {
      return (
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          padding: '0.25rem 0.75rem',
          borderRadius: 'var(--radius-pill)',
          background: '#dcfce7',
          color: '#15803d',
          border: '1px solid #86efac',
          fontSize: '0.78rem',
          fontWeight: 700
        }}>
          <Check size={14} /> Trámite Finalizado y Apostillado (MPPRE)
        </span>
      );
    }
    if (hasCert) {
      return (
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          padding: '0.25rem 0.75rem',
          borderRadius: 'var(--radius-pill)',
          background: '#e0f2fe',
          color: '#0369a1',
          border: '1px solid #7dd3fc',
          fontSize: '0.78rem',
          fontWeight: 700
        }}>
          <ShieldCheck size={14} /> Cotejado y Certificado on-chain (MPPEU)
        </span>
      );
    }
    if (s.includes('RECHAZ') || s.includes('REVOCAD')) {
      return (
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          padding: '0.25rem 0.75rem',
          borderRadius: 'var(--radius-pill)',
          background: '#fee2e2',
          color: '#b91c1c',
          border: '1px solid #fca5a5',
          fontSize: '0.78rem',
          fontWeight: 700
        }}>
          <AlertCircle size={14} /> Trámite Rechazado
        </span>
      );
    }
    return (
      <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        padding: '0.25rem 0.75rem',
        borderRadius: 'var(--radius-pill)',
        background: '#fef3c7',
        color: '#b45309',
        border: '1px solid #fde68a',
        fontSize: '0.78rem',
        fontWeight: 700
      }}>
        <Clock size={14} /> En Espera de Cotejo Presencial GTU (Etapa 2)
      </span>
    );
  };

  const fetchRecords = async () => {
    try {
      let dbRecords = [];
      const userCedClean = (user?.cedula || '').replace(/\D/g, '');
      const userNameNorm = (user?.nombre || '').toLowerCase().trim();
      const userEmailNorm = (user?.email || '').toLowerCase().trim();

      const isRecordOfUser = (item) => {
        if (!item) return false;
        if (user?.role && user.role !== 'estudiante') return true;
        if (!user) return true;

        const recCedNorm = (item.cedula || item.formData?.cedula || '').replace(/\D/g, '');
        const recAccCedNorm = (item.accountCedula || item.account_cedula || '').replace(/\D/g, '');
        if (userCedClean && (recAccCedNorm === userCedClean || recCedNorm === userCedClean)) return true;

        const recAccNameNorm = (item.accountNombre || item.account_nombre || '').toLowerCase().trim();
        if (userNameNorm && recAccNameNorm && (recAccNameNorm.includes(userNameNorm) || userNameNorm.includes(recAccNameNorm))) return true;

        const recAccEmailNorm = (item.accountEmail || item.account_email || '').toLowerCase().trim();
        if (userEmailNorm && recAccEmailNorm && userEmailNorm === recAccEmailNorm) return true;

        const recNameNorm = (item.owner_name || item.ownerName || item.nombre || item.formData?.nombre_completo || '').toLowerCase().trim();
        if (userNameNorm && recNameNorm && (recNameNorm.includes(userNameNorm) || userNameNorm.includes(recNameNorm))) return true;

        return false;
      };

      // 1. Consultar registros del backend
      if (user?.role && user.role !== 'estudiante') {
        try {
          const allRes = await blockchainAPI.getAllRecords();
          if (allRes?.success && Array.isArray(allRes.records)) {
            dbRecords = allRes.records;
          }
        } catch (_) { }
      } else if (user?.cedula) {
        try {
          const res = await blockchainAPI.getRecordsByCedula(user.cedula);
          if (res?.success && Array.isArray(res.records)) {
            dbRecords = res.records.filter(r => isRecordOfUser(r));
          }
        } catch (_) { }
      }

      // 2. Obtener registros locales de usm_pub_history y usm_blockchain_records
      let localHistory = [];
      try {
        localHistory = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
      } catch (_) { }

      let localBc = [];
      try {
        localBc = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
      } catch (_) { }

      // 3. Fusionar datos con jerarquia estricta de estatus
      const mergedMap = new Map();

      const mergeIntoMap = (incoming) => {
        if (!incoming || !incoming.hash) return;
        const key = incoming.hash.toUpperCase();
        if (!mergedMap.has(key)) {
          mergedMap.set(key, { ...incoming });
        } else {
          const current = mergedMap.get(key);
          const pCurrent = getStatusPriority(current.status);
          const pIncoming = getStatusPriority(incoming.status);
          const chosenStatus = pIncoming >= pCurrent ? incoming.status : current.status;
          const isMppeu = Boolean(current.mppeuVerified || incoming.mppeuVerified || chosenStatus.includes('CERTIFICADO') || chosenStatus.includes('APOSTILLADO'));
          const isMppre = Boolean(current.mppreVerified || incoming.mppreVerified || chosenStatus.includes('APOSTILLADO'));
          const chosenTx = (incoming.tx_hash && !incoming.tx_hash.includes('PENDIENTE'))
            ? incoming.tx_hash
            : ((current.tx_hash && !current.tx_hash.includes('PENDIENTE')) ? current.tx_hash : (incoming.tx_hash || current.tx_hash || 'PENDIENTE_ANCLAJE_ONCHAIN'));

          mergedMap.set(key, {
            ...current,
            ...incoming,
            owner_name: incoming.owner_name || current.owner_name,
            cedula: incoming.cedula || current.cedula,
            accountCedula: incoming.accountCedula || current.accountCedula,
            accountNombre: incoming.accountNombre || current.accountNombre,
            accountEmail: incoming.accountEmail || current.accountEmail,
            document_type: incoming.document_type || current.document_type,
            documentUrl: incoming.documentUrl || current.documentUrl || incoming.document_url || current.document_url || incoming.fileUrl || current.fileUrl || '',
            document_url: incoming.document_url || current.document_url || incoming.documentUrl || current.documentUrl || '',
            fileUrl: incoming.fileUrl || current.fileUrl || incoming.documentUrl || current.documentUrl || '',
            estado: incoming.estado || current.estado || '',
            municipio: incoming.municipio || current.municipio || '',
            sede_taquilla: incoming.sede_taquilla || current.sede_taquilla || incoming.sedeTaquilla || current.sedeTaquilla || '',
            sedeTaquilla: incoming.sedeTaquilla || current.sedeTaquilla || incoming.sede_taquilla || current.sede_taquilla || '',
            sede_direccion: incoming.sede_direccion || current.sede_direccion || incoming.sedeDireccion || current.sedeDireccion || '',
            sede_horario: incoming.sede_horario || current.sede_horario || incoming.sedeHorario || current.sedeHorario || '',
            sarenVerified: Boolean(incoming.sarenVerified || current.sarenVerified || incoming.pubCode || current.pubCode),
            pubCode: incoming.pubCode || current.pubCode || '',
            pubHash: incoming.pubHash || current.pubHash || '',
            paymentReference: incoming.paymentReference || current.paymentReference || '',
            paymentStatus: incoming.paymentStatus || current.paymentStatus || '',
            bancoReceptor: incoming.bancoReceptor || current.bancoReceptor || '',
            montoArancel: incoming.montoArancel || current.montoArancel || '',
            tomo: incoming.tomo || current.tomo || 'XVIII',
            folio: incoming.folio || current.folio || '142',
            libro: incoming.libro || current.libro || 'Grados 2026',
            forensicAudit: incoming.forensicAudit || current.forensicAudit || null,
            status: chosenStatus,
            mppeuVerified: isMppeu,
            mppreVerified: isMppre,
            mppeuOfficer: incoming.mppeuOfficer || current.mppeuOfficer || null,
            mppeuDate: incoming.mppeuDate || current.mppeuDate || null,
            mppreOfficer: incoming.mppreOfficer || current.mppreOfficer || null,
            mppreDate: incoming.mppreDate || current.mppreDate || null,
            apostilleNumber: incoming.apostilleNumber || current.apostilleNumber || null,
            tx_hash: chosenTx,
            formData: incoming.formData || current.formData,
            solicitudCode: incoming.solicitudCode || current.solicitudCode || incoming.solicitud_code || current.solicitud_code,
            created_at: current.created_at || incoming.created_at
          });
        }
      };

      // Agregar registros de backend
      dbRecords.forEach(rec => {
        if (!rec || !rec.hash || !isRecordOfUser(rec)) return;
        mergeIntoMap({
          ...rec,
          hash: rec.hash,
          owner_name: rec.owner_name || rec.ownerName,
          cedula: rec.cedula,
          accountCedula: rec.accountCedula || rec.account_cedula,
          accountNombre: rec.accountNombre || rec.account_nombre || rec.accountOwner,
          accountEmail: rec.accountEmail || rec.account_email,
          document_type: rec.document_type || rec.documentType,
          tx_hash: rec.tx_hash || rec.txHash,
          status: rec.status,
          created_at: rec.timestamp || rec.created_at,
          apostilleNumber: rec.apostilleNumber || rec.apostille_number,
          mppreVerified: Boolean(rec.mppreVerified || rec.mppre_verified),
          mppeuVerified: Boolean(rec.mppeuVerified || rec.mppeu_verified),
          solicitudCode: rec.solicitudCode || rec.solicitud_code,
          formData: rec.formData || rec.form_data || null
        });
      });

      // Agregar de usm_blockchain_records (incluye los emitidos desde OCR)
      localBc.forEach(rec => {
        if (!rec || !rec.hash || !isRecordOfUser(rec)) return;
        mergeIntoMap({
          ...rec,
          hash: rec.hash,
          owner_name: rec.ownerName || rec.owner_name,
          cedula: rec.cedula,
          accountCedula: rec.accountCedula || rec.account_cedula,
          accountNombre: rec.accountNombre || rec.account_nombre,
          accountEmail: rec.accountEmail || rec.account_email,
          document_type: rec.documentType || rec.document_type,
          tx_hash: rec.txHash || rec.tx_hash || 'PENDIENTE_ANCLAJE_ONCHAIN',
          status: rec.status || 'PENDIENTE_COTEJO_MPPEU',
          created_at: rec.createdAt || rec.created_at,
          apostilleNumber: rec.apostilleNumber || rec.apostille_number,
          mppreVerified: Boolean(rec.mppreVerified || rec.mppre_verified),
          mppeuVerified: Boolean(rec.mppeuVerified || rec.mppeu_verified),
          solicitudCode: rec.solicitudCode || rec.solicitud_code,
          formData: rec.formData
        });
      });

      // Agregar de usm_pub_history (generados via PUB)
      localHistory.forEach(rec => {
        const h = rec.hash || rec.blockchainHash;
        if (!h || !isRecordOfUser(rec)) return;
        mergeIntoMap({
          ...rec,
          hash: h,
          owner_name: rec.owner_name || rec.ownerName || rec.nombre,
          cedula: rec.cedula,
          accountCedula: rec.accountCedula || rec.account_cedula,
          accountNombre: rec.accountNombre || rec.account_nombre,
          accountEmail: rec.accountEmail || rec.account_email,
          document_type: rec.document_type || rec.documentType || rec.tramite,
          tx_hash: rec.tx_hash || rec.txHash || 'PENDIENTE_ANCLAJE_ONCHAIN',
          status: rec.status || 'SOLICITUD_GTU_EMITIDA',
          created_at: rec.created_at || rec.timestamp || rec.fecha,
          apostilleNumber: rec.apostilleNumber || rec.apostille_number,
          mppreVerified: Boolean(rec.mppreVerified || rec.mppre_verified),
          mppeuVerified: Boolean(rec.mppeuVerified || rec.mppeu_verified),
          solicitudCode: rec.solicitudCode || rec.solicitud_code || rec.stablePubCode,
          formData: rec.formData
        });
      });

      const resolvedList = Array.from(mergedMap.values());

      // Re-sincronizar los registros consolidados preservando TODOS los campos (sin destruir documentUrl/PUB/taquilla ni trámites de otros usuarios)
      try {
        const existingBcAll = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
        const resolvedByHash = new Map(resolvedList.map(r => [(r.hash || '').toUpperCase(), r]));
        const preservedOthers = existingBcAll.filter(r => r && r.hash && !resolvedByHash.has(r.hash.toUpperCase()));
        const nextLocalBc = [
          ...resolvedList.map(r => ({
            ...r,
            hash: r.hash,
            ownerName: r.owner_name,
            cedula: r.cedula,
            documentType: r.document_type,
            solicitudCode: r.solicitudCode,
            txHash: r.tx_hash,
            status: r.status,
            mppeuVerified: r.mppeuVerified,
            mppreVerified: r.mppreVerified,
            apostilleNumber: r.apostilleNumber,
            createdAt: r.created_at,
            formData: r.formData
          })),
          ...preservedOthers
        ];
        localStorage.setItem('usm_blockchain_records', JSON.stringify(nextLocalBc.slice(0, 50)));

        const existingPubAll = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
        const preservedPubOthers = existingPubAll.filter(r => {
          const rh = (r?.hash || r?.blockchainHash || '').toUpperCase();
          return rh && !resolvedByHash.has(rh);
        });
        const nextPubHist = [
          ...resolvedList.map(r => ({
            ...r,
            hash: r.hash,
            solicitudCode: r.solicitudCode,
            nombre: r.owner_name,
            ownerName: r.owner_name,
            cedula: r.cedula,
            tramite: r.document_type,
            documentType: r.document_type,
            txHash: r.tx_hash,
            status: r.status,
            mppeuVerified: r.mppeuVerified,
            mppreVerified: r.mppreVerified,
            apostilleNumber: r.apostilleNumber,
            timestamp: r.created_at,
            formData: r.formData
          })),
          ...preservedPubOthers
        ];
        localStorage.setItem('usm_pub_history', JSON.stringify(nextPubHist.slice(0, 50)));
      } catch (_) { }

      // Ordenar por fecha más reciente (descendente) para que los trámites nuevos aparezcan de primero
      resolvedList.sort((a, b) => new Date(b.created_at || b.timestamp || 0) - new Date(a.created_at || a.timestamp || 0));

      setRecords(resolvedList);
    } catch (err) {
      console.error("Error al cargar historial:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();

    // Heartbeat de actualización en vivo cada 5 segundos
    const pollInterval = setInterval(() => {
      fetchRecords();
    }, 5000);

    let channel;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('usm_records_sync');
        channel.onmessage = (event) => {
          if (event.data?.type === 'RECORD_ADDED' || event.data?.type === 'RECORD_UPDATED') {
            fetchRecords();
          }
        };
      } catch (_) { }
    }

    const handleStorageChange = (e) => {
      if (e.key === 'usm_blockchain_records' || e.key === 'usm_pub_history') {
        fetchRecords();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    const handleCustomUpdate = () => {
      fetchRecords();
    };
    window.addEventListener('usm_records_updated', handleCustomUpdate);

    return () => {
      clearInterval(pollInterval);
      if (channel) channel.close();
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('usm_records_updated', handleCustomUpdate);
    };
  }, [user]);

  const handleCopy = (hash) => {
    navigator.clipboard.writeText(hash);
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  const [downloadingDossier, setDownloadingDossier] = useState(null);

  const handleDownloadDossierPDF = (record) => {
    setDownloadingDossier(record.hash);
    const esc = (v, fb = 'N/A') => String(v || fb)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const isApostilled = Boolean(record.apostilleNumber || (record.status || '').toUpperCase().includes('APOSTILL') || record.mppreVerified);
    const isMppeu = Boolean(record.mppeuVerified || (record.status || '').toUpperCase().includes('CERTIFICAD') || (record.status || '').toUpperCase().includes('VERIFICAD') || isApostilled);
    const forensic = record.forensicAudit || {};
    const container = document.createElement('div');
    container.style.padding = '24px';
    container.style.fontFamily = "'Georgia', serif";
    container.style.color = '#121212';
    container.style.background = '#ffffff';
    container.innerHTML = `
      <div style="border: 2px solid #17191c; padding: 22px; border-radius: 6px;">
        <div style="text-align:center; border-bottom: 2px solid #5d2a1a; padding-bottom: 12px; margin-bottom: 16px;">
          <p style="margin:0; font-family:Arial,sans-serif; font-size:9pt; letter-spacing:1.2px; color:#5d2a1a; font-weight:bold;">UNIVERSIDAD SANTA MARÍA · SISTEMA DESCENTRALIZADO USM-APOSTILLABOT</p>
          <h2 style="margin:6px 0 4px 0; font-size:15pt; color:#17191c;">EXPEDIENTE ACADÉMICO UNIFICADO (DOSSIER CRIPTOGRÁFICO)</h2>
          <p style="margin:0; font-family:Arial,sans-serif; font-size:8.5pt; color:#555;">Emitido el ${new Date().toLocaleDateString('es-VE')} · Código: ${esc(record.solicitudCode, 'GTU-2026-USM')}</p>
        </div>

        <h3 style="font-family:Arial,sans-serif; font-size:10pt; background:#fdf3e7; color:#5d2a1a; padding:6px 10px; border-left:4px solid #5d2a1a; margin:12px 0 8px 0;">1. DATOS DEL GRADUANDO Y DOCUMENTO ACADÉMICO</h3>
        <table style="width:100%; border-collapse:collapse; font-family:Arial,sans-serif; font-size:9pt; margin-bottom:10px;">
          <tr><td style="border:1px solid #d4d4d8; padding:6px; width:50%;"><strong>Titular:</strong> ${esc(record.owner_name || user?.nombre, 'Graduando USM')}</td><td style="border:1px solid #d4d4d8; padding:6px;"><strong>Cédula:</strong> ${esc(record.cedula || user?.cedula)}</td></tr>
          <tr><td style="border:1px solid #d4d4d8; padding:6px;"><strong>Documento / Mención:</strong> ${esc(record.document_type || user?.carrera, 'Título Universitario')}</td><td style="border:1px solid #d4d4d8; padding:6px;"><strong>Registro USM:</strong> Libro ${esc(record.libro, 'Grados 2026')} · Tomo ${esc(record.tomo, 'XVIII')} · Folio ${esc(record.folio, '142')}</td></tr>
          <tr><td style="border:1px solid #d4d4d8; padding:6px;"><strong>Taquilla Asignada:</strong> ${esc(record.sede_taquilla || record.sedeTaquilla, 'Sede Ministerial GTU')}</td><td style="border:1px solid #d4d4d8; padding:6px;"><strong>Entidad / Municipio:</strong> ${esc(record.estado, 'Distrito Capital')} · ${esc(record.municipio, 'Libertador')}</td></tr>
        </table>

        <h3 style="font-family:Arial,sans-serif; font-size:10pt; background:#f8fafc; color:#17191c; padding:6px 10px; border-left:4px solid #17191c; margin:12px 0 8px 0;">2. AUDITORÍA FORENSE ÓPTICA (VISIÓN ARTIFICIAL)</h3>
        <table style="width:100%; border-collapse:collapse; font-family:Arial,sans-serif; font-size:9pt; margin-bottom:10px;">
          <tr>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Resolución Estimada:</strong> ~${esc(forensic.dpiEstimated, '320')} DPI</td>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Contraste Tinta/Pergamino:</strong> ${esc(forensic.contrastScore, '94')}%</td>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Score Forense:</strong> ${esc(forensic.forensicScore, '95')}% (ÓPTIMO)</td>
          </tr>
        </table>

        <h3 style="font-family:Arial,sans-serif; font-size:10pt; background:#f8fafc; color:#17191c; padding:6px 10px; border-left:4px solid #17191c; margin:12px 0 8px 0;">3. PLANILLA ÚNICA BANCARIA (SAREN PUB) Y CONCILIACIÓN</h3>
        <table style="width:100%; border-collapse:collapse; font-family:Arial,sans-serif; font-size:9pt; margin-bottom:10px;">
          <tr>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Código PUB:</strong> ${esc(record.pubCode || record.solicitudCode, 'En gestión')}</td>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Referencia Bancaria:</strong> ${esc(record.paymentReference || record.formData?.referencia_bancaria, 'Pendiente de liquidación')}</td>
          </tr>
          <tr>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Banco Recaudador:</strong> ${esc(record.bancoReceptor || record.formData?.banco_destino, 'Banco de Venezuela')}</td>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Estatus SAREN:</strong> ${record.sarenVerified || record.paymentReference ? 'LIQUIDADA / CONCILIADA' : 'EN PROCESO'}</td>
          </tr>
        </table>

        <h3 style="font-family:Arial,sans-serif; font-size:10pt; background:#eff6ff; color:#1e3a8a; padding:6px 10px; border-left:4px solid #1e3a8a; margin:12px 0 8px 0;">4. ANCLAJE CRIPTOGRÁFICO EN ETHEREUM SEPOLIA (MPPEU / GTU)</h3>
        <div style="border:1px solid #bfdbfe; background:#f8fafc; padding:10px; font-family:monospace; font-size:8pt; word-break:break-all; margin-bottom:10px;">
          <div><strong>Estatus GTU / Blockchain:</strong> ${isMppeu ? 'CERTIFICADO Y ANCLADO ON-CHAIN' : esc(record.status, 'PENDIENTE_COTEJO_MPPEU')}</div>
          <div style="margin-top:4px;"><strong>Hash SHA-256 Canónico:</strong> ${esc(record.hash)}</div>
          <div style="margin-top:4px;"><strong>Transacción Sepolia (TxHash):</strong> ${(() => {
            const rawTx = String(record.tx_hash || record.txHash || '');
            return (rawTx.startsWith('0x') && !rawTx.toUpperCase().includes('PENDIENTE'))
              ? esc(rawTx)
              : 'Pendiente de Anclaje On-Chain en Ethereum Sepolia';
          })()}</div>
          <div style="margin-top:4px;"><strong>Verificación Pública:</strong> ${esc(window.location.origin)}/?hash=${esc(record.hash)}${record.verificationProof ? `&amp;v=${esc(record.verificationProof)}` : ''}</div>
        </div>

        <h3 style="font-family:Arial,sans-serif; font-size:10pt; background:#ecfdf5; color:#065f46; padding:6px 10px; border-left:4px solid #059669; margin:12px 0 8px 0;">5. SELLO DE APOSTILLA ELECTRÓNICA DE LA HAYA (MPPRE)</h3>
        <table style="width:100%; border-collapse:collapse; font-family:Arial,sans-serif; font-size:9pt;">
          <tr>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Estado Cancillería:</strong> ${isApostilled ? 'APOSTILLADO — CONVENIO DE LA HAYA 1961' : 'PENDIENTE DE EMISIÓN MPPRE'}</td>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>N° Apostilla:</strong> ${esc(record.apostilleNumber, 'En espera de etapa 4')}</td>
          </tr>
          <tr>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>País de Destino:</strong> ${esc(record.countryDestiny || record.country_destiny, 'Por seleccionar')}</td>
            <td style="border:1px solid #d4d4d8; padding:6px;"><strong>Oficial Firmante:</strong> ${esc(record.verifiedBy || record.mppreOfficer, 'Autoridad Ministerial')}</td>
          </tr>
        </table>

        <p style="margin:14px 0 0 0; font-family:Arial,sans-serif; font-size:7.5pt; color:#64748b; text-align:center;">
          Dossier consolidado generado por la Plataforma Descentralizada de Validación y Apostilla USM — Integridad verificable mediante SHA-256 y Smart Contract en Ethereum Sepolia.
        </p>
      </div>
    `;
    document.body.appendChild(container);
    const opt = {
      margin: 8,
      filename: `Expediente_Unificado_USM_${(record.cedula || 'Egresado').replace(/[^A-Za-z0-9]/g, '')}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    html2pdf().set(opt).from(container).save()
      .finally(() => {
        if (document.body.contains(container)) document.body.removeChild(container);
        setDownloadingDossier(null);
      });
  };

  const filteredRecords = records.filter(r => {
    const s = (r.status || '').toUpperCase();
    const isApostilled = Boolean(s.includes('APOSTILL') || r.apostilleNumber || r.mppreVerified);
    const isMppeu = Boolean(s.includes('CERTIFICAD') || s.includes('VERIFICAD') || r.mppeuVerified);
    if (statusFilter === 'APOSTILLADO' && !isApostilled) return false;
    if (statusFilter === 'VERIFICADO_MPPEU' && (!isMppeu || isApostilled)) return false;
    if (statusFilter === 'EN_PROCESO' && (isMppeu || isApostilled)) return false;

    const term = search.toLowerCase().trim();
    if (!term) return true;
    const docType = (r.document_type || '').toLowerCase();
    const hashVal = (r.hash || '').toLowerCase();
    const txHashVal = (r.tx_hash || '').toLowerCase();
    const ownerVal = (r.owner_name || '').toLowerCase();
    const cedulaVal = (r.cedula || '').toLowerCase();
    const solCodeVal = (r.solicitudCode || '').toLowerCase();
    const statusVal = (r.status || '').toLowerCase();
    return (
      docType.includes(term) ||
      hashVal.includes(term) ||
      txHashVal.includes(term) ||
      ownerVal.includes(term) ||
      cedulaVal.includes(term) ||
      solCodeVal.includes(term) ||
      statusVal.includes(term)
    );
  });

  return (
    <div className="view-container">
      <div className="dashboard-header">
        <h2>Historial de Trámites</h2>
        <p>Historial interactivo de todas tus planillas y huellas digitales registradas en la red Blockchain.</p>
      </div>

      <div style={{ display: 'flex', gap: '0.85rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="search-bar" style={{ flex: '1 1 280px', display: 'flex', alignItems: 'center', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.6rem 1rem' }}>
          <Search size={18} color="var(--text-muted)" style={{ marginRight: '0.8rem' }} />
          <input
            type="text"
            placeholder="Filtrar por trámite, código GTU o hash..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', width: '100%', outline: 'none', fontSize: '0.9rem' }}
          />
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {[
            { id: 'TODOS', label: 'Todos' },
            { id: 'EN_PROCESO', label: 'En Proceso' },
            { id: 'VERIFICADO_MPPEU', label: 'Certificado GTU' },
            { id: 'APOSTILLADO', label: 'Apostillado' }
          ].map(f => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              style={{
                padding: '0.45rem 0.9rem',
                borderRadius: 'var(--radius-pill)',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: statusFilter === f.id ? '1px solid var(--color-ink-black)' : '1px solid var(--border)',
                background: statusFilter === f.id ? 'var(--color-ink-black)' : '#ffffff',
                color: statusFilter === f.id ? '#ffffff' : 'var(--text-secondary)'
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
          <div className="animate-spin" style={{ width: '30px', height: '30px', border: '3px solid rgba(14,165,233,0.1)', borderTopColor: 'var(--primary)', borderRadius: '50%' }} />
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <AlertCircle size={40} color="var(--text-muted)" style={{ marginBottom: '1rem' }} />
          <p style={{ color: 'var(--text-muted)' }}>No se encontraron trámites registrados.</p>
          {records.length === 0 && (
            <p style={{ fontSize: '0.85rem', marginTop: '0.5rem', color: 'var(--text-muted)' }}>
              Completa tu primer trámite en la sección "Llenar Planilla PUB".
            </p>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
          <AnimatePresence>
            {filteredRecords.map((record, idx) => (
              <motion.div
                key={record.hash}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ delay: idx * 0.05 }}
                className="glass-panel"
                style={{
                  padding: '1.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  borderLeft: (Boolean(record.apostilleNumber || (record.status || '').toUpperCase().includes('APOSTILL') || record.mppreVerified))
                    ? '4px solid #15803d'
                    : (Boolean((record.status || '').toUpperCase().includes('CERTIFICAD') || (record.status || '').toUpperCase().includes('VERIFICAD') || record.mppeuVerified))
                    ? '4px solid #0369a1'
                    : '4px solid #d97706',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {/* Detalles del Trámite */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: '1 1 300px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, textTransform: 'uppercase', padding: '0.2rem 0.65rem', background: 'var(--color-blush-peach)', color: 'var(--color-sienna-brown)', border: '1px solid rgba(93, 42, 26, 0.2)', borderRadius: 'var(--radius-pill)' }}>
                      {record.document_type || 'Documento'}
                    </span>
                    {record.solicitudCode && (
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '0.15rem 0.55rem', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '6px', fontFamily: 'monospace' }}>
                        📋 {record.solicitudCode}
                      </span>
                    )}
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Clock size={14} />
                      {record.created_at ? `${new Date(record.created_at).toLocaleDateString()} ${new Date(record.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'N/A'}
                    </span>
                  </div>

                  {(record.owner_name || record.cedula) && (
                    <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.85rem', color: 'var(--color-ink-black)', fontWeight: 500 }}>
                      <strong>Titular:</strong> {record.owner_name || 'Graduando'} {record.cedula ? `(${record.cedula})` : ''}
                    </p>
                  )}

                  <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--color-ink-black)' }}>Document Hash:</strong>
                    <code style={{ background: 'var(--color-fog-white)', border: '1px solid var(--border)', color: 'var(--color-ink-black)', padding: '0.15rem 0.45rem', borderRadius: '6px', fontSize: '0.75rem', fontFamily: 'monospace' }}>
                      {record.hash ? `${record.hash.substring(0, 22)}...${record.hash.substring(record.hash.length - 8)}` : 'N/A'}
                    </code>
                    <button
                      onClick={() => handleCopy(record.hash)}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--color-ink-black)', display: 'inline-flex', padding: '2px', borderRadius: '4px' }}
                      title="Copiar Hash Completo"
                    >
                      {copiedHash === record.hash ? <Check size={14} color="var(--color-sienna-brown)" /> : <Copy size={14} />}
                    </button>
                  </p>

                  <div style={{ margin: '0.35rem 0 0 0', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--color-ink-black)', fontSize: '0.82rem' }}>Estado del Trámite:</strong>
                    {renderStatusBadge(record.status, record)}
                  </div>
                </div>

                {/* Acciones */}
                <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setPreviewDocRecord(record)}
                    className="btn-ghost"
                    style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <Eye size={16} /> Ver Documento
                  </button>

                  {(record.formData || record.pubCode || record.sarenVerified || (record.document_type || '').includes('PUB') || (record.document_type || '').includes('Planilla')) && (
                    <button
                      onClick={() => setActivePUBRecord(record)}
                      className="btn-ghost"
                      style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem' }}
                    >
                      <FileText size={16} /> Ver Planilla PUB
                    </button>
                  )}

                  <button
                    onClick={() => setActiveCertHash(record.hash)}
                    className="send-btn"
                    style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem' }}
                  >
                    <ShieldCheck size={16} /> Certificado Digital (GTU)
                  </button>

                  {(record.apostilleNumber || (record.status || '').includes('APOSTILLADO') || record.mppreVerified) && (
                    <button
                      onClick={() => setActiveApostilleRecord(record)}
                      style={{
                        background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)',
                        border: 'none',
                        color: '#ffffff',
                        padding: '0.5rem 0.95rem',
                        borderRadius: 'var(--radius-inputs)',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        boxShadow: '0 2px 6px rgba(21, 128, 61, 0.25)'
                      }}
                    >
                      <Award size={16} /> Apostilla de La Haya
                    </button>
                  )}

                  <button
                    onClick={() => handleDownloadDossierPDF(record)}
                    disabled={downloadingDossier === record.hash}
                    className="btn-ghost"
                    style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem', color: 'var(--color-sienna-brown)', borderColor: 'rgba(93, 42, 26, 0.25)' }}
                    title="Descargar Expediente Académico Unificado (Dossier Criptográfico PDF)"
                  >
                    <Download size={15} /> {downloadingDossier === record.hash ? 'Generando Dossier...' : 'Dossier PDF'}
                  </button>

                  {onVerifyHash && (
                    <button
                      onClick={() => onVerifyHash(record.hash)}
                      className="btn-ghost"
                      style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem' }}
                    >
                      Verificar Hash
                    </button>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Modal del Certificado Digital */}
      {activeCertHash && (
        <DigitalCertificate
          docHash={activeCertHash}
          onClose={() => setActiveCertHash(null)}
          onVerifyHash={onVerifyHash}
        />
      )}

      {/* Modal de Previsualización PUB */}
      {activePUBRecord && (
        <PUBPreviewModal
          record={activePUBRecord}
          onClose={() => setActivePUBRecord(null)}
          onVerifyHash={onVerifyHash}
        />
      )}

      {/* Modal de Apostilla de La Haya */}
      {activeApostilleRecord && (
        <ApostilleCertificate
          record={activeApostilleRecord}
          onClose={() => setActiveApostilleRecord(null)}
        />
      )}

      {/* Modal Visor del Documento Digitalizado */}
      {previewDocRecord && (
        <DocumentPreviewModal
          record={previewDocRecord}
          onClose={() => setPreviewDocRecord(null)}
        />
      )}
    </div>
  );
};

export default HistoryPanel;
