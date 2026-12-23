import React, { useState, useEffect } from 'react';
import { FileText, Map, ShieldCheck } from 'lucide-react';
import OfficialFormsPanel from './OfficialFormsPanel';
import SurvivalGuide from './SurvivalGuide';
import PreValidation from './PreValidation';

const SUB_TABS = [
  { id: 'forms', label: 'Planillas Oficiales', icon: FileText },
  { id: 'survival', label: 'Guía y Sedes SAREN / MPPRE', icon: Map },
  { id: 'prevalidation', label: 'Auditoría Óptica', icon: ShieldCheck },
];

const ResourcesHub = ({ user, initialSubTab = 'forms', onNavigate, onVerifyHash }) => {
  const resolveTab = (t) => (t === 'survival' || t === 'prevalidation' || t === 'forms') ? t : 'forms';
  const [subTab, setSubTab] = useState(() => resolveTab(initialSubTab));

  useEffect(() => {
    setSubTab(resolveTab(initialSubTab));
  }, [initialSubTab]);

  return (
    <div style={{ width: '100%' }}>
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.5rem',
        padding: '0.45rem',
        margin: '0 0 1.25rem 0',
        background: '#ffffff',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-pill)',
        width: 'fit-content',
        maxWidth: '100%',
        boxShadow: 'var(--shadow-subtle)'
      }}>
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.5rem 1rem',
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: active ? 'var(--color-ink-black)' : 'transparent',
                color: active ? '#ffffff' : 'var(--text-secondary)',
                fontSize: '0.82rem',
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'forms' && <OfficialFormsPanel user={user} />}
      {subTab === 'survival' && <SurvivalGuide user={user} onNavigate={onNavigate} />}
      {subTab === 'prevalidation' && (
        <PreValidation user={user} onNavigate={onNavigate} onVerifyHash={onVerifyHash} />
      )}
    </div>
  );
};

export default ResourcesHub;
