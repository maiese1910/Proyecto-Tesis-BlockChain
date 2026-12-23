import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ShieldCheck, CheckCircle, XCircle, ExternalLink, Copy, Check,
  Sparkles, AlertTriangle, Upload, RotateCcw, ArrowLeft, Lock,
  Building2, Award, Globe, ChevronDown, ChevronUp, FileCheck, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { blockchainAPI } from '../services/api';
import {
  verifyDocumentOnChain,
  verifyTransactionOnSepolia,
  getContractStatusOnSepolia,
  isPlausibleTxHash,
  getContractAddress,
  SEPOLIA_CHAIN_ID,
  SEPOLIA_EXPLORER_URL
} from '../services/web3Service';

async function sha256HexUpper(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : new TextEncoder().encode(String(input || ''));
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return '0x' + Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function countFlippedBits(hexA, hexB) {
  const a = String(hexA || '').replace(/^0x/i, '');
  const b = String(hexB || '').replace(/^0x/i, '');
  const len = Math.min(a.length, b.length);
  if (!len) return { flipped: 0, total: 256, pct: 0 };
  let flipped = 0;
  for (let i = 0; i < len; i++) {
    const x = (parseInt(a[i], 16) ^ parseInt(b[i], 16)) || 0;
    let n = x;
    while (n > 0) {
      flipped += n & 1;
      n >>= 1;
    }
  }
  const total = len * 4;
  return { flipped, total, pct: Number(((flipped / total) * 100).toFixed(1)) };
}

function formatPassportDate(ts) {
  if (!ts) return '—';
  const d = typeof ts === 'number' && ts < 10000000000 ? new Date(ts * 1000) : new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('es-VE', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function tamperOneChar(str) {
  const s = String(str || '');
  if (!s) return 'X';
  const digitIdx = s.search(/\d/);
  if (digitIdx >= 0) {
    const nextDigit = String((Number(s[digitIdx]) + 1) % 10);
    return s.slice(0, digitIdx) + nextDigit + s.slice(digitIdx + 1);
  }
  const last = s[s.length - 1];
  const rep = last === 'A' ? 'B' : 'A';
  return s.slice(0, -1) + rep;
}

const PublicPassportVerifier = ({ initialHash = '', onBackToPortal }) => {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [anchoringSilent, setAnchoringSilent] = useState(false);
  const [recheckingRpc, setRecheckingRpc] = useState(false);
  const [liveRpcInfo, setLiveRpcInfo] = useState({
    checked: false,
    contractDeployed: false,
    blockNumber: null,
    totalDocumentsCount: null,
    onChainExists: false,
    admin: null,
    txBlockNumber: null,
    checkedAt: null
  });

  // Demostración Antifraude colapsable (Efecto Avalancha SHA-256 + Verificación física de archivo)
  const [showAntifraud, setShowAntifraud] = useState(false);
  const [origPayload, setOrigPayload] = useState('');
  const [tamperedPayload, setTamperedPayload] = useState('');
  const [origHex, setOrigHex] = useState('');
  const [tamperedHex, setTamperedHex] = useState('');
  const [isTamperActive, setIsTamperActive] = useState(false);
  const [fileCheck, setFileCheck] = useState(null);

  const contractAddr = useMemo(() => {
    return result?.contractAddress || getContractAddress();
  }, [result]);

  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const targetHash = useMemo(() => {
    const raw = (initialHash || urlParams.get('hash') || '').trim();
    if (raw.includes('hash=')) {
      try {
        const sp = new URLSearchParams(raw.includes('?') ? raw.split('?')[1] : raw);
        return (sp.get('hash') || raw).trim();
      } catch (_) {}
    }
    return raw;
  }, [initialHash, urlParams]);

  const urlProof = useMemo(() => (urlParams.get('v') || '').trim(), [urlParams]);

  const copyText = (value, key) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const runVerification = useCallback(async () => {
    if (!targetHash) {
      setResult({ exists: false, error: 'No se recibió un hash SHA-256 para verificar.' });
      setLoading(false);
      return;
    }

    setLoading(true);
    setRecheckingRpc(true);
    let data = null;
    let directOnChainExists = false;

    // 1. Verificación directa en Smart Contract Ethereum Sepolia (0 gas, lectura pública)
    try {
      const onChain = await verifyDocumentOnChain(targetHash);
      if (onChain && onChain.exists) {
        directOnChainExists = true;
        data = {
          exists: true,
          canonicalHash: targetHash,
          isOnChainSmartContract: true,
          ownerName: onChain.ownerName,
          cedula: onChain.cedula,
          documentType: onChain.documentType,
          timestamp: onChain.timestamp || Math.floor(Date.now() / 1000),
          isRevoked: Boolean(onChain.isRevoked),
          contractAddress: onChain.contractAddress || getContractAddress(),
          txHash: null,
          status: onChain.isRevoked ? 'REVOCADO / ANULADO' : 'CERTIFICADO ON-CHAIN (SEPOLIA)'
        };
      }
    } catch (_) {}

    // 2. Consulta al Backend Flask (Supabase + caché + firma HMAC ?v=)
    try {
      const apiRes = await blockchainAPI.verify(targetHash, urlProof);
      if (apiRes && apiRes.exists) {
        data = {
          ...(data || {}),
          ...apiRes,
          canonicalHash: apiRes.canonicalHash || data?.canonicalHash || targetHash,
          isOnChainSmartContract: Boolean(data?.isOnChainSmartContract || apiRes.isOnChainSmartContract),
          txHash: isPlausibleTxHash(apiRes.txHash, apiRes.canonicalHash || targetHash)
            ? apiRes.txHash
            : (data?.txHash || null)
        };
      }
    } catch (_) {}

    // 3. Respaldo local (si existe en el mismo navegador donde se emitió)
    if (!data) {
      try {
        const norm = targetHash.replace(/^0x/i, '').toUpperCase();
        const bc = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
        const pub = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
        const matchFn = (r) => r && [
          r.hash, r.blockchainHash, r.pubHash, r.fileHash, r.optFileHash,
          r.solicitudCode, r.pubCode, r.apostilleNumber
        ].some((v) => v && String(v).trim().replace(/^0x/i, '').toUpperCase() === norm);
        const found = bc.find(matchFn) || pub.find(matchFn);
        if (found) {
          const st = String(found.status || 'VALIDADO');
          data = {
            exists: true,
            canonicalHash: found.hash || found.blockchainHash || targetHash,
            verificationProof: found.verificationProof || urlProof || '',
            isOnChainSmartContract: isPlausibleTxHash(found.txHash || found.tx_hash, found.hash || targetHash),
            isRevoked: Boolean(found.isRevoked || st.includes('Rechazado') || st.includes('Revocado')),
            status: st,
            ownerName: found.ownerName || found.owner_name || found.nombre || 'Titular Registrado',
            cedula: found.cedula || 'N/A',
            documentType: found.documentType || found.tramite || 'Título Universitario USM',
            timestamp: found.createdAt || found.timestamp || Date.now(),
            solicitudCode: found.solicitudCode || found.pubCode || '',
            apostilleNumber: found.apostilleNumber || '',
            sarenVerified: Boolean(found.sarenVerified || found.pubCode),
            mppeuVerified: Boolean(found.mppeuVerified || st.toUpperCase().includes('CERTIFICADO') || st.toUpperCase().includes('APOSTILL')),
            mppreVerified: Boolean(found.mppreVerified || st.toUpperCase().includes('APOSTILL')),
            txHash: isPlausibleTxHash(found.txHash || found.tx_hash, found.hash || targetHash) ? (found.txHash || found.tx_hash) : null,
            contractAddress: getContractAddress()
          };
        }
      } catch (_) {}
    }

    if (!data) {
      setResult({
        exists: false,
        canonicalHash: targetHash,
        error: 'Este hash no coincide con ningún título emitido ni registrado en Ethereum Sepolia o el repositorio ministerial.'
      });
      setLoading(false);
      return;
    }

    // Verificar estado en vivo de la transacción si existe un txHash plausible y telemetría pública del nodo Sepolia
    const effectiveContractAddr = data.contractAddress || getContractAddress();
    const [txCheckRes, statusRes] = await Promise.all([
      isPlausibleTxHash(data.txHash, data.canonicalHash || targetHash)
        ? verifyTransactionOnSepolia(data.txHash, data.canonicalHash || targetHash).catch(() => null)
        : Promise.resolve(null),
      getContractStatusOnSepolia(effectiveContractAddr).catch(() => null),
    ]);
    if (txCheckRes) data.txVerification = txCheckRes;
    const nowTime = new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLiveRpcInfo({
      checked: true,
      contractDeployed: Boolean(statusRes?.deployed),
      blockNumber: statusRes?.blockNumber ?? null,
      totalDocumentsCount: statusRes?.totalDocumentsCount ?? null,
      onChainExists: Boolean(directOnChainExists || data.isOnChainSmartContract),
      admin: statusRes?.admin || null,
      txBlockNumber: txCheckRes?.blockNumber ?? null,
      checkedAt: nowTime
    });
    setRecheckingRpc(false);

    setResult(data);
    setLoading(false);

    // 4. Anclaje custodial silencioso en segundo plano (0 MetaMask, 0 gas para el jurado/usuario)
    if (
      !data.isRevoked &&
      !data.isOnChainSmartContract &&
      !isPlausibleTxHash(data.txHash, data.canonicalHash || targetHash)
    ) {
      setAnchoringSilent(true);
      try {
        const anchorRes = await blockchainAPI.anchorOnSepolia(data.canonicalHash || targetHash, {
          ownerName: data.ownerName,
          cedula: data.cedula,
          documentType: data.documentType
        });
        if (anchorRes?.success && isPlausibleTxHash(anchorRes.txHash, data.canonicalHash || targetHash)) {
          setResult((prev) => prev ? ({
            ...prev,
            isOnChainSmartContract: true,
            txHash: anchorRes.txHash,
            contractAddress: anchorRes.contractAddress || prev.contractAddress
          }) : prev);
        } else if (anchorRes?.alreadyAnchored) {
          setResult((prev) => prev ? ({ ...prev, isOnChainSmartContract: true }) : prev);
        }
      } catch (_) {
        // Silencioso: no bloquear nunca la experiencia pública del pasaporte
      } finally {
        setAnchoringSilent(false);
      }
    }
  }, [targetHash, urlProof]);

  useEffect(() => {
    runVerification();
  }, [runVerification]);

  // Inicializar cadena canónica para el laboratorio antifraude cuando llega el resultado
  useEffect(() => {
    if (!result?.exists) return;
    const canonical = `USM|TITULAR:${result.ownerName || ''}|CI:${result.cedula || ''}|DOC:${result.documentType || ''}|HASH:${result.canonicalHash || targetHash}`;
    setOrigPayload(canonical);
    setTamperedPayload(canonical);
    setIsTamperActive(false);
    setFileCheck(null);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      sha256HexUpper(canonical).then((h) => {
        setOrigHex(h);
        setTamperedHex(h);
      }).catch(() => {});
    }
  }, [result?.exists, result?.canonicalHash, result?.ownerName, result?.cedula, result?.documentType, targetHash]);

  const handleSimulateTamper = async () => {
    const next = tamperOneChar(result?.cedula ? origPayload.replace(result.cedula, tamperOneChar(result.cedula)) : origPayload);
    const tampered = next !== origPayload ? next : tamperOneChar(origPayload);
    setTamperedPayload(tampered);
    setIsTamperActive(true);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const h = await sha256HexUpper(tampered);
      setTamperedHex(h);
    }
  };

  const handleResetTamper = () => {
    setTamperedPayload(origPayload);
    setTamperedHex(origHex);
    setIsTamperActive(false);
  };

  const handlePhysicalFileCheck = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !result?.canonicalHash) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const computed = await sha256HexUpper(bytes);
      const normComp = computed.replace(/^0x/i, '').toUpperCase();
      const normTarget = String(result.canonicalHash || '').replace(/^0x/i, '').toUpperCase();
      const normFile = String(result.fileHash || '').replace(/^0x/i, '').toUpperCase();
      const normOpt = String(result.optFileHash || '').replace(/^0x/i, '').toUpperCase();
      const matches = normComp === normTarget || (normFile && normComp === normFile) || (normOpt && normComp === normOpt);
      setFileCheck({ name: file.name, computed, matches });
    } catch (_) {
      setFileCheck({ name: file.name, computed: 'ERROR', matches: false });
    }
  };

  const canonicalHash = result?.canonicalHash || targetHash;
  const proofForQr = result?.verificationProof || urlProof || '';
  const passportUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/?hash=${encodeURIComponent(canonicalHash)}${proofForQr ? `&v=${encodeURIComponent(proofForQr)}` : ''}`
    : `/?hash=${encodeURIComponent(canonicalHash)}`;

  const hasTx = isPlausibleTxHash(result?.txHash, canonicalHash);
  const explorerHref = hasTx
    ? `${SEPOLIA_EXPLORER_URL}/tx/${result.txHash}`
    : `${SEPOLIA_EXPLORER_URL}/address/${contractAddr}`;

  const statusUpper = String(result?.status || '').toUpperCase();
  const isRevoked = Boolean(result?.isRevoked || statusUpper.includes('RECHAZ') || statusUpper.includes('REVOCAD'));
  const st1Done = Boolean(result?.exists);
  const st2Done = Boolean(result?.sarenVerified || result?.pubCode || statusUpper.includes('CERTIFICAD') || statusUpper.includes('APOSTILL'));
  const st3Done = Boolean(result?.mppeuVerified || statusUpper.includes('CERTIFICAD') || statusUpper.includes('APOSTILL') || result?.isOnChainSmartContract);
  const st4Done = Boolean(result?.mppreVerified || statusUpper.includes('APOSTILL'));

  const bitStats = countFlippedBits(origHex, tamperedHex);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-canvas)', padding: '1.25rem 1rem 3rem 1rem', fontFamily: 'var(--font-sans)' }}>
      <div style={{ maxWidth: '920px', margin: '0 auto' }}>
        {/* Barra Superior Ejecutiva */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem',
          paddingBottom: '0.9rem', borderBottom: '1px solid var(--border)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div style={{
              width: 38, height: 38, borderRadius: '50%',
              background: 'var(--color-ink-black)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <ShieldCheck size={20} />
            </div>
            <div>
              <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-ink-black)', lineHeight: 1.2 }}>
                Pasaporte de Verificación Transfronteriza
              </p>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Universidad Santa María · Ethereum Sepolia Testnet
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn-ghost"
            onClick={onBackToPortal}
            style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <ArrowLeft size={14} /> Portal USM
          </button>
        </div>

        {/* Estado de Carga */}
        {loading && (
          <div className="glass-panel" style={{ padding: '4rem 1.5rem', textAlign: 'center' }}>
            <div style={{
              display: 'inline-block', width: 42, height: 42,
              border: '3px solid var(--border)', borderTopColor: 'var(--color-sienna-brown)',
              borderRadius: '50%', animation: 'spin 0.9s linear infinite', marginBottom: '1rem'
            }} />
            <h3 style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, margin: '0 0 0.35rem 0', color: 'var(--color-ink-black)' }}>
              Validando autenticidad en Blockchain...
            </h3>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Consultando Smart Contract en Ethereum Sepolia y firma criptográfica institucional.
            </p>
          </div>
        )}

        {/* Resultado No Registrado */}
        {!loading && result && !result.exists && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
              background: '#fff', borderRadius: 'var(--radius-cards)',
              border: '2px solid rgba(185, 28, 28, 0.35)', padding: '2.25rem 1.75rem',
              textAlign: 'center', boxShadow: 'var(--shadow-subtle)'
            }}
          >
            <div style={{
              width: 68, height: 68, borderRadius: '50%', margin: '0 auto 1rem auto',
              background: 'rgba(185, 28, 28, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <XCircle size={38} color="var(--danger)" />
            </div>
            <span style={{
              display: 'inline-block', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em',
              color: 'var(--danger)', background: 'rgba(185, 28, 28, 0.1)',
              padding: '0.28rem 0.85rem', borderRadius: 'var(--radius-pill)', marginBottom: '0.75rem'
            }}>
              DOCUMENTO NO REGISTRADO
            </span>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, fontSize: '1.65rem', margin: '0 0 0.5rem 0', color: 'var(--color-ink-black)' }}>
              Huella Criptográfica No Encontrada
            </h2>
            <p style={{ maxWidth: '540px', margin: '0 auto 1.25rem auto', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {result.error}
            </p>
            <div style={{
              background: 'var(--color-fog-white)', border: '1px solid var(--border)',
              borderRadius: '10px', padding: '0.75rem 1rem', fontFamily: 'monospace',
              fontSize: '0.74rem', wordBreak: 'break-all', color: 'var(--color-ink-black)', marginBottom: '1.25rem'
            }}>
              {targetHash}
            </div>
            <a
              href={`${SEPOLIA_EXPLORER_URL}/address/${contractAddr}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.6rem 1.1rem', fontSize: '0.84rem', textDecoration: 'none' }}
            >
              Inspeccionar Contrato en Etherscan <ExternalLink size={14} />
            </a>
          </motion.div>
        )}

        {/* Pasaporte Oficial Verificado (o Revocado) */}
        {!loading && result?.exists && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              border: isRevoked ? '2px solid rgba(185, 28, 28, 0.4)' : '1px solid rgba(16, 185, 129, 0.35)',
              boxShadow: '0 18px 45px rgba(23, 25, 28, 0.08)',
              overflow: 'hidden'
            }}
          >
            {/* Hero Status Banner */}
            <div style={{
              background: isRevoked
                ? 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 100%)'
                : 'linear-gradient(135deg, #065f46 0%, #047857 100%)',
              color: '#ffffff',
              padding: '1.75rem 1.75rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1.25rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: '1 1 300px' }}>
                <div style={{
                  width: 58, height: 58, borderRadius: '50%',
                  background: 'rgba(255,255,255,0.16)', border: '2px solid rgba(255,255,255,0.45)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>
                  {isRevoked ? <XCircle size={32} color="#fff" /> : <CheckCircle size={32} color="#fff" />}
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.92, marginBottom: '0.25rem' }}>
                    {isRevoked
                      ? 'DOCUMENTO REVOCADO / ANULADO'
                      : (result.isOnChainSmartContract || hasTx
                        ? 'DOCUMENTO AUTÉNTICO · VERIFICADO ON-CHAIN'
                        : 'DOCUMENTO AUTÉNTICO · REGISTRO MINISTERIAL VERIFICADO')}
                  </div>
                  <h1 style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, fontSize: 'clamp(1.35rem, 3vw, 1.85rem)', margin: 0, lineHeight: 1.15 }}>
                    {result.ownerName || 'Titular Verificado'}
                  </h1>
                  <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.86rem', opacity: 0.9 }}>
                    {isRevoked
                      ? (result.rejectionReason || 'Este documento fue anulado por la autoridad competente.')
                      : `Cédula ${result.cedula || 'N/A'} · ${result.documentType || 'Título Universitario USM'}`}
                  </p>
                </div>
              </div>

              <a
                href={explorerHref}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  background: '#ffffff',
                  color: isRevoked ? '#991b1b' : '#065f46',
                  padding: '0.7rem 1.15rem',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.14)'
                }}
              >
                {hasTx ? 'Ver Transacción en Etherscan' : 'Inspeccionar Contrato en Etherscan'}
                <ExternalLink size={14} />
              </a>
            </div>

            <div style={{ padding: '1.75rem' }}>
              {/* Datos de Identidad y Credencial */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                gap: '0.85rem',
                marginBottom: '1.5rem'
              }}>
                {[
                  { label: 'Titular Acreditado', value: result.ownerName || '—' },
                  { label: 'Cédula de Identidad', value: result.cedula || '—' },
                  { label: 'Título / Documento', value: result.documentType || 'Título Universitario USM' },
                  { label: 'Código / Apostilla', value: result.apostilleNumber || result.solicitudCode || 'VERIFICADO-USM' },
                  { label: 'Fecha de Registro', value: formatPassportDate(result.timestamp) },
                  { label: 'Estado Actual', value: result.status || 'VERIFICADO' }
                ].map((item) => (
                  <div key={item.label} style={{
                    background: 'var(--color-fog-white)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '0.9rem 1rem'
                  }}>
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                      {item.label}
                    </p>
                    <p style={{ margin: 0, fontSize: '0.92rem', fontWeight: 600, color: 'var(--color-ink-black)', wordBreak: 'break-word' }}>
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Cadena de 4 Firmas Institucionales */}
              <div style={{ marginBottom: '1.5rem' }}>
                <p style={{ margin: '0 0 0.65rem 0', fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-sienna-brown)' }}>
                  Cadena de Validación Institucional (Convenio de La Haya)
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
                  {[
                    { num: '1', label: 'Rectorado USM', sub: 'Emisión & SHA-256', done: st1Done, Icon: Award },
                    { num: '2', label: 'SAREN (PUB)', sub: 'Protocolo Registral', done: st2Done, Icon: Building2 },
                    { num: '3', label: 'GTU (MPPEU)', sub: 'Legalización Digital', done: st3Done, Icon: FileCheck },
                    { num: '4', label: 'MPPRE', sub: 'Apostilla de La Haya', done: st4Done, Icon: Globe }
                  ].map((st) => {
                    const Icon = st.Icon;
                    return (
                      <div key={st.num} style={{
                        padding: '0.75rem 0.85rem',
                        borderRadius: '12px',
                        border: st.done ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid var(--border)',
                        background: st.done ? 'rgba(16, 185, 129, 0.06)' : '#ffffff',
                        display: 'flex', alignItems: 'center', gap: '0.6rem'
                      }}>
                        <div style={{
                          width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
                          background: st.done ? '#047857' : 'var(--color-mist-gray)',
                          color: st.done ? '#fff' : 'var(--color-slate-gray)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center'
                        }}>
                          <Icon size={14} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: '0.8rem', fontWeight: 700, color: st.done ? '#065f46' : 'var(--color-ink-black)' }}>
                            {st.num}. {st.label}
                          </p>
                          <p style={{ margin: 0, fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                            {st.done ? 'Validado ✓' : st.sub}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bloque Prueba Blockchain + QR Escaneable */}
              <div style={{
                background: 'var(--color-blush-peach)',
                border: '1px solid rgba(93, 42, 26, 0.18)',
                borderRadius: '16px',
                padding: '1.25rem',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '1.25rem',
                alignItems: 'center'
              }}>
                <div style={{
                  background: '#ffffff',
                  padding: '0.85rem',
                  borderRadius: '14px',
                  border: '1px solid rgba(93, 42, 26, 0.16)',
                  textAlign: 'center',
                  flexShrink: 0,
                  margin: '0 auto'
                }}>
                  <QRCodeSVG value={passportUrl} size={136} level="M" includeMargin={false} />
                  <p style={{ margin: '0.45rem 0 0 0', fontSize: '0.66rem', fontWeight: 700, color: 'var(--color-sienna-brown)', letterSpacing: '0.04em' }}>
                    ESCANEAR PASAPORTE
                  </p>
                </div>

                <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.55rem' }}>
                    <Lock size={14} color="var(--color-sienna-brown)" />
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-sienna-brown)' }}>
                      Evidencia Criptográfica Inmutable · Ethereum Sepolia
                    </span>
                  </div>

                  {/* Hash del Documento */}
                  <div style={{ marginBottom: '0.65rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-sienna-brown)' }}>HUELLA SHA-256 DEL DOCUMENTO</span>
                      <button
                        type="button"
                        onClick={() => copyText(canonicalHash, 'hash')}
                        style={{ background: 'none', border: 'none', color: 'var(--color-sienna-brown)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        {copiedKey === 'hash' ? <Check size={12} /> : <Copy size={12} />} {copiedKey === 'hash' ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <div style={{ background: '#fff', borderRadius: '8px', padding: '0.55rem 0.7rem', fontFamily: 'monospace', fontSize: '0.72rem', wordBreak: 'break-all', color: 'var(--color-ink-black)', border: '1px solid rgba(93, 42, 26, 0.14)' }}>
                      {canonicalHash}
                    </div>
                  </div>

                  {/* Smart Contract */}
                  <div style={{ marginBottom: '0.65rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-sienna-brown)' }}>CONTRATO INTELIGENTE (USMDocumentRegistry)</span>
                      <button
                        type="button"
                        onClick={() => copyText(contractAddr, 'contract')}
                        style={{ background: 'none', border: 'none', color: 'var(--color-sienna-brown)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        {copiedKey === 'contract' ? <Check size={12} /> : <Copy size={12} />} {copiedKey === 'contract' ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <div style={{ background: '#fff', borderRadius: '8px', padding: '0.5rem 0.7rem', fontFamily: 'monospace', fontSize: '0.72rem', wordBreak: 'break-all', color: 'var(--color-ink-black)', border: '1px solid rgba(93, 42, 26, 0.14)' }}>
                      {contractAddr}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.75rem', color: 'var(--color-sienna-brown)' }}>
                    <span>
                      {anchoringSilent
                        ? 'Sincronizando anclaje custodial en Sepolia...'
                        : (hasTx ? `TxHash: ${result.txHash.slice(0, 14)}...${result.txHash.slice(-8)}` : 'Verificación pública gratuita (0 Gas · RPC view)')}
                    </span>
                    <a
                      href={explorerHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--color-sienna-brown)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'underline' }}
                    >
                      {hasTx ? 'Etherscan Tx ↗' : 'Etherscan Contrato ↗'}
                    </a>
                  </div>
                </div>
              </div>

              {/* Respaldo Técnico On-Chain · Telemetría en Vivo de la Red Pública Ethereum Sepolia */}
              <div style={{
                marginTop: '1rem',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                padding: '1.1rem 1.25rem',
                background: 'var(--color-fog-white)'
              }}>
                <div style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.85rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Globe size={16} color="var(--color-ink-black)" />
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-ink-black)' }}>
                      Respaldo Técnico On-Chain · Red Pública Ethereum Sepolia
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={runVerification}
                    disabled={recheckingRpc}
                    style={{
                      padding: '0.35rem 0.78rem',
                      borderRadius: 'var(--radius-pill)',
                      border: '1px solid var(--border)',
                      background: '#ffffff',
                      color: 'var(--color-ink-black)',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: recheckingRpc ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem'
                    }}
                  >
                    <RefreshCw size={12} className={recheckingRpc ? 'animate-spin' : undefined} />
                    {recheckingRpc ? 'Consultando nodo...' : 'Comprobar en Vivo'}
                  </button>
                </div>

                {/* Estado Real del Hash en Smart Contract */}
                <div style={{
                  marginBottom: '0.85rem',
                  padding: '0.7rem 0.9rem',
                  borderRadius: '10px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  background: (liveRpcInfo.onChainExists || hasTx) ? 'rgba(16, 185, 129, 0.1)' : 'rgba(217, 119, 6, 0.1)',
                  border: (liveRpcInfo.onChainExists || hasTx) ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(217, 119, 6, 0.35)',
                  color: (liveRpcInfo.onChainExists || hasTx) ? '#065f46' : '#92400e',
                  lineHeight: 1.45
                }}>
                  {(liveRpcInfo.onChainExists || hasTx) ? (
                    <>
                      ✓ Confirmado en Smart Contract Ethereum Sepolia
                      {liveRpcInfo.txBlockNumber ? ` · Bloque de confirmación #${liveRpcInfo.txBlockNumber}` : ''}
                      {hasTx && (
                        <>
                          {' · '}
                          <a
                            href={`${SEPOLIA_EXPLORER_URL}/tx/${result.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: '#065f46', textDecoration: 'underline' }}
                          >
                            Ver TxHash en Etherscan ↗
                          </a>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      ⏳ Guardado en Registro Ministerial — Pendiente de escritura en bloque Sepolia.
                      <span style={{ display: 'block', fontWeight: 400, fontSize: '0.74rem', marginTop: '0.2rem' }}>
                        Para escribir automáticamente nuevas transacciones sin MetaMask, configura `WALLET_PRIVATE_KEY` con saldo Sepolia ETH en Vercel.
                      </span>
                    </>
                  )}
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                  gap: '0.65rem',
                  fontSize: '0.78rem'
                }}>
                  <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.65rem 0.8rem' }}>
                    <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.18rem' }}>
                      Tipo de Red Blockchain
                    </div>
                    <div style={{ fontWeight: 600, color: 'var(--color-ink-black)' }}>
                      Red Pública Descentralizada PoS
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                      Ethereum Sepolia · Chain ID {SEPOLIA_CHAIN_ID}
                    </div>
                  </div>

                  <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.65rem 0.8rem' }}>
                    <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.18rem' }}>
                      Bloque Actual Sepolia (RPC)
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--color-ink-black)', fontFamily: 'monospace' }}>
                      {liveRpcInfo.blockNumber !== null ? `#${Number(liveRpcInfo.blockNumber).toLocaleString('en-US')}` : 'Consultando...'}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                      {liveRpcInfo.checkedAt ? `Verificado ${liveRpcInfo.checkedAt}` : 'Lectura directa sin gas'}
                    </div>
                  </div>

                  <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.65rem 0.8rem' }}>
                    <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.18rem' }}>
                      Documentos en Contrato
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--color-ink-black)', fontFamily: 'monospace' }}>
                      {liveRpcInfo.totalDocumentsCount !== null ? liveRpcInfo.totalDocumentsCount : '—'}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                      {liveRpcInfo.contractDeployed ? 'Bytecode activo en Sepolia ✓' : 'Contrato verificable en Etherscan'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Demostración Antifraude Colapsable (Efecto Avalancha SHA-256 en 1 Clic) */}
              <div style={{ marginTop: '1.25rem', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden', background: '#fff' }}>
                <button
                  type="button"
                  onClick={() => setShowAntifraud((prev) => !prev)}
                  style={{
                    width: '100%', padding: '0.95rem 1.2rem', border: 'none',
                    background: 'var(--color-fog-white)', cursor: 'pointer',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <Sparkles size={16} color="var(--color-sienna-brown)" />
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--color-ink-black)' }}>
                      Prueba Antifraude en Vivo (Efecto Avalancha SHA-256 y Cotejo de Archivo)
                    </span>
                  </div>
                  {showAntifraud ? <ChevronUp size={18} color="var(--color-slate-gray)" /> : <ChevronDown size={18} color="var(--color-slate-gray)" />}
                </button>

                <AnimatePresence initial={false}>
                  {showAntifraud && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div style={{ padding: '1.2rem', borderTop: '1px solid var(--border)' }}>
                        <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                          Comprueba por qué es imposible falsificar este título: altera <strong>1 solo carácter</strong> y observa cómo cambia aproximadamente la mitad de los 256 bits del hash `SHA-256` al instante.
                        </p>

                        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
                          <button
                            type="button"
                            onClick={handleSimulateTamper}
                            style={{
                              padding: '0.55rem 1rem', borderRadius: 'var(--radius-pill)',
                              border: 'none', background: '#b91c1c', color: '#fff',
                              fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: '0.4rem'
                            }}
                          >
                            <AlertTriangle size={14} /> Simular Alteración de 1 Carácter
                          </button>
                          <button
                            type="button"
                            onClick={handleResetTamper}
                            className="btn-ghost"
                            style={{ padding: '0.52rem 0.9rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                          >
                            <RotateCcw size={13} /> Restaurar Original
                          </button>
                          <label style={{
                            padding: '0.52rem 0.95rem', borderRadius: 'var(--radius-pill)',
                            border: '1px solid var(--border)', background: 'var(--color-fog-white)',
                            color: 'var(--color-ink-black)', fontSize: '0.8rem', fontWeight: 600,
                            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
                          }}>
                            <Upload size={13} /> Cotejar PDF/Imagen Física
                            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={handlePhysicalFileCheck} style={{ display: 'none' }} />
                          </label>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.8rem' }}>
                          <div style={{ padding: '0.8rem', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.35)', background: 'rgba(16, 185, 129, 0.04)' }}>
                            <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.7rem', fontWeight: 700, color: '#065f46' }}>HASH ORIGINAL INMUTABLE</p>
                            <div style={{ fontFamily: 'monospace', fontSize: '0.7rem', wordBreak: 'break-all', color: 'var(--color-ink-black)' }}>
                              {origHex || canonicalHash}
                            </div>
                          </div>

                          <div style={{
                            padding: '0.8rem', borderRadius: '10px',
                            border: isTamperActive ? '1px solid rgba(185, 28, 28, 0.4)' : '1px solid var(--border)',
                            background: isTamperActive ? 'rgba(185, 28, 28, 0.05)' : 'var(--color-fog-white)'
                          }}>
                            <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.7rem', fontWeight: 700, color: isTamperActive ? '#b91c1c' : 'var(--text-secondary)' }}>
                              {isTamperActive ? 'HASH RESULTANTE (ADULTERADO)' : 'HASH EN EVALUACIÓN (SIN ALTERACIONES)'}
                            </p>
                            <div style={{ fontFamily: 'monospace', fontSize: '0.7rem', wordBreak: 'break-all' }}>
                              {(tamperedHex || origHex || '').split('').map((ch, idx) => {
                                const diff = isTamperActive && origHex && ch !== origHex[idx];
                                return (
                                  <span
                                    key={idx}
                                    style={diff ? { background: 'rgba(185, 28, 28, 0.22)', color: '#991b1b', fontWeight: 700, borderRadius: '2px' } : undefined}
                                  >
                                    {ch}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {isTamperActive && (
                          <div style={{
                            marginTop: '0.85rem', padding: '0.75rem 1rem', borderRadius: '10px',
                            background: 'rgba(185, 28, 28, 0.08)', border: '1px solid rgba(185, 28, 28, 0.3)',
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem'
                          }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#991b1b', fontFamily: 'monospace' }}>
                              HASH_MISMATCH_TAMPER_DETECTED — DOCUMENTO ADULTERADO
                            </span>
                            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#991b1b' }}>
                              {bitStats.flipped} / {bitStats.total} bits alterados ({bitStats.pct}%)
                            </span>
                          </div>
                        )}

                        {fileCheck && (
                          <div style={{
                            marginTop: '0.8rem', padding: '0.75rem 1rem', borderRadius: '10px',
                            background: fileCheck.matches ? 'rgba(16, 185, 129, 0.08)' : 'rgba(185, 28, 28, 0.08)',
                            border: fileCheck.matches ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(185, 28, 28, 0.3)',
                            fontSize: '0.8rem',
                            color: fileCheck.matches ? '#065f46' : '#991b1b'
                          }}>
                            <strong>{fileCheck.matches ? 'Archivo Coincide ✓' : 'Archivo No Coincide ✕'}</strong> — {fileCheck.name}
                            <div style={{ fontFamily: 'monospace', fontSize: '0.68rem', marginTop: '0.2rem', wordBreak: 'break-all' }}>
                              SHA-256 local: {fileCheck.computed}
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
};

export default PublicPassportVerifier;
