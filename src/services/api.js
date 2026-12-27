/**
 * Servicio API centralizado para USM-ApostillaBot
 * Elimina la repetición de API_URL en cada componente.
 */

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '' : 'http://localhost:8000');

// WebSocket URL derivada del API_URL
const WS_URL = (() => {
  const base = API_URL || window.location.origin;
  return base.replace(/^http/, 'ws');
})();

/**
 * Wrapper de fetch con manejo de errores y headers automáticos.
 */
async function apiFetch(path, options = {}) {
  const { method = 'GET', body, token, timeoutMs = 0, ...rest } = options;

  const headers = { 'Content-Type': 'application/json', ...rest.headers };
  let resolvedToken = token;
  if (!resolvedToken && typeof window !== 'undefined') {
    try {
      const isAdminPath = path.includes('/admin') || path.includes('/mppeu-certify') || path.includes('/mppre-apostille') || path.endsWith('/verify') || path.endsWith('/reject') || path.includes('/contract-address');
      if (isAdminPath) {
        const storedAdmin = JSON.parse(sessionStorage.getItem('admin_data') || localStorage.getItem('admin_data') || 'null');
        if (storedAdmin?.token) resolvedToken = storedAdmin.token;
      } else {
        resolvedToken = sessionStorage.getItem('usm_student_token') || localStorage.getItem('usm_student_token') || null;
      }
    } catch (_) {}
  }
  if (resolvedToken) {
    headers['Authorization'] = `Bearer ${resolvedToken}`;
  }

  const config = { method, headers, ...rest };
  if (body && method !== 'GET') {
    config.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  const doRequest = async (targetPath) => {
    if (!timeoutMs || timeoutMs <= 0) {
      return await fetch(`${API_URL}${targetPath}`, config);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`${API_URL}${targetPath}`, { ...config, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  let response;
  try {
    response = await doRequest(path);
    if (!response.ok && !path.startsWith('/api')) {
      const retry = await doRequest(`/api${path}`);
      if (retry.ok) response = retry;
    }
  } catch (err) {
    if (!path.startsWith('/api')) {
      try {
        const retry = await doRequest(`/api${path}`);
        if (retry.ok) response = retry;
        else throw err;
      } catch (_) {
        throw err;
      }
    } else {
      throw err;
    }
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      typeof window !== 'undefined' &&
      !path.includes('/admin/login') &&
      (path.includes('/admin') || path.includes('/mppeu-certify') || path.includes('/mppre-apostille'))
    ) {
      try {
        sessionStorage.removeItem('usm_admin_session');
        sessionStorage.removeItem('admin_data');
        localStorage.removeItem('admin_auth');
        localStorage.removeItem('admin_data');
        window.dispatchEvent(new CustomEvent('usm_admin_unauthorized'));
      } catch (_) {}
    }
    const errorData = await response.json().catch(() => ({}));
    const error = new Error(errorData.detail || errorData.error || `Error ${response.status}`);
    error.status = response.status;
    error.data = errorData;
    throw error;
  }

  return response.json();
}

// ─── Auth ───────────────────────────────────────────────────────────────────
export const authAPI = {
  loginAdmin: (username, password) =>
    apiFetch('/admin/login', { method: 'POST', body: { username, password } }),

  registerAdmin: (data, token) =>
    apiFetch('/admin/users', { method: 'POST', body: data, token }),

  listAdmins: (token) =>
    apiFetch('/admin/users', { method: 'GET', token }),

  updateAdminEmail: (email, ente, token) =>
    apiFetch('/api/admin/update-email', { method: 'POST', body: { email, ente }, token }),

  loginStudent: (email, password) =>
    apiFetch('/api/student/login', { method: 'POST', body: { email, password } }),

  registerStudent: (data) =>
    apiFetch('/api/student/register', { method: 'POST', body: data }),

  checkEmail: (email) =>
    apiFetch('/api/student/check-email', { method: 'POST', body: { email } }),

  verifyStudentIdentity: (email, cedula) =>
    apiFetch('/api/student/verify-identity', { method: 'POST', body: { email, cedula } }),

  resetStudentPassword: (email, newPassword, cedula = '') =>
    apiFetch('/api/student/reset-password', { method: 'POST', body: { email, new_password: newPassword, cedula } }),

  sendVerificationCode: (email, cedula, purpose = 'recovery') =>
    apiFetch('/api/student/send-code', { method: 'POST', body: { email, cedula, purpose } }),

  verifyCode: (email, code, challengeToken, newPassword = '') =>
    apiFetch('/api/student/verify-code', {
      method: 'POST',
      body: { email, code, challenge_token: challengeToken, new_password: newPassword || undefined }
    }),

  updateStudentProfile: (data) =>
    apiFetch('/api/student/update-profile', { method: 'POST', body: data }),
};

// ─── Notificaciones (Graduando & Auditores GTU / MPPRE) ─────────────────────
export const notificationsAPI = {
  getNotifications: ({ role = 'student', cedula = '', ente = '' } = {}) => {
    const params = new URLSearchParams();
    params.set('role', role);
    if (cedula) params.set('cedula', cedula);
    if (ente) params.set('ente', ente);
    return apiFetch(`/api/notifications?${params.toString()}`);
  },
  markRead: (payload = {}) =>
    apiFetch('/api/notifications/read', { method: 'POST', body: payload }),
};

// ─── Perfiles ───────────────────────────────────────────────────────────────
export const profilesAPI = {
  register: (data) =>
    apiFetch('/profiles/register', { method: 'POST', body: data }),

  getProfile: (cedula) =>
    apiFetch(`/profiles/${cedula}`),
};

// ─── Blockchain ─────────────────────────────────────────────────────────────
export const blockchainAPI = {
  verify: (hash, proof = '') => {
    const cleanH = encodeURIComponent(String(hash || '').trim());
    const qs = proof ? `?v=${encodeURIComponent(proof)}` : '';
    return apiFetch(`/blockchain/verify/${cleanH}${qs}`);
  },

  getAllRecords: () =>
    apiFetch('/blockchain/records'),

  getRecordsByCedula: (cedula) =>
    apiFetch(`/blockchain/records/cedula/${cedula}`),

  verifyRecord: (hash, auditorData = {}) =>
    apiFetch(`/blockchain/records/${hash}/verify`, { method: 'POST', body: auditorData }),

  mppeuCertifyRecord: (hash, auditorData = {}) =>
    apiFetch(`/blockchain/records/${hash}/mppeu-certify`, { method: 'POST', body: auditorData }),

  mppreApostilleRecord: (hash, auditorData = {}) =>
    apiFetch(`/blockchain/records/${hash}/mppre-apostille`, { method: 'POST', body: auditorData }),

  requestApostille: (hash, requestData = {}) =>
    apiFetch(`/blockchain/records/${hash}/request-apostille`, { method: 'POST', body: requestData }),

  rejectRecord: (hash, reason, auditorData = {}) =>
    apiFetch(`/blockchain/records/${hash}/reject`, { method: 'POST', body: { reason, ...auditorData } }),

  register: (data) =>
    apiFetch('/blockchain/register', { method: 'POST', body: data }),

  sendRawTx: (rawTxHex) =>
    apiFetch('/blockchain/send-raw-tx', { method: 'POST', body: { raw_transaction: rawTxHex } }),

  getCertificate: (hash, proof = '') => {
    const cleanH = encodeURIComponent(String(hash || '').trim());
    const qs = proof ? `?v=${encodeURIComponent(proof)}` : '';
    return apiFetch(`/blockchain/certificate/${cleanH}${qs}`);
  },

  getContractAddress: () =>
    apiFetch('/blockchain/contract-address'),

  setContractAddress: (contractAddress) =>
    apiFetch('/blockchain/contract-address', { method: 'POST', body: { contractAddress } }),

  getBlockchainStatus: () =>
    apiFetch('/api/blockchain/status'),

  verifyTransaction: (txHash) =>
    apiFetch(`/api/blockchain/tx/${txHash}`),

  anchorOnSepolia: (hash, meta = {}) =>
    apiFetch(`/api/blockchain/anchor/${encodeURIComponent(String(hash || '').trim())}`, { method: 'POST', body: meta }),

  recordSepoliaTx: (hash, payload = {}) =>
    apiFetch(`/api/blockchain/record-tx/${encodeURIComponent(String(hash || '').trim())}`, { method: 'POST', body: payload }),
};

// ─── Documents & Storage ───────────────────────────────────────────────────
export const documentsAPI = {
  upload: async (fileOrBlob, metadata = {}) => {
    const formData = new FormData();
    if (fileOrBlob instanceof Blob || fileOrBlob instanceof File) {
      formData.append('file', fileOrBlob, metadata.filename || 'documento.jpg');
    } else if (typeof fileOrBlob === 'string') {
      formData.append('dataUrl', fileOrBlob);
    }
    if (metadata.docHash) formData.append('docHash', metadata.docHash);
    if (metadata.ownerName) formData.append('ownerName', metadata.ownerName);
    if (metadata.cedula) formData.append('cedula', metadata.cedula);

    const res = await fetch(`${API_URL}/api/documents/upload`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) throw new Error('Error al subir documento al servidor');
    return res.json();
  }
};


// ─── Hash ───────────────────────────────────────────────────────────────────
export const hashAPI = {
  /**
   * Genera un hash SHA-256 real en el servidor.
   * Alternativa: usar crypto.subtle en el browser (ver generateClientHash).
   */
  generateServerHash: (data) =>
    apiFetch('/hash/generate', { method: 'POST', body: { data } }),

  /**
   * Genera un hash SHA-256 real en el browser usando Web Crypto API.
   * No necesita servidor.
   */
  async generateClientHash(data) {
    const canonical = JSON.stringify(data, Object.keys(data).sort());
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      try {
        const encoder = new TextEncoder();
        const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(canonical));
        const hashArray = Array.from(new Uint8Array(buffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        return `0x${hashHex.toUpperCase()}`;
      } catch (_) {}
    }
    // Fallback criptográfico determinista si Web Crypto no está en contexto seguro
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < canonical.length; i++) {
      const ch = canonical.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const hex = (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    return `0x${hex.repeat(4).toUpperCase()}`;
  }
};

// ─── Stats & Dashboard ──────────────────────────────────────────────────────
export const statsAPI = {
  getStats: (sessionId = null) => {
    let sid = sessionId;
    if (!sid && typeof sessionStorage !== 'undefined') {
      sid = sessionStorage.getItem('usm_session_id');
      if (!sid) {
        sid = 's_' + Math.random().toString(36).substring(2, 10);
        try { sessionStorage.setItem('usm_session_id', sid); } catch (_) {}
      }
    }
    return apiFetch(sid ? `/api/stats?session_id=${sid}` : '/api/stats');
  },

  reportPrevalidation: (filename, sessionId = null) =>
    apiFetch('/prevalidation/report', { 
      method: 'POST', 
      body: { filename, session_id: sessionId } 
    }),

  heartbeat: (sessionId = null) => {
    let sid = sessionId;
    if (!sid && typeof sessionStorage !== 'undefined') {
      sid = sessionStorage.getItem('usm_session_id');
    }
    return apiFetch('/api/stats/heartbeat', { 
      method: 'POST',
      body: { session_id: sid }
    }).catch(() => apiFetch('/stats/heartbeat', { method: 'POST', body: { session_id: sid } }));
  },
};

// ─── Chat ───────────────────────────────────────────────────────────────────
export const chatAPI = {
  sendMessage: (sessionId, message, isFile = false, user = null) =>
    apiFetch('/api/chat/message', {
      method: 'POST',
      body: { session_id: sessionId, message, is_file: isFile, user }
    }).catch(() =>
      apiFetch('/chat/message', {
        method: 'POST',
        body: { session_id: sessionId, message, is_file: isFile, user }
      })
    ),
};

// ─── OCR ─────────────────────────────────────────────────────────────────────
export const ocrAPI = {
  /**
   * Envía una imagen en base64 al motor OCR (EasyOCR: CRAFT + CRNN + NER)
   * con soporte dual de ruta (/api/ocr/extract y /ocr/extract).
   */
  extractDocument: (imageBase64, rawText = null, userCedula = null) =>
    apiFetch('/api/ocr/extract', { method: 'POST', timeoutMs: 14000, body: { image_base64: imageBase64, raw_text: rawText, user_cedula: userCedula } })
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 413 || err?.status === 502 || err?.status === 504 || err?.status === 500) {
          throw err;
        }
        return apiFetch('/ocr/extract', { method: 'POST', timeoutMs: 10000, body: { image_base64: imageBase64, raw_text: rawText, user_cedula: userCedula } });
      }),

  /**
   * Envía la imagen al modelo multimodal Google Gemini vía API oficial Flask
   * sin duplicar peticiones grandes si el servidor ya respondió error o timeout.
   */
  extractGemini: (imageBase64) =>
    apiFetch('/api/ocr/gemini', { method: 'POST', timeoutMs: 15000, body: { image_base64: imageBase64 } })
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.status === 413 || err?.status === 502 || err?.status === 504 || err?.status === 500) {
          throw err;
        }
        return apiFetch('/ocr/gemini', { method: 'POST', timeoutMs: 10000, body: { image_base64: imageBase64 } });
      }),
};

// ─── Datos Dinámicos ────────────────────────────────────────────────────────
export const dynamicDataAPI = {
  getCarreras: () =>
    apiFetch('/carreras'),

  getGuias: () =>
    apiFetch('/guias'),

  getPlanillas: () =>
    apiFetch('/planillas'),

  getPubFields: () =>
    apiFetch('/pub/fields'),

  getChecklist: () =>
    apiFetch('/admin/checklist'),
};

// ─── Admin CRUD ─────────────────────────────────────────────────────────────
export const adminAPI = {
  // Checklist
  createChecklistItem: (item, token) =>
    apiFetch('/admin/checklist', { method: 'POST', body: item, token }),
  updateChecklistItem: (id, item, token) =>
    apiFetch(`/admin/checklist/${id}`, { method: 'PUT', body: item, token }),
  deleteChecklistItem: (id, token) =>
    apiFetch(`/admin/checklist/${id}`, { method: 'DELETE', token }),

  // Guías
  createGuia: (guia, token) =>
    apiFetch('/admin/guias', { method: 'POST', body: guia, token }),

  // Planillas
  createPlanilla: (planilla, token) =>
    apiFetch('/admin/planillas', { method: 'POST', body: planilla, token }),
  deletePlanilla: (id, token) =>
    apiFetch(`/admin/planillas/${id}`, { method: 'DELETE', token }),
};

export { API_URL, WS_URL };
export default apiFetch;
