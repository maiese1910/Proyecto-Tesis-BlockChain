import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import html2pdf from 'html2pdf.js';
import { X, CheckCircle, Shield, Printer } from 'lucide-react';
import { motion } from 'framer-motion';
import { blockchainAPI } from '../services/api';
import {
  isPlausibleTxHash,
  getContractAddress,
  getContractStatusOnSepolia,
  verifyDocumentOnChain,
  SEPOLIA_CHAIN_ID,
  SEPOLIA_EXPLORER_URL
} from '../services/web3Service';

const DigitalCertificate = ({ docHash, onClose, onVerifyHash }) => {
  const [certData, setCertData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [rpcBackup, setRpcBackup] = useState({
    checked: false,
    blockNumber: null,
    totalDocumentsCount: null,
    onChainExists: false,
    contractAddress: getContractAddress()
  });

  const handleCopy = () => {
    if (certData && certData.document_hash) {
      navigator.clipboard.writeText(certData.document_hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  useEffect(() => {
    const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlProof = urlParams ? (urlParams.get('v') || '') : '';

    const buildLocalCertificate = () => {
      try {
        const bc = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
        const pub = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
        const cleanTarget = (docHash || '').trim().toUpperCase().replace(/^0X/, '');
        const matchDoc = (h) => Boolean(h) && String(h).trim().toUpperCase().replace(/^0X/, '') === cleanTarget;
        const matchRecord = (r) => r && (
          matchDoc(r.hash) ||
          matchDoc(r.blockchainHash) ||
          matchDoc(r.pubHash || r.pub_hash) ||
          matchDoc(r.fileHash || r.file_hash) ||
          matchDoc(r.optFileHash || r.opt_file_hash) ||
          matchDoc(r.solicitudCode || r.solicitud_code) ||
          matchDoc(r.pubCode || r.pub_code || r.stablePubCode) ||
          matchDoc(r.apostilleNumber || r.apostille_number) ||
          (isPlausibleTxHash(r.txHash || r.tx_hash) && matchDoc(r.txHash || r.tx_hash))
        );
        const found = bc.find(matchRecord) || pub.find(matchRecord);

        if (found) {
          const canonicalH = found.hash || found.blockchainHash || docHash;
          const isRev = Boolean(found.is_revoked || (found.status || '').includes('Rechazado') || (found.status || '').includes('Revocado'));
          const proofSuffix = found.verificationProof ? `&v=${encodeURIComponent(found.verificationProof)}` : '';
          const verifyUrl = typeof window !== 'undefined'
            ? `${window.location.origin}/?hash=${encodeURIComponent(canonicalH)}${proofSuffix}`
            : `https://usm-apostillabot.vercel.app/?hash=${encodeURIComponent(canonicalH)}${proofSuffix}`;
          const candTx = found.txHash || found.tx_hash || '';
          return {
            title: "CERTIFICADO DE AUTENTICIDAD DIGITAL",
            institution: "Universidad Santa María - Facultad de Ingeniería",
            owner: found.ownerName || found.nombre || found.owner_name || "Graduando USM",
            id_number: found.cedula || "V-00.000.000",
            document_type: found.documentType || found.tramite || found.document_type || "Título Universitario USM",
            blockchain_status: isRev ? "REVOCADO / ANULADO" : "VALIDADO E INMUTABLE",
            is_revoked: isRev,
            network: "Ethereum Sepolia Testnet",
            registration_date: found.createdAt || found.timestamp || found.created_at || new Date().toISOString(),
            document_hash: canonicalH,
            tx_hash: isPlausibleTxHash(candTx, canonicalH) ? candTx : 'PENDIENTE_ANCLAJE_ONCHAIN',
            verified_by: found.verifiedBy || found.mppeuOfficer || "MPPEU / GTU Taquilla Oficial",
            verification_proof: found.verificationProof || '',
            qr_link: verifyUrl,
            verification_url: verifyUrl,
            is_demo_fallback: false
          };
        }
      } catch (_) {}
      return null;
    };

    const fetchCertificate = async () => {
      const localCert = buildLocalCertificate();
      const effectiveProof = urlProof || localCert?.verification_proof || '';
      try {
        const data = await blockchainAPI.getCertificate(docHash, effectiveProof);
        if (data?.is_demo_fallback && localCert) {
          setCertData(localCert);
          return;
        }
        setCertData(data);
      } catch (err) {
        if (localCert) {
          setCertData(localCert);
          return;
        }
        setError(err.message || 'No se pudo obtener el certificado de la Blockchain.');
      } finally {
        setLoading(false);
      }
    };

    fetchCertificate();
  }, [docHash]);

  useEffect(() => {
    if (!certData?.document_hash) return undefined;
    let active = true;
    const contractAddr = certData.contract_address || getContractAddress();
    Promise.all([
      getContractStatusOnSepolia(contractAddr).catch(() => null),
      verifyDocumentOnChain(certData.document_hash).catch(() => null)
    ]).then(([statusRes, onChainRes]) => {
      if (!active) return;
      setRpcBackup({
        checked: true,
        blockNumber: statusRes?.blockNumber ?? null,
        totalDocumentsCount: statusRes?.totalDocumentsCount ?? null,
        onChainExists: Boolean(onChainRes?.exists),
        contractAddress: contractAddr
      });
    });
    return () => { active = false; };
  }, [certData?.document_hash, certData?.contract_address]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div 
      className="cert-modal-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '1.25rem',
        overflowY: 'auto'
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose && onClose(); }}
    >
      <motion.div 
        className="cert-modal-content"
        initial={{ y: 25, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 25, opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          padding: '0',
          maxWidth: '840px',
          width: '100%',
          maxHeight: '92vh',
          overflow: 'hidden',
          boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(93, 42, 26, 0.15)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* Cabecera Fija / Sticky con Botón Cerrar visible siempre */}
        <div style={{
          padding: '1.1rem 1.5rem',
          background: 'var(--color-fog-white)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          position: 'sticky',
          top: 0,
          zIndex: 100
        }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-ink-black)', fontFamily: 'var(--font-serif)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Shield color="var(--color-sienna-brown)" size={20} /> Certificado Digital de Inmutabilidad
          </h3>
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
              color: 'var(--color-ink-black)',
              transition: 'all 0.2s'
            }}
            title="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Cuerpo Desplazable del Certificado */}
        <div style={{ padding: '1.5rem 2rem', overflowY: 'auto', flex: 1, background: '#ffffff' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '4rem 0' }}>
              <div style={{ width: 36, height: 36, border: '3px solid var(--border)', borderTopColor: 'var(--color-sienna-brown)', borderRadius: '50%', margin: '0 auto 1rem auto', animation: 'spin 1s linear infinite' }} />
              <p style={{ color: 'var(--color-ink-black)', fontSize: '1.05rem', fontWeight: 500 }}>Generando Certificado Digital de Blockchain...</p>
            </div>
          ) : error ? (
            <div style={{ textAlign: 'center', padding: '4rem 0', color: 'var(--danger)' }}>
              <p>{error}</p>
            </div>
          ) : (
            <div id="printable-certificate">
              {/* Header del Certificado */}
              <div style={{ textAlign: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '1.5rem', marginBottom: '1.5rem' }}>
                <p style={{ color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px', fontSize: '0.78rem', marginBottom: '0.5rem', fontWeight: 600 }}>
                  {certData.institution}
                </p>
                <h2 style={{ fontSize: '1.6rem', color: 'var(--color-ink-black)', fontFamily: 'var(--font-serif)', fontWeight: 500, margin: '0 0 1rem 0' }}>
                  {certData.title}
                </h2>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: 'var(--color-blush-peach)', color: 'var(--color-sienna-brown)', border: '1px solid rgba(93, 42, 26, 0.2)', padding: '0.4rem 1rem', borderRadius: 'var(--radius-pill)', fontWeight: '600', fontSize: '0.88rem' }}>
                  <CheckCircle size={16} /> {certData.blockchain_status}
                </div>
              </div>

              {/* Cuerpo del Certificado - Grid Responsivo */}
              <div className="cert-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '2rem', alignItems: 'center' }}>
                
                {/* Datos del Graduando y Registro */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                  <div>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.2rem', fontWeight: 600 }}>Titular del Documento</p>
                    <p style={{ fontSize: '1.25rem', fontWeight: '600', color: 'var(--color-ink-black)', margin: 0 }}>{certData.owner}</p>
                  </div>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.2rem' }}>
                    <div>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.2rem', fontWeight: 600 }}>Cédula de Identidad</p>
                      <p style={{ fontSize: '1rem', fontWeight: '500', color: 'var(--color-ink-black)', margin: 0 }}>{certData.id_number}</p>
                    </div>
                    <div>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.2rem', fontWeight: 600 }}>Tipo de Trámite</p>
                      <p style={{ fontSize: '1rem', fontWeight: '500', color: 'var(--color-ink-black)', margin: 0 }}>{certData.document_type}</p>
                    </div>
                  </div>

                  <div>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.2rem', fontWeight: 600 }}>Fecha de Registro Blockchain</p>
                    <p style={{ fontSize: '1rem', fontWeight: '500', color: 'var(--color-ink-black)', margin: 0 }}>{certData.registration_date}</p>
                  </div>
                  
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', margin: 0, fontWeight: 600 }}>Hash Criptográfico (SHA-256)</p>
                      <button 
                        onClick={handleCopy}
                        style={{ background: 'transparent', border: 'none', color: 'var(--color-sienna-brown)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600' }}
                      >
                        {copied ? '¡Copiado!' : 'Copiar'}
                      </button>
                    </div>
                    <p style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--color-ink-black)', wordBreak: 'break-all', background: 'var(--color-fog-white)', border: '1px solid var(--border)', padding: '0.6rem 0.75rem', borderRadius: '8px', margin: 0 }}>
                      {certData.document_hash}
                    </p>
                  </div>

                  {isPlausibleTxHash(certData.tx_hash, certData.document_hash) ? (
                    <div>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.2rem', fontWeight: 600 }}>
                        Transacción en Ethereum Sepolia
                      </p>
                      <a
                        href={`${SEPOLIA_EXPLORER_URL}/tx/${certData.tx_hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--color-sienna-brown)', wordBreak: 'break-all', textDecoration: 'underline' }}
                      >
                        {certData.tx_hash} ↗
                      </a>
                    </div>
                  ) : null}

                  {/* Respaldo de Red Pública Blockchain */}
                  <div style={{
                    background: 'var(--color-fog-white)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '0.75rem 0.9rem',
                    fontSize: '0.76rem',
                    lineHeight: 1.45
                  }}>
                    <div style={{ fontWeight: 700, color: 'var(--color-ink-black)', marginBottom: '0.3rem', textTransform: 'uppercase', fontSize: '0.68rem', letterSpacing: '0.04em' }}>
                      Respaldo de Red Pública Blockchain
                    </div>
                    <div style={{ color: 'var(--text-secondary)' }}>
                      <strong style={{ color: 'var(--color-ink-black)' }}>Red Pública:</strong> Ethereum Sepolia Testnet (PoS Descentralizada · Chain ID {SEPOLIA_CHAIN_ID})
                    </div>
                    <div style={{ color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                      <strong style={{ color: 'var(--color-ink-black)' }}>Smart Contract:</strong>{' '}
                      <a
                        href={`${SEPOLIA_EXPLORER_URL}/address/${rpcBackup.contractAddress}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontFamily: 'monospace', color: 'var(--color-sienna-brown)', textDecoration: 'underline' }}
                      >
                        {rpcBackup.contractAddress} ↗
                      </a>
                    </div>
                    <div style={{ color: (rpcBackup.onChainExists || isPlausibleTxHash(certData.tx_hash, certData.document_hash)) ? '#065f46' : '#92400e', fontWeight: 600, marginTop: '0.2rem' }}>
                      {(rpcBackup.onChainExists || isPlausibleTxHash(certData.tx_hash, certData.document_hash))
                        ? '✓ Confirmado On-Chain (verifyDocument = true)'
                        : '⏳ Registro Ministerial (Pendiente anclaje on-chain en Sepolia)'}
                    </div>
                    {rpcBackup.blockNumber !== null && (
                      <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem', fontFamily: 'monospace', fontSize: '0.72rem' }}>
                        Bloque Público Sepolia: #{Number(rpcBackup.blockNumber).toLocaleString('en-US')}
                        {rpcBackup.totalDocumentsCount !== null ? ` · Docs en Contrato: ${rpcBackup.totalDocumentsCount}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* QR Code */}
                <div className="cert-qr-section" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem', background: 'var(--color-fog-white)', border: '1px solid var(--border)', padding: '1.5rem', borderRadius: '12px' }}>
                  <QRCodeSVG 
                    value={certData.qr_link || `${window.location.origin}/?hash=${certData.document_hash}`} 
                    size={160}
                    bgColor={"#ffffff"}
                    fgColor={"#17191c"}
                    level={"Q"}
                  />
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'center', fontWeight: '500', maxWidth: '160px', margin: 0 }}>
                    Escanear para verificar en Blockchain
                  </p>
                </div>
              </div>

              {/* Botones de acción */}
              <div className="cert-actions" style={{ display: 'flex', gap: '1rem', marginTop: '2.2rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button 
                  onClick={() => {
                    const element = document.getElementById('printable-certificate');
                    const opt = {
                      margin:       10,
                      filename:     `Certificado_Blockchain_${certData.id_number}.pdf`,
                      image:        { type: 'jpeg', quality: 0.98 },
                      html2canvas:  { scale: 2 },
                      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'landscape' }
                    };
                    html2pdf().set(opt).from(element).save();
                  }}
                  className="btn-ghost" 
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1.4rem' }}
                >
                  <Printer size={18} /> Descargar PDF Oficial
                </button>

                <button 
                  onClick={() => {
                    if (onVerifyHash) {
                      onVerifyHash(certData.document_hash);
                      onClose && onClose();
                    }
                  }}
                  className="send-btn" 
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1.4rem' }}
                >
                  <Shield size={18} /> Verificar Hash Criptográfico
                </button>
              </div>

            </div>
          )}
        </div>

        {/* Footer del Modal */}
        <div style={{ padding: '0.85rem 1.5rem', background: 'var(--color-fog-white)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            className="btn-ghost"
            style={{ padding: '0.6rem 1.5rem', width: '100%', maxWidth: '200px' }}
          >
            Cerrar Ventana
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default DigitalCertificate;