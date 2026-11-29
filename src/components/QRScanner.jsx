import React, { useState, useEffect, useCallback } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { ShieldCheck, XCircle, Loader2 } from 'lucide-react';
import { blockchainAPI } from '../services/api';

const QRScanner = ({ embedded = false, onHashDetected = null }) => {
  const [scanResult, setScanResult] = useState(null);
  const [verificationData, setVerificationData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [scannerSession, setScannerSession] = useState(0);

  const formatScanTimestamp = (ts) => {
    if (!ts) return 'Fecha verificada';
    const d = typeof ts === 'number' && ts < 10000000000 ? new Date(ts * 1000) : new Date(ts);
    return Number.isNaN(d.getTime()) ? String(ts) : d.toLocaleString('es-VE');
  };

  const verifyDocument = useCallback(async (rawScanned) => {
    setLoading(true);
    setError(null);
    try {
      let cleanHash = String(rawScanned || '').trim();
      let proofParam = '';
      if (cleanHash.includes('hash=')) {
        try {
          const qPart = cleanHash.includes('?') ? cleanHash.split('?')[1] : cleanHash;
          const sp = new URLSearchParams(qPart);
          if (sp.get('hash')) cleanHash = sp.get('hash').trim();
          if (sp.get('v')) proofParam = sp.get('v').trim();
        } catch (_) {
          cleanHash = cleanHash.split('hash=')[1].split('&')[0];
        }
      }

      let foundData = null;
      try {
        const res = await blockchainAPI.verify(cleanHash, proofParam);
        if (res && res.exists) {
          foundData = res;
        }
      } catch (_) {}

      if (!foundData) {
        try {
          const bc = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
          const pub = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
          const norm = cleanHash.replace(/^0x/i, '').toUpperCase();
          const matchFn = (r) => r && [
            r.hash, r.blockchainHash, r.pubHash, r.fileHash, r.optFileHash, r.solicitudCode, r.pubCode, r.apostilleNumber
          ].some(v => v && String(v).trim().replace(/^0x/i, '').toUpperCase() === norm);
          const localMatch = bc.find(matchFn) || pub.find(matchFn);
          if (localMatch) {
            foundData = {
              exists: true,
              ownerName: localMatch.ownerName || localMatch.owner_name || localMatch.nombre || 'Titular Registrado',
              cedula: localMatch.cedula || 'N/A',
              documentType: localMatch.documentType || localMatch.tramite || 'Título Universitario USM',
              timestamp: localMatch.createdAt || localMatch.timestamp || Date.now(),
              status: localMatch.status || 'VALIDADO E INMUTABLE',
              isRevoked: Boolean(localMatch.isRevoked || (localMatch.status || '').includes('Rechazado') || (localMatch.status || '').includes('Revocado')),
              rejectionReason: localMatch.rejectionReason
            };
          }
        } catch (_) {}
      }

      if (foundData) {
        setVerificationData(foundData);
      } else {
        setError("Documento no encontrado en la Blockchain ni en el registro institucional.");
      }
    } catch (err) {
      console.error(err);
      setError("Error de conexión al verificar el documento.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (scanResult) return undefined;
    // Inicializar el escáner al montar o reiniciar sesión sin recargar la SPA
    const scanner = new Html5QrcodeScanner('reader', {
      qrbox: {
        width: 250,
        height: 250,
      },
      fps: 5,
    });

    scanner.render(success, onScanError);

    function success(result) {
      scanner.clear().catch(() => {});
      let cleanHash = result;
      if (result && result.includes('hash=')) {
        try {
          const qPart = result.includes('?') ? result.split('?')[1] : result;
          const sp = new URLSearchParams(qPart);
          if (sp.get('hash')) cleanHash = sp.get('hash');
        } catch (_) {
          cleanHash = decodeURIComponent(result.split('hash=')[1].split('&')[0]);
        }
      }
      if (onHashDetected) {
        onHashDetected(String(cleanHash || '').trim(), String(result || '').trim());
        return;
      }
      setScanResult(result);
      verifyDocument(result);
    }

    function onScanError() {
      // ignorar errores de frame vacío
    }

    return () => {
      scanner.clear().catch(() => {});
    };
  }, [scannerSession, scanResult, onHashDetected, verifyDocument]);

  const resetScanner = () => {
    setScanResult(null);
    setVerificationData(null);
    setError(null);
    setScannerSession((prev) => prev + 1);
  };

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto', padding: embedded ? '1.25rem 1rem' : '1.5rem 1rem', background: embedded ? '#ffffff' : 'var(--surface-canvas)', minHeight: embedded ? 'auto' : '100vh', fontFamily: 'var(--font-sans)' }}>
      <div style={{ textAlign: 'center', marginBottom: '2rem', paddingTop: '1rem' }}>
        <h2 style={{ color: 'var(--color-ink-black)', fontFamily: 'var(--font-serif)', fontWeight: 400, marginBottom: '0.5rem', fontSize: '1.85rem' }}>Portal de Autoridades</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Sistema de Verificación Blockchain (SAREN / MPPEU / MPPRE)</p>
      </div>

      {!scanResult ? (
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div id="reader" style={{ width: '100%' }}></div>
          <p style={{ textAlign: 'center', marginTop: '1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            Apunta la cámara al código QR de la Planilla PUB o Apostilla para verificar su autenticidad.
          </p>
        </div>
      ) : (
        <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center' }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <Loader2 size={48} color="var(--color-sienna-brown)" className="spinner" style={{ animation: 'spin 1s linear infinite' }} />
              <p style={{ color: 'var(--color-ink-black)', fontWeight: 600 }}>Consultando Nodo Ethereum...</p>
            </div>
          ) : verificationData ? (
            (() => {
              const isRevoked = Boolean(verificationData.isRevoked || (verificationData.status || '').includes('Rechazado') || (verificationData.status || '').includes('Revocado'));
              return (
                <div style={{ animation: 'fadeIn 0.5s ease-in' }}>
                  {isRevoked ? (
                    <XCircle size={72} color="var(--danger)" style={{ margin: '0 auto 1rem auto' }} />
                  ) : (
                    <ShieldCheck size={72} color="var(--color-sienna-brown)" style={{ margin: '0 auto 1rem auto' }} />
                  )}

                  <h3 style={{ color: isRevoked ? 'var(--danger)' : 'var(--color-ink-black)', fontFamily: 'var(--font-serif)', fontWeight: 400, fontSize: '1.6rem', marginBottom: '0.4rem' }}>
                    {isRevoked ? 'Documento Rechazado / Revocado' : 'Documento Auténtico'}
                  </h3>

                  <p style={{ color: isRevoked ? 'var(--danger)' : 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem' }}>
                    {isRevoked ? (verificationData.rejectionReason || 'Este documento fue formalmente revocado por la autoridad ministerial.') : 'Huella criptográfica validada contra contrato inteligente en Ethereum Sepolia.'}
                  </p>
                  
                  <div style={{ background: isRevoked ? 'rgba(185, 28, 28, 0.05)' : 'var(--color-fog-white)', border: isRevoked ? '1px solid rgba(185, 28, 28, 0.2)' : '1px solid var(--border)', borderRadius: 'var(--radius-inputs)', padding: '1.5rem', textAlign: 'left', marginBottom: '1.5rem' }}>
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>TITULAR:</p>
                    <p style={{ margin: '0 0 1rem 0', fontWeight: 600, color: 'var(--color-ink-black)' }}>{verificationData.ownerName}</p>
                    
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>CÉDULA:</p>
                    <p style={{ margin: '0 0 1rem 0', fontWeight: 600, color: 'var(--color-ink-black)' }}>{verificationData.cedula}</p>
                    
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>TRÁMITE REGISTRADO:</p>
                    <p style={{ margin: '0 0 1rem 0', fontWeight: 600, color: 'var(--color-ink-black)' }}>{verificationData.documentType}</p>
                    
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>FECHA DE REGISTRO:</p>
                    <p style={{ margin: '0 0 1rem 0', fontWeight: 600, color: 'var(--color-ink-black)' }}>
                      {formatScanTimestamp(verificationData.timestamp)}
                    </p>
                    
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>HASH (SHA-256):</p>
                    <p style={{ margin: 0, fontSize: '0.72rem', fontFamily: 'monospace', wordBreak: 'break-all', color: 'var(--text-secondary)' }}>
                      {scanResult}
                    </p>
                  </div>

                  <button 
                    onClick={resetScanner}
                    className="send-btn"
                    style={{ width: '100%', padding: '0.9rem' }}
                  >
                    Escanear Nuevo Documento
                  </button>
                </div>
              );
            })()
          ) : (
            <div style={{ animation: 'fadeIn 0.5s ease-in' }}>
              <XCircle size={72} color="var(--danger)" style={{ margin: '0 auto 1rem auto' }} />
              <h3 style={{ color: 'var(--danger)', fontFamily: 'var(--font-serif)', fontWeight: 400, fontSize: '1.6rem', marginBottom: '1rem' }}>Documento Inválido</h3>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>{error}</p>

              <button
                onClick={resetScanner}
                className="send-btn"
                style={{ width: '100%', padding: '0.9rem', background: 'var(--danger)' }}
              >
                Intentar Nuevamente
              </button>
            </div>
          )}
        </div>
      )}
      <style>{`
        @keyframes spin { 100% { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        /* Sobrescribir estilos de html5-qrcode con tokens Steep */
        #reader button { background: var(--color-ink-black); color: white; border: none; padding: 0.5rem 1rem; border-radius: 8px; cursor: pointer; margin: 0.5rem; font-weight: 500; }
        #reader a { color: var(--color-sienna-brown); text-decoration: none; display: none; }
      `}</style>
    </div>
  );
};

export default QRScanner;
