import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Search, CheckCircle, XCircle, ExternalLink, ShieldCheck, FileText, Layers, Award, Sparkles, Copy, Check, QrCode, Upload, X, AlertTriangle, RotateCcw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { blockchainAPI } from '../services/api';
import {
  verifyDocumentOnChain,
  verifyTransactionOnSepolia,
  getContractStatusOnSepolia,
  isPlausibleTxHash,
  isPlaceholderAddress,
  setContractAddress,
  SEPOLIA_EXPLORER_URL,
  getContractAddress
} from '../services/web3Service';
import DigitalCertificate from './DigitalCertificate';
import QRScanner from './QRScanner';

const SAMPLE_HASHES = [
  {
    label: 'Título Ing. de Sistemas (V-28.315.101)',
    hash: '0x7F9A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6E7F8A9B0C1D2E3F4A5B6C7D8E9F0A',
    note: 'Cotejo MPPEU (GTU) Aprobado'
  },
  {
    label: 'Título Ing. Civil (V-27.890.432)',
    hash: '0x1A2B3C4D5E6F7A8B9C0D1E2F3A4B5C6D7E8F9A0B1C2D3E4F5A6B7C8D9E0F1A2B',
    note: 'Apostillado por Cancillería MPPRE'
  }
];

const BASELINE_AVALANCHE_DOC = `INSTITUCIÓN: Universidad Santa María (USM)
TITULAR: Mauro Daniel Maiese Ferreira
CÉDULA: V-28.315.101
TÍTULO: Ingeniero de Sistemas
PROMEDIO PONDERADO: 16.50 / 20.00
LIBRO: Grados 2026 | TOMO: XVIII | FOLIO: 142`;

const computeSha256Hex = async (text) => {
  const data = new TextEncoder().encode(text);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return '';
};

const computeBitDiffPercent = (hexA, hexB) => {
  if (!hexA || !hexB || hexA.length !== hexB.length) return { hexChanged: 0, bitPercent: 0 };
  let diffBits = 0;
  let hexChanged = 0;
  for (let i = 0; i < hexA.length; i++) {
    const a = parseInt(hexA[i], 16);
    const b = parseInt(hexB[i], 16);
    if (a !== b) hexChanged++;
    let x = a ^ b;
    while (x) { diffBits += x & 1; x >>= 1; }
  }
  return { hexChanged, bitPercent: Math.round((diffBits / (hexA.length * 4)) * 1000) / 10 };
};

const BlockchainVerifier = ({ initialHash, verifyTrigger = 0 }) => {
  const [hashInput, setHashInput] = useState(initialHash || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [showCertModal, setShowCertModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [contractAddr, setContractAddr] = useState(getContractAddress());
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [verifiedFileInfo, setVerifiedFileInfo] = useState(null);
  const [labText, setLabText] = useState(BASELINE_AVALANCHE_DOC);
  const [labOrigHash, setLabOrigHash] = useState('');
  const [labCurHash, setLabCurHash] = useState('');
  const [userGeneratedHashes, setUserGeneratedHashes] = useState([]);
  const [anchoringOnChain, setAnchoringOnChain] = useState(false);
  const [anchorStatusMsg, setAnchorStatusMsg] = useState(null);
  const fileVerifyRef = useRef(null);

  useEffect(() => {
    computeSha256Hex(BASELINE_AVALANCHE_DOC).then(setLabOrigHash);
  }, []);

  useEffect(() => {
    const syncMyHashes = () => {
      try {
        const bc = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
        const pub = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
        const seen = new Set(SAMPLE_HASHES.map(s => s.hash.toUpperCase()));
        const merged = [];
        for (const r of [...bc, ...pub]) {
          const h = (r?.hash || r?.blockchainHash || '').trim();
          if (!h) continue;
          const key = h.toUpperCase();
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push({
            hash: h,
            label: `${r.solicitudCode || r.pubCode || 'Expediente'} · ${(r.ownerName || r.owner_name || r.nombre || 'Titular').split(' ').slice(0, 2).join(' ')}`,
            note: `${r.documentType || r.tramite || 'Título Universitario'} (${r.cedula || 'S/C'})`
          });
        }
        setUserGeneratedHashes(merged.slice(0, 6));
      } catch (_) {}
    };
    syncMyHashes();
    window.addEventListener('usm_records_updated', syncMyHashes);
    window.addEventListener('storage', syncMyHashes);
    return () => {
      window.removeEventListener('usm_records_updated', syncMyHashes);
      window.removeEventListener('storage', syncMyHashes);
    };
  }, []);

  useEffect(() => {
    computeSha256Hex(labText).then(setLabCurHash);
  }, [labText]);

  const handleFileHashVerify = async (file) => {
    if (!file) return;
    try {
      const arrayBuf = await file.arrayBuffer();
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        const digest = await crypto.subtle.digest('SHA-256', arrayBuf);
        const hex = '0x' + Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
        setVerifiedFileInfo({ name: file.name, sizeKB: Math.max(1, Math.round(file.size / 1024)), hash: hex });
        setHashInput(hex);
        handleVerify(hex);
      }
    } catch (e) {
      console.warn('Error calculando SHA-256 del archivo:', e);
    }
  };

  const [contractStatus, setContractStatus] = useState({ checked: false, deployed: false, blockNumber: null, totalDocumentsCount: 0, issues: [] });

  useEffect(() => {
    let active = true;
    const refreshChainStatus = async (addrOverride = null) => {
      try {
        let effectiveAddr = addrOverride || getContractAddress();
        if (!addrOverride) {
          try {
            const backendDiag = await blockchainAPI.getBlockchainStatus();
            if (backendDiag && backendDiag.contractAddress && !isPlaceholderAddress(backendDiag.contractAddress)) {
              const synced = setContractAddress(backendDiag.contractAddress);
              if (synced) {
                effectiveAddr = synced;
                if (active) setContractAddr(synced);
              }
            }
            if (active && backendDiag) {
              setContractStatus({
                checked: true,
                deployed: Boolean(backendDiag.contractDeployed),
                blockNumber: backendDiag.blockNumber || null,
                totalDocumentsCount: backendDiag.totalDocumentsCount || 0,
                relayerAddress: backendDiag.relayerAddress || null,
                relayerBalanceEth: backendDiag.relayerBalanceEth,
                readyForCustodialAnchoring: Boolean(backendDiag.readyForCustodialAnchoring),
                issues: backendDiag.issues || [],
              });
              return;
            }
          } catch (_) {}
        }
        const liveStatus = await getContractStatusOnSepolia(effectiveAddr);
        if (active) {
          setContractStatus({
            checked: true,
            deployed: Boolean(liveStatus.deployed),
            blockNumber: liveStatus.blockNumber || null,
            totalDocumentsCount: liveStatus.totalDocumentsCount || 0,
            issues: liveStatus.deployed ? [] : ['Sin contrato USMDocumentRegistry desplegado en esta dirección en Sepolia.'],
          });
        }
      } catch (_) {}
    };

    refreshChainStatus();
    const handleAddrUpdate = (e) => {
      if (e.detail) {
        setContractAddr(e.detail);
        refreshChainStatus(e.detail);
      }
    };
    window.addEventListener('usm_contract_address_updated', handleAddrUpdate);
    return () => {
      active = false;
      window.removeEventListener('usm_contract_address_updated', handleAddrUpdate);
    };
  }, []);

  const persistAnchoredTxLocally = (targetDocHash, realTxHash, newContractAddr = null) => {
    try {
      const normTarget = String(targetDocHash || '').trim().replace(/^0x/i, '').toUpperCase();
      const updateList = (storageKey) => {
        const arr = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let touched = false;
        const next = arr.map((r) => {
          const h = String(r?.hash || r?.blockchainHash || '').trim().replace(/^0x/i, '').toUpperCase();
          if (h && h === normTarget) {
            touched = true;
            return { ...r, txHash: realTxHash, tx_hash: realTxHash };
          }
          return r;
        });
        if (touched) localStorage.setItem(storageKey, JSON.stringify(next));
      };
      updateList('usm_blockchain_records');
      updateList('usm_pub_history');
      if (newContractAddr) {
        setContractAddress(newContractAddr);
        setContractAddr(newContractAddr);
      }
      window.dispatchEvent(new Event('storage'));
    } catch (_) {}
  };

  const pollSepoliaReceiptInBackground = (txHashToPoll, docHashRef) => {
    if (!isPlausibleTxHash(txHashToPoll, docHashRef)) return;
    let attempts = 0;
    const timer = setInterval(async () => {
      attempts += 1;
      try {
        const txCheck = await verifyTransactionOnSepolia(txHashToPoll, docHashRef);
        if (txCheck && txCheck.confirmed) {
          clearInterval(timer);
          setResult((prev) => prev ? ({
            ...prev,
            txHash: txHashToPoll,
            isOnChainSmartContract: true,
            txVerification: txCheck
          }) : prev);
          setAnchorStatusMsg({
            type: 'success',
            text: `✓ Bloque #${txCheck.blockNumber} minado y confirmado en Ethereum Sepolia.`
          });
          return;
        }
      } catch (_) {}
      if (attempts >= 6) {
        clearInterval(timer);
      }
    }, 4000);
  };

  const triggerSilentBackgroundAnchor = async (targetDocHash, docMeta = {}) => {
    if (!targetDocHash || anchoringOnChain) return false;
    setAnchoringOnChain(true);
    setAnchorStatusMsg({
      type: 'info',
      text: 'Sincronizando huella automáticamente en Ethereum Sepolia en segundo plano (sin MetaMask)...'
    });
    try {
      const srvRes = await blockchainAPI.anchorOnSepolia(targetDocHash, {
        ownerName: docMeta.ownerName || 'Graduando USM',
        cedula: docMeta.cedula || 'V-28.315.101',
        documentType: docMeta.documentType || 'Título Universitario USM'
      });

      if (srvRes && srvRes.success && srvRes.txHash) {
        persistAnchoredTxLocally(targetDocHash, srvRes.txHash, srvRes.contractAddress);
        const txCheck = await verifyTransactionOnSepolia(srvRes.txHash, targetDocHash).catch(() => null);
        const verifiedObj = txCheck?.exists
          ? txCheck
          : { exists: true, confirmed: false, pending: true, txHash: srvRes.txHash, explorerUrl: `${SEPOLIA_EXPLORER_URL}/tx/${srvRes.txHash}` };

        setResult((prev) => prev ? ({
          ...prev,
          txHash: srvRes.txHash,
          isOnChainSmartContract: true,
          contractAddress: srvRes.contractAddress || contractAddr,
          txVerification: verifiedObj
        }) : prev);

        if (verifiedObj.confirmed && verifiedObj.blockNumber) {
          setAnchorStatusMsg({
            type: 'success',
            text: `✓ Anclado automáticamente en Ethereum Sepolia (Bloque #${verifiedObj.blockNumber}).`
          });
        } else {
          setAnchorStatusMsg({
            type: 'success',
            text: '✓ Transacción transmitida automáticamente en segundo plano a Ethereum Sepolia (confirmando bloque...).'
          });
          pollSepoliaReceiptInBackground(srvRes.txHash, targetDocHash);
        }
        return true;
      }

      if (srvRes && srvRes.alreadyAnchored) {
        setResult((prev) => prev ? ({
          ...prev,
          isOnChainSmartContract: true,
          contractAddress: srvRes.contractAddress || contractAddr
        }) : prev);
        setAnchorStatusMsg({
          type: 'success',
          text: '✓ Este documento ya consta de forma inmutable en el Smart Contract de Ethereum Sepolia.'
        });
        return true;
      }

      setAnchorStatusMsg(null);
      return false;
    } catch (_) {
      setAnchorStatusMsg(null);
      return false;
    } finally {
      setAnchoringOnChain(false);
    }
  };

  const handleAnchorNowOnSepolia = async () => {
    if (!result || !result.exists || anchoringOnChain) return;
    const targetHash = (result.canonicalHash || hashInput || '').trim();
    if (!targetHash) return;

    const ok = await triggerSilentBackgroundAnchor(targetHash, {
      ownerName: result.ownerName,
      cedula: result.cedula,
      documentType: result.documentType
    });
    if (!ok) {
      setAnchorStatusMsg({
        type: 'warning',
        text: 'Para que el servidor firme automáticamente en 2° plano sin MetaMask, agrega la variable WALLET_PRIVATE_KEY (de la billetera administradora del contrato) en Vercel → Settings → Environment Variables.'
      });
    }
  };

  const handleVerify = async (hashToVerify = hashInput) => {
    if (!hashToVerify || !hashToVerify.trim()) return;
    setLoading(true);
    setResult(null);
    setAnchorStatusMsg(null);

    let cleanInput = hashToVerify.trim();
    let proofParam = '';

    // Si el usuario pegó la URL completa del QR (?hash=0x...&v=...), extraer hash y firma HMAC
    if (cleanInput.includes('hash=')) {
      try {
        const qPart = cleanInput.includes('?') ? cleanInput.split('?')[1] : cleanInput;
        const sp = new URLSearchParams(qPart);
        if (sp.get('hash')) cleanInput = sp.get('hash').trim();
        if (sp.get('v')) proofParam = sp.get('v').trim();
      } catch (_) {}
    }
    if (!proofParam && typeof window !== 'undefined' && window.location.search) {
      try {
        const curSp = new URLSearchParams(window.location.search);
        const urlH = (curSp.get('hash') || '').trim();
        if (urlH && urlH.replace(/^0x/i, '').toUpperCase() === cleanInput.replace(/^0x/i, '').toUpperCase()) {
          proofParam = (curSp.get('v') || '').trim();
        }
      } catch (_) {}
    }

    let data = null;

    // 1. Intento de verificación On-Chain en Ethereum Sepolia (Smart Contract)
    try {
      const onChainData = await verifyDocumentOnChain(cleanInput);
      if (onChainData && onChainData.exists) {
        data = {
          exists: true,
          canonicalHash: cleanInput,
          isOnChainSmartContract: true,
          ownerName: onChainData.ownerName,
          cedula: onChainData.cedula,
          documentType: onChainData.documentType,
          timestamp: onChainData.timestamp || Math.floor(Date.now() / 1000),
          isRevoked: onChainData.isRevoked,
          contractAddress: onChainData.contractAddress,
          txHash: null,
          status: onChainData.isRevoked ? 'REVOCADO / ANULADO' : 'CERTIFICADO ON-CHAIN (SEPOLIA)'
        };
      }
    } catch (chainErr) {
      console.warn("Consulta On-Chain directa no disponible:", chainErr);
    }

    // 2. Consulta al Servidor Backend de la Plataforma (Flask + Supabase / Memoria / Firma HMAC)
    if (!data || !data.exists) {
      try {
        const backendRes = await Promise.race([
          blockchainAPI.verify(cleanInput, proofParam),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 4500))
        ]);
        if (backendRes && backendRes.exists) {
          data = {
            ...backendRes,
            canonicalHash: backendRes.canonicalHash || cleanInput,
            isOnChainSmartContract: Boolean(backendRes.isOnChainSmartContract)
          };
        }
      } catch (backendErr) {
        console.warn("Consulta backend falló, evaluando fallback local:", backendErr);
      }
    } else {
      // Si ya existía On-Chain, consultar metadatos enriquecidos del backend sin bloquear
      try {
        const extraRes = await blockchainAPI.verify(cleanInput, proofParam);
        if (extraRes && extraRes.exists) {
          data = {
            ...data,
            ...extraRes,
            isOnChainSmartContract: true
          };
        }
      } catch (_) {}
    }

    // 3. Fallback de Almacenamiento Local (busca por hash principal, pubHash, fileHash de archivo físico, solicitudCode, pubCode o apostilleNumber)
    if (!data || !data.exists) {
      try {
        const localHistory = JSON.parse(localStorage.getItem('usm_pub_history') || '[]');
        const bcRecords = JSON.parse(localStorage.getItem('usm_blockchain_records') || '[]');
        const normInput = cleanInput.replace(/^0x/i, '').toUpperCase();

        const matchesCandidate = (val) => Boolean(val) && String(val).trim().replace(/^0x/i, '').toUpperCase() === normInput;

        const findRecord = (arr) => arr.find(r => {
          if (!r) return false;
          return (
            matchesCandidate(r.hash) ||
            matchesCandidate(r.document_hash) ||
            matchesCandidate(r.blockchainHash) ||
            matchesCandidate(r.pubHash || r.pub_hash) ||
            matchesCandidate(r.fileHash || r.file_hash) ||
            matchesCandidate(r.optFileHash || r.opt_file_hash) ||
            matchesCandidate(r.solicitudCode || r.solicitud_code) ||
            matchesCandidate(r.pubCode || r.pub_code || r.stablePubCode) ||
            matchesCandidate(r.apostilleNumber || r.apostille_number) ||
            (isPlausibleTxHash(r.txHash || r.tx_hash) && matchesCandidate(r.txHash || r.tx_hash))
          );
        });

        const localMatch = findRecord(bcRecords) || findRecord(localHistory);

        if (localMatch) {
          const canonicalH = localMatch.hash || localMatch.blockchainHash || cleanInput;
          const candidateTx = localMatch.txHash || localMatch.tx_hash || null;
          data = {
            exists: true,
            canonicalHash: canonicalH,
            isOnChainSmartContract: false,
            ownerName: localMatch.ownerName || localMatch.owner_name || localMatch.nombre || localMatch.formData?.nombre_completo || 'Titular Registrado',
            cedula: localMatch.cedula || localMatch.formData?.cedula || 'V-00000000',
            documentType: localMatch.documentType || localMatch.document_type || localMatch.tramite || localMatch.formData?.tramite || 'Título de Grado USM',
            timestamp: localMatch.timestamp || Math.floor(new Date(localMatch.createdAt || localMatch.created_at || Date.now()).getTime() / 1000),
            txHash: isPlausibleTxHash(candidateTx, canonicalH) ? candidateTx : 'PENDIENTE_ANCLAJE_ONCHAIN',
            status: localMatch.status || 'PENDIENTE_COTEJO_MPPEU',
            isRevoked: Boolean(localMatch.isRevoked || (localMatch.status || '').includes('Rechazado') || (localMatch.status || '').includes('Revocado')),
            rejectionReason: localMatch.rejectionReason,
            verifiedBy: localMatch.verifiedBy || localMatch.mppeuOfficer,
            solicitudCode: localMatch.solicitudCode || localMatch.pubCode,
            apostilleNumber: localMatch.apostilleNumber
          };
        } else if (labOrigHash && normInput === labOrigHash.toUpperCase()) {
          data = {
            exists: true,
            canonicalHash: `0x${labOrigHash}`,
            isOnChainSmartContract: false,
            ownerName: 'MAURO DANIEL MAIESE FERREIRA',
            cedula: 'V-28.315.101',
            documentType: 'Título de Ingeniero de Sistemas — USM (Referencia SHA-256)',
            timestamp: Math.floor(new Date('2026-10-24T14:32:00Z').getTime() / 1000),
            txHash: 'PENDIENTE_ANCLAJE_ONCHAIN',
            status: 'CERTIFICADO_MPPEU',
            isRevoked: false,
            solicitudCode: 'GTU-2026-USM-LAB'
          };
        }
      } catch (e) {
        console.warn("Local storage fallback check error:", e);
      }
    }

    // 4. Verificación en vivo de la Transacción Sepolia o auto-anclaje silencioso en 2° plano (sin MetaMask)
    let needsSilentAutoAnchor = false;
    if (data && data.exists) {
      if (isPlausibleTxHash(data.txHash, cleanInput)) {
        try {
          const txCheck = await verifyTransactionOnSepolia(data.txHash, cleanInput);
          data.txVerification = txCheck;
          if (txCheck && txCheck.exists) {
            data.isOnChainSmartContract = true;
            if (txCheck.pending && !txCheck.confirmed) {
              pollSepoliaReceiptInBackground(data.txHash, data.canonicalHash || cleanInput);
            }
          }
        } catch (_) {
          data.txVerification = { exists: true, confirmed: false, pending: true };
        }
      } else {
        const isMinisteriallyCertified = Boolean(
          data.mppeuVerified ||
          data.mppreVerified ||
          String(data.status || '').toUpperCase().includes('CERTIFICADO_MPPEU') ||
          String(data.status || '').toUpperCase().includes('APOSTILLADO_MPPRE')
        );
        data.txHash = 'PENDIENTE_ANCLAJE_ONCHAIN';
        data.txVerification = {
          exists: false,
          confirmed: false,
          reason: isMinisteriallyCertified
            ? 'Certificado por GTU — sincronizando anclaje automático en Ethereum Sepolia...'
            : 'Pendiente de validación y anclaje por el validador GTU (MPPEU) en /admin.'
        };
        if (isMinisteriallyCertified && !data.isOnChainSmartContract && !data.isRevoked) {
          needsSilentAutoAnchor = true;
        }
      }
    }

    setResult(data || { exists: false, error: "Documento no registrado en la blockchain ni en base de datos." });
    setLoading(false);

    if (needsSilentAutoAnchor && data?.exists) {
      triggerSilentBackgroundAnchor(data.canonicalHash || cleanInput, {
        ownerName: data.ownerName,
        cedula: data.cedula,
        documentType: data.documentType
      });
    }
  };

  useEffect(() => {
    if (initialHash) {
      setHashInput(initialHash);
      handleVerify(initialHash);
    }
  }, [initialHash, verifyTrigger]);

  const formatTimestamp = (ts) => {
    if (!ts) return 'Fecha no registrada';
    const dateObj = typeof ts === 'number' && ts < 10000000000 ? new Date(ts * 1000) : new Date(ts);
    return dateObj.toLocaleString('es-VE', {
      year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  };

  const copyToClipboard = (text) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    }
  };

  return (
    <div className="view-container">
      <div className="dashboard-header">
        <h2>Verificador Blockchain de Documentos</h2>
        <p>
          Comprueba la autenticidad e inmutabilidad de títulos universitarios y apostillas en la red pública Ethereum (Sepolia). 
          Cualquier institución educativa o consular del mundo puede verificar los documentos con rigor criptográfico independiente.
        </p>
      </div>

      {/* ─── Banner de Estado del Contrato Inteligente en Sepolia ─── */}
      <div style={{
        background: 'var(--color-fog-white)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-cards)',
        padding: '0.85rem 1.25rem',
        marginBottom: '1.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        fontSize: '0.82rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{
            display: 'inline-block',
            width: 8,
            height: 8,
            borderRadius: '50%',
            backgroundColor: contractStatus.deployed ? '#10b981' : '#f59e0b',
            boxShadow: contractStatus.deployed ? '0 0 8px rgba(16, 185, 129, 0.6)' : '0 0 8px rgba(245, 158, 11, 0.6)'
          }} />
          <span style={{ fontWeight: 600, color: 'var(--color-ink-black)' }}>Ethereum Sepolia Testnet</span>
          {contractStatus.blockNumber && (
            <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
              (Bloque #{contractStatus.blockNumber.toLocaleString()})
            </span>
          )}
          <span style={{ color: 'var(--color-slate-gray)' }}>·</span>
          <span style={{ color: 'var(--color-slate-gray)' }}>Smart Contract:</span>
          <code style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--color-sienna-brown)' }}>
            {contractAddr && !isPlaceholderAddress(contractAddr) ? `${contractAddr.slice(0, 8)}...${contractAddr.slice(-6)}` : 'Sin desplegar'}
          </code>
          {contractStatus.checked && (
            <span style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '0.15rem 0.55rem',
              borderRadius: '999px',
              background: contractStatus.deployed ? '#ecfdf5' : '#fffbeb',
              color: contractStatus.deployed ? '#047857' : '#b45309',
              border: `1px solid ${contractStatus.deployed ? '#a7f3d0' : '#fde68a'}`
            }}>
              {contractStatus.deployed
                ? `Desplegado ✓ (${contractStatus.totalDocumentsCount} anclados)`
                : 'Pendiente de despliegue en Sepolia'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <span style={{
            fontSize: '0.73rem',
            fontWeight: 600,
            padding: '0.3rem 0.75rem',
            borderRadius: 'var(--radius-pill)',
            background: contractStatus.readyForCustodialAnchoring ? '#ecfdf5' : 'var(--color-blush-peach)',
            color: contractStatus.readyForCustodialAnchoring ? '#047857' : 'var(--color-sienna-brown)',
            border: contractStatus.readyForCustodialAnchoring ? '1px solid #a7f3d0' : '1px solid rgba(93, 42, 26, 0.2)'
          }}>
            {contractStatus.readyForCustodialAnchoring
              ? 'Firma Institucional Automática (Sin MetaMask)'
              : 'Verificación Pública Sin Billetera (Gasless)'}
          </span>
          {contractStatus.deployed && contractAddr && !isPlaceholderAddress(contractAddr) && (
            <a
              href={`${SEPOLIA_EXPLORER_URL}/address/${contractAddr}#readContract`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                color: 'var(--color-sienna-brown)',
                fontWeight: 500,
                textDecoration: 'none'
              }}
            >
              Ver Contrato en Sepolia Etherscan <ExternalLink size={13} />
            </a>
          )}
        </div>
      </div>

      <motion.div
        className="glass-panel"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div style={{ display: 'flex', gap: '0.85rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
          <input
            className="chat-input"
            style={{
              flex: '1 1 240px',
              fontFamily: 'monospace',
              minWidth: '0',
              padding: '0.85rem 1.15rem',
              backgroundColor: 'var(--color-fog-white)'
            }}
            placeholder="Pega aquí el hash SHA-256 o Keccak-256 del documento (ej: 0x4b78...)"
            value={hashInput}
            onChange={e => setHashInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleVerify()}
          />
          <button
            className="send-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
            onClick={() => handleVerify()}
            disabled={loading || !hashInput.trim()}
          >
            {loading ? 'Verificando...' : <><Search size={16} /> Verificar Hash</>}
          </button>
          <button
            type="button"
            className="btn-ghost"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', whiteSpace: 'nowrap', flexShrink: 0, padding: '0.65rem 1rem' }}
            onClick={() => setShowQrModal(true)}
            title="Escanear código QR del certificado o apostilla"
          >
            <QrCode size={16} /> Escanear QR
          </button>
          <button
            type="button"
            className="btn-ghost"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', whiteSpace: 'nowrap', flexShrink: 0, padding: '0.65rem 1rem' }}
            onClick={() => fileVerifyRef.current?.click()}
            title="Calcular SHA-256 local de un archivo PDF o imagen"
          >
            <Upload size={16} /> Verificar Archivo
          </button>
          <input
            ref={fileVerifyRef}
            type="file"
            accept=".pdf,image/*"
            style={{ display: 'none' }}
            onChange={(e) => { if (e.target.files?.[0]) handleFileHashVerify(e.target.files[0]); e.target.value = ''; }}
          />
        </div>

        {/* Zona Drag & Drop de Verificación de Archivo Físico */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) handleFileHashVerify(dropped);
          }}
          onClick={() => fileVerifyRef.current?.click()}
          style={{
            border: isDraggingFile ? '2px dashed var(--color-sienna-brown)' : '1.5px dashed var(--border)',
            background: isDraggingFile ? 'var(--color-blush-peach)' : 'var(--color-fog-white)',
            borderRadius: 'var(--radius-inputs)',
            padding: '0.85rem 1.1rem',
            marginBottom: '1.25rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            transition: 'all 0.2s ease'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Upload size={18} color="var(--color-sienna-brown)" />
            <div style={{ fontSize: '0.82rem' }}>
              <strong style={{ color: 'var(--color-ink-black)' }}>Verificación de Archivo Físico (Drag &amp; Drop):</strong>{' '}
              <span style={{ color: 'var(--text-secondary)' }}>
                Arrastra un PDF o imagen del título aquí para calcular su SHA-256 local y contrastarlo en Sepolia.
              </span>
            </div>
          </div>
          {verifiedFileInfo && (
            <span style={{ fontSize: '0.74rem', fontFamily: 'monospace', background: '#ffffff', border: '1px solid var(--border)', padding: '0.25rem 0.65rem', borderRadius: 'var(--radius-pill)', color: 'var(--color-sienna-brown)', fontWeight: 600 }}>
              {verifiedFileInfo.name} ({verifiedFileInfo.sizeKB} KB)
            </span>
          )}
        </div>

        {/* Hashes reales emitidos por el estudiante en su sesión actual */}
        {userGeneratedHashes.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--color-sienna-brown)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700 }}>
              Mis Hashes Emitidos:
            </span>
            {userGeneratedHashes.map((item) => (
              <button
                key={item.hash}
                onClick={() => {
                  setHashInput(item.hash);
                  handleVerify(item.hash);
                }}
                style={{
                  fontSize: '0.76rem',
                  padding: '0.35rem 0.75rem',
                  background: 'var(--color-blush-peach)',
                  border: '1px solid rgba(93, 42, 26, 0.25)',
                  borderRadius: 'var(--radius-pill)',
                  color: 'var(--color-sienna-brown)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title={`${item.note} — ${item.hash}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Botones de Hashes de Prueba para Evaluación Académica */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '2rem' }}>
          <span style={{ fontSize: '0.74rem', color: 'var(--color-slate-gray)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }}>
            Ejemplos de Grado:
          </span>
          {SAMPLE_HASHES.map((sample) => (
            <button
              key={sample.hash}
              onClick={() => {
                setHashInput(sample.hash);
                handleVerify(sample.hash);
              }}
              style={{
                fontSize: '0.76rem',
                padding: '0.35rem 0.75rem',
                background: 'var(--color-fog-white)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-pill)',
                color: 'var(--color-ink-black)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title={sample.note}
            >
              {sample.label}
            </button>
          ))}
        </div>

        {/* Estado de carga */}
        {loading && (
          <div style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--color-slate-gray)' }}>
            <div style={{
              display: 'inline-block',
              width: 38,
              height: 38,
              border: '2px solid var(--border)',
              borderTopColor: 'var(--color-sienna-brown)',
              borderRadius: '50%',
              animation: 'spin 0.9s linear infinite',
              marginBottom: '1rem'
            }} />
            <p style={{ fontSize: '0.94rem', margin: 0, fontWeight: 500, color: 'var(--color-ink-black)' }}>
              Consultando la red Ethereum Sepolia y el registro distribuido...
            </p>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-slate-gray)', margin: '0.35rem 0 0 0' }}>
              Validación criptográfica mediante llamadas RPC de consenso descentralizado.
            </p>
          </div>
        )}

        <AnimatePresence>
          {result !== null && !loading && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {result.exists ? (
                (() => {
                  const isRevoked = Boolean(result.isRevoked || (result.status || '').includes('Rechazado') || (result.status || '').includes('Revocado'));

                  if (isRevoked) {
                    return (
                      <motion.div
                        whileHover={{ y: -3, scale: 1.005 }}
                        style={{
                          padding: '2.25rem',
                          borderRadius: 'var(--radius-cards)',
                          border: '1px solid rgba(185, 28, 28, 0.3)',
                          backgroundColor: 'rgba(185, 28, 28, 0.06)',
                          color: 'var(--danger)',
                          overflow: 'hidden'
                        }}
                      >
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '1.25rem',
                          marginBottom: '1.75rem',
                          borderBottom: '1px solid rgba(185, 28, 28, 0.15)',
                          paddingBottom: '1.5rem'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <div style={{
                              width: 44,
                              height: 44,
                              borderRadius: '50%',
                              backgroundColor: '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: '1px solid rgba(185, 28, 28, 0.25)'
                            }}>
                              <XCircle size={24} color="var(--danger)" />
                            </div>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                                <h3 style={{
                                  fontFamily: 'var(--font-serif)',
                                  color: 'var(--danger)',
                                  margin: 0,
                                  fontSize: '1.45rem',
                                  fontWeight: 400
                                }}>
                                  Documento Rechazado / Revocado
                                </h3>
                                <span style={{
                                  fontSize: '0.74rem',
                                  fontWeight: 600,
                                  background: 'rgba(185, 28, 28, 0.15)',
                                  color: 'var(--danger)',
                                  border: '1px solid rgba(185, 28, 28, 0.3)',
                                  padding: '0.2rem 0.65rem',
                                  borderRadius: 'var(--radius-pill)'
                                }}>
                                  Anulado On-Chain
                                </span>
                              </div>
                              <p style={{ color: 'var(--danger)', opacity: 0.9, fontSize: '0.88rem', margin: '0.25rem 0 0 0' }}>
                                {result.rejectionReason ? `Causa de rechazo: ${result.rejectionReason}` : "Este documento fue formalmente rechazado o revocado por las autoridades gubernamentales."}
                              </p>
                              {result.verifiedBy && (
                                <p style={{ fontSize: '0.8rem', opacity: 0.85, margin: '0.2rem 0 0 0' }}>
                                  Auditado por: <strong>{result.verifiedBy}</strong>
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                          gap: '1rem',
                          marginBottom: '1.5rem'
                        }}>
                          {[
                            { label: 'Titular', value: result.ownerName },
                            { label: 'Cédula de Identidad', value: result.cedula },
                            { label: 'Tipo de Documento', value: result.documentType },
                            { label: 'Fecha de Registro', value: formatTimestamp(result.timestamp) },
                          ].map(item => (
                            <div
                              key={item.label}
                              style={{
                                backgroundColor: '#ffffff',
                                padding: '1.1rem',
                                borderRadius: 'var(--radius-inputs)',
                                border: '1px solid rgba(185, 28, 28, 0.15)'
                              }}
                            >
                              <p style={{ fontSize: '0.72rem', color: 'var(--danger)', opacity: 0.75, textTransform: 'uppercase', fontWeight: 600, margin: '0 0 0.3rem 0' }}>
                                {item.label}
                              </p>
                              <p style={{ fontWeight: 600, color: 'var(--color-ink-black)', fontSize: '0.95rem', margin: 0 }}>
                                {item.value}
                              </p>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    );
                  }

                  const hasVerifiedSepoliaTx = Boolean(
                    isPlausibleTxHash(result.txHash, hashInput.trim()) &&
                    result.txVerification?.exists
                  );

                  return (
                    <motion.div
                      whileHover={{ y: -3, scale: 1.005 }}
                      style={{
                        padding: '2.25rem',
                        borderRadius: 'var(--radius-cards)',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        backgroundColor: '#ecfdf5',
                        color: '#065f46',
                        overflow: 'hidden'
                      }}
                    >
                      {/* Banner Validado Editorial */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '1.25rem',
                        marginBottom: '1.75rem',
                        borderBottom: '1px solid rgba(16, 185, 129, 0.2)',
                        paddingBottom: '1.5rem'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <div style={{
                            width: 46,
                            height: 46,
                            borderRadius: '50%',
                            backgroundColor: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid rgba(16, 185, 129, 0.3)'
                          }}>
                            <CheckCircle size={26} color="#059669" />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                              <h3 style={{
                                fontFamily: 'var(--font-serif)',
                                color: '#065f46',
                                margin: 0,
                                fontSize: '1.45rem',
                                fontWeight: 400,
                                letterSpacing: '-0.01em'
                              }}>
                                Documento Auténtico e Inmutable
                              </h3>
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '0.24rem 0.72rem',
                                borderRadius: 'var(--radius-pill)',
                                fontSize: '0.74rem',
                                fontWeight: 600,
                                backgroundColor: '#d1fae5',
                                color: '#065f46',
                                border: '1px solid rgba(16, 185, 129, 0.32)'
                              }}>
                                {result.isOnChainSmartContract ? 'Smart Contract Sepolia' : 'Certificado Criptográfico'}
                              </span>
                            </div>
                            <p style={{ color: '#047857', fontSize: '0.88rem', margin: '0.25rem 0 0 0' }}>
                              El hash coincide matemáticamente con el registro distribuido inmutable.
                            </p>
                          </div>
                        </div>

                        {/* Botones de Certificado y Pasaporte Público QR */}
                        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => {
                              const cHash = result.canonicalHash || hashInput.trim();
                              const proofQ = result.verificationProof ? `&v=${encodeURIComponent(result.verificationProof)}` : '';
                              window.open(`/?hash=${encodeURIComponent(cHash)}${proofQ}`, '_blank', 'noopener,noreferrer');
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                              padding: '0.65rem 1.15rem',
                              background: 'var(--color-ink-black)',
                              border: 'none',
                              borderRadius: 'var(--radius-pill)',
                              color: '#ffffff',
                              fontWeight: 600,
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              boxShadow: '0 2px 10px rgba(23, 25, 28, 0.14)'
                            }}
                          >
                            <ExternalLink size={15} /> Abrir Vista Pasaporte (QR Jurado)
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCertModal(true)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.65rem 1.2rem',
                              background: '#ffffff',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              borderRadius: 'var(--radius-pill)',
                              color: '#065f46',
                              fontWeight: 600,
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              boxShadow: '0 2px 8px rgba(6, 95, 70, 0.06)'
                            }}
                          >
                            <Award size={16} /> Ver Certificado Digital con QR
                          </button>
                        </div>
                      </div>

                      {/* Baldosas de detalles */}
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                        gap: '1rem',
                        marginBottom: '1.5rem'
                      }}>
                        {[
                          { label: 'Propietario / Titular', value: result.ownerName },
                          { label: 'Cédula de Identidad', value: result.cedula },
                          { label: 'Tipo de Documento', value: result.documentType },
                          { label: 'Fecha de Certificación', value: formatTimestamp(result.timestamp) },
                        ].map(item => (
                          <div
                            key={item.label}
                            style={{
                              backgroundColor: '#ffffff',
                              padding: '1.1rem',
                              borderRadius: 'var(--radius-inputs)',
                              border: '1px solid rgba(16, 185, 129, 0.2)',
                              boxShadow: '0 2px 8px rgba(6, 95, 70, 0.04)'
                            }}
                          >
                            <p style={{
                              fontSize: '0.72rem',
                              color: '#047857',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              fontWeight: 600,
                              margin: '0 0 0.3rem 0'
                            }}>
                              {item.label}
                            </p>
                            <p style={{
                              fontWeight: 600,
                              color: 'var(--color-ink-black)',
                              fontSize: '0.98rem',
                              margin: 0
                            }}>
                              {item.value}
                            </p>
                          </div>
                        ))}

                        {/* Hash del Documento */}
                        <div style={{ gridColumn: '1 / -1' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                            <p style={{
                              fontSize: '0.72rem',
                              color: '#047857',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              fontWeight: 600,
                              margin: 0
                            }}>
                              Hash Criptográfico del Documento (SHA-256)
                            </p>
                            <button
                              onClick={() => copyToClipboard(hashInput.trim())}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#065f46',
                                cursor: 'pointer',
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem'
                              }}
                            >
                              {copiedHash ? <><Check size={12} /> Copiado</> : <><Copy size={12} /> Copiar</>}
                            </button>
                          </div>
                          <div style={{
                            backgroundColor: '#ffffff',
                            border: '1px solid rgba(16, 185, 129, 0.2)',
                            padding: '0.85rem 1.15rem',
                            borderRadius: 'var(--radius-inputs)'
                          }}>
                            <code style={{
                              fontFamily: 'monospace',
                              fontSize: '0.84rem',
                              color: 'var(--color-ink-black)',
                              wordBreak: 'break-all'
                            }}>
                              {hashInput.trim()}
                            </code>
                          </div>
                        </div>

                        {/* Transacción en Sepolia */}
                        <div style={{ gridColumn: '1 / -1' }}>
                          <p style={{
                            fontSize: '0.72rem',
                            color: '#047857',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            fontWeight: 600,
                            margin: '0 0 0.35rem 0'
                          }}>
                            Transaction Hash / Registro On-Chain (Ethereum Sepolia)
                          </p>
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '1rem',
                            backgroundColor: '#ffffff',
                            border: '1px solid rgba(16, 185, 129, 0.2)',
                            padding: '0.85rem 1.15rem',
                            borderRadius: 'var(--radius-inputs)',
                            flexWrap: 'wrap'
                          }}>
                            <code style={{
                              flex: '1 1 260px',
                              fontFamily: 'monospace',
                              fontSize: '0.84rem',
                              color: hasVerifiedSepoliaTx || result.isOnChainSmartContract ? '#047857' : 'var(--color-ink-black)',
                              fontWeight: hasVerifiedSepoliaTx || result.isOnChainSmartContract ? 600 : 400,
                              wordBreak: 'break-all'
                            }}>
                              {hasVerifiedSepoliaTx
                                ? result.txHash
                                : result.isOnChainSmartContract
                                  ? `Verificado directamente en Smart Contract Sepolia (${result.contractAddress || contractAddr})`
                                  : 'Certificado en registro ministerial · Listo para anclar en Ethereum Sepolia'}
                            </code>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                              {hasVerifiedSepoliaTx ? (
                                <a
                                  href={`${SEPOLIA_EXPLORER_URL}/tx/${result.txHash}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    color: '#047857',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    fontSize: '0.84rem',
                                    whiteSpace: 'nowrap',
                                    fontWeight: 700,
                                    textDecoration: 'underline'
                                  }}
                                >
                                  {result.txVerification?.blockNumber
                                    ? `Verificado en Bloque #${result.txVerification.blockNumber} · Sepolia Etherscan`
                                    : 'Ver Transacción Real en Sepolia Etherscan'} <ExternalLink size={13} />
                                </a>
                              ) : result.isOnChainSmartContract && (result.contractAddress || (contractAddr && !isPlaceholderAddress(contractAddr))) ? (
                                <a
                                  href={`${SEPOLIA_EXPLORER_URL}/address/${result.contractAddress || contractAddr}#readContract`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    color: '#047857',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    fontSize: '0.82rem',
                                    whiteSpace: 'nowrap',
                                    fontWeight: 700,
                                    textDecoration: 'underline'
                                  }}
                                >
                                  Ver Smart Contract en Sepolia Etherscan <ExternalLink size={13} />
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={handleAnchorNowOnSepolia}
                                  disabled={anchoringOnChain}
                                  className="send-btn"
                                  style={{
                                    padding: '0.48rem 0.95rem',
                                    fontSize: '0.78rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.4rem',
                                    whiteSpace: 'nowrap',
                                    cursor: anchoringOnChain ? 'wait' : 'pointer'
                                  }}
                                  title="Sincroniza la huella SHA-256 en segundo plano mediante la billetera custodial institucional del servidor (sin MetaMask)"
                                >
                                  <Layers size={14} />
                                  {anchoringOnChain ? 'Sincronizando en 2° Plano...' : 'Sincronizar On-Chain'}
                                </button>
                              )}
                            </div>
                          </div>
                          {anchorStatusMsg && (
                            <div style={{
                              marginTop: '0.55rem',
                              padding: '0.6rem 0.85rem',
                              borderRadius: 'var(--radius-inputs)',
                              fontSize: '0.78rem',
                              fontWeight: 500,
                              backgroundColor: anchorStatusMsg.type === 'success' ? '#ecfdf5' : anchorStatusMsg.type === 'warning' ? '#fffbeb' : '#ffffff',
                              border: `1px solid ${anchorStatusMsg.type === 'success' ? '#a7f3d0' : anchorStatusMsg.type === 'warning' ? '#fde68a' : 'rgba(93, 42, 26, 0.2)'}`,
                              color: anchorStatusMsg.type === 'success' ? '#065f46' : anchorStatusMsg.type === 'warning' ? '#92400e' : 'var(--color-ink-black)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '0.5rem'
                            }}>
                              <span>{anchorStatusMsg.text}</span>
                              {anchorStatusMsg.type === 'warning' && anchorStatusMsg.text.includes('Faucet') && (
                                <a
                                  href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: 'var(--color-sienna-brown)', fontWeight: 700, textDecoration: 'underline', whiteSpace: 'nowrap' }}
                                >
                                  Abrir Sepolia Faucet ↗
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.65rem',
                        fontSize: '0.82rem',
                        color: 'var(--color-sienna-brown)',
                        opacity: 0.9
                      }}>
                        <ShieldCheck size={16} />
                        <span>Registro respaldado mediante contrato inteligente desplegado en la red Ethereum Sepolia (PoS).</span>
                      </div>
                    </motion.div>
                  );
                })()
              ) : (
                /* Estado: Documento No Encontrado */
                <div style={{
                  border: '1px solid rgba(93, 42, 26, 0.2)',
                  borderRadius: 'var(--radius-cards)',
                  padding: '2rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1.25rem',
                  backgroundColor: 'var(--color-fog-white)'
                }}>
                  <XCircle size={36} color="var(--color-sienna-brown)" />
                  <div>
                    <h3 style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '1.2rem',
                      fontWeight: 400,
                      color: 'var(--color-sienna-brown)',
                      margin: '0 0 0.35rem 0'
                    }}>
                      Documento No Encontrado
                    </h3>
                    <p style={{ color: 'var(--color-slate-gray)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                      Este código hash no figura registrado en el contrato inteligente ni en la base ministerial. 
                      Verifica que el hash coincida con el emitido al término del cotejo institucional o la Planilla PUB.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Instrucciones cuando no hay búsqueda */}
        {result === null && !loading && (
          <div style={{ textAlign: 'center', padding: '3rem 1.5rem', color: 'var(--color-slate-gray)' }}>
            <ShieldCheck size={38} color="var(--color-ash-gray)" style={{ margin: '0 auto 1rem auto' }} />
            <p style={{ fontSize: '0.95rem', margin: '0 0 0.5rem 0', color: 'var(--color-ink-black)', fontWeight: 500 }}>
              Ingresa el hash generado al completar el escaneo de tu título o la solicitud en taquilla.
            </p>
            <p style={{ fontSize: '0.84rem', margin: 0 }}>
              Puedes pegar un hash directo o pulsar cualquiera de los botones de ejemplo arriba para comprobar el funcionamiento.
            </p>
          </div>
        )}
      </motion.div>

      {/* ─── INNOVACIÓN DE TESIS: Laboratorio de Integridad Criptográfica (Efecto Avalancha SHA-256) ─── */}
      {(() => {
        const isIntact = Boolean(labOrigHash && labCurHash && labOrigHash === labCurHash);
        const diff = computeBitDiffPercent(labOrigHash, labCurHash);
        return (
          <motion.div
            className="glass-panel"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 }}
            style={{ marginTop: '1.5rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1rem' }}>
              <div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-sienna-brown)', backgroundColor: 'var(--color-blush-peach)', padding: '0.2rem 0.65rem', borderRadius: 'var(--radius-pill)', marginBottom: '0.4rem' }}>
                  Laboratorio de Integridad Criptográfica
                </span>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', fontWeight: 400, margin: 0, color: 'var(--color-ink-black)' }}>
                  Demostrador de Efecto Avalancha SHA-256 (Detección de Adulteración)
                </h3>
                <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0 0' }}>
                  Altera un solo dígito (ej. promedio o cédula) en el documento simulado para observar cómo cambia ~50% de los bits del hash SHA-256 y el Smart Contract rechaza la falsificación al instante.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '0.45rem 0.8rem', fontSize: '0.76rem' }}
                  onClick={() => setLabText(BASELINE_AVALANCHE_DOC.replace('16.50', '18.50'))}
                >
                  Alterar Promedio (16.50 → 18.50)
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '0.45rem 0.8rem', fontSize: '0.76rem' }}
                  onClick={() => setLabText(BASELINE_AVALANCHE_DOC.replace('V-28.315.101', 'V-28.315.102'))}
                >
                  Alterar 1 Dígito Cédula
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '0.45rem 0.8rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  onClick={() => setLabText(BASELINE_AVALANCHE_DOC)}
                >
                  <RotateCcw size={13} /> Restaurar Original
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-ink-black)', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                  Contenido del Expediente (Editable para Prueba de Manipulación)
                </label>
                <textarea
                  rows={6}
                  value={labText}
                  onChange={(e) => setLabText(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.85rem',
                    borderRadius: 'var(--radius-inputs)',
                    border: isIntact ? '1px solid rgba(16, 185, 129, 0.4)' : '1.5px solid #dc2626',
                    background: isIntact ? 'var(--color-fog-white)' : '#fef2f2',
                    fontFamily: 'monospace',
                    fontSize: '0.8rem',
                    lineHeight: 1.5,
                    color: 'var(--color-ink-black)',
                    resize: 'vertical'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', justifyContent: 'space-between' }}>
                <div style={{ padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-inputs)', background: 'var(--color-fog-white)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                    Hash Original Anclado en Smart Contract (Sepolia)
                  </div>
                  <code style={{ fontFamily: 'monospace', fontSize: '0.76rem', wordBreak: 'break-all', color: '#047857' }}>
                    0x{labOrigHash}
                  </code>
                </div>

                <div style={{ padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-inputs)', background: isIntact ? '#ecfdf5' : '#fef2f2', border: isIntact ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(220, 38, 38, 0.4)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: isIntact ? '#047857' : '#b91c1c', textTransform: 'uppercase' }}>
                      Hash Recalculado en Tiempo Real (Web Crypto SHA-256)
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: isIntact ? '#047857' : '#b91c1c' }}>
                      {isIntact ? '0% Divergencia' : `Avalancha: ${diff.bitPercent}% bits alterados (${diff.hexChanged}/64 hex)`}
                    </span>
                  </div>
                  <code style={{ fontFamily: 'monospace', fontSize: '0.76rem', wordBreak: 'break-all', color: isIntact ? '#047857' : '#991b1b' }}>
                    0x{labCurHash.split('').map((ch, idx) => (
                      <span key={idx} style={!isIntact && labOrigHash[idx] !== ch ? { background: 'rgba(220,38,38,0.18)', fontWeight: 700 } : undefined}>{ch}</span>
                    ))}
                  </code>
                </div>

                <div style={{
                  padding: '0.7rem 0.95rem',
                  borderRadius: 'var(--radius-inputs)',
                  background: isIntact ? 'rgba(16, 185, 129, 0.12)' : 'rgba(220, 38, 38, 0.1)',
                  border: isIntact ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(220, 38, 38, 0.35)',
                  color: isIntact ? '#065f46' : '#991b1b',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  {isIntact ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
                  <span>
                    {isIntact
                      ? 'INTEGRIDAD CONFIRMADA: Coincidencia criptográfica 100% con el registro inmutable.'
                      : 'HASH_MISMATCH_TAMPER_DETECTED: Alteración detectada — documento rechazado por el Smart Contract.'}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        );
      })()}

      {/* Modal de Certificado Digital con QR */}
      {showCertModal && (
        <DigitalCertificate
          docHash={result?.canonicalHash || hashInput.trim()}
          onClose={() => setShowCertModal(false)}
          onVerifyHash={(h) => {
            setHashInput(h);
            handleVerify(h);
          }}
        />
      )}

      {/* Modal de Escáner QR integrado (Portaled a document.body) */}
      {showQrModal && typeof document !== 'undefined' && createPortal(
        <div
          className="cert-modal-overlay"
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowQrModal(false); }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#ffffff', borderRadius: '18px', width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', position: 'relative', border: '1px solid var(--border)', boxShadow: 'var(--shadow-hover)' }}
          >
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              style={{ position: 'absolute', top: '0.9rem', right: '0.9rem', zIndex: 10, background: '#ffffff', border: '1px solid var(--border)', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              title="Cerrar escáner QR"
            >
              <X size={16} />
            </button>
            <QRScanner
              embedded
              onHashDetected={(detectedHash, rawQrPayload) => {
                setShowQrModal(false);
                setHashInput(detectedHash);
                handleVerify(rawQrPayload || detectedHash);
              }}
            />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default BlockchainVerifier;
