import React, { useState } from 'react';
import { LayoutDashboard, MessageSquare, FolderOpen, ClipboardList, Link, LogOut, User, History, Brain, Settings } from 'lucide-react';
import StudentProfileModal from './StudentProfileModal';

const Sidebar = ({ activeTab, setActiveTab, user, onLogout, onUpdateUser }) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const flowItems = [
    { id: 'dashboard', label: 'Mi Expediente', icon: <LayoutDashboard className="icon" /> },
    { id: 'ocr', label: '1. Digitalizar Título (IA)', icon: <Brain className="icon" /> },
    { id: 'pub', label: '2. Planilla PUB (SAREN)', icon: <ClipboardList className="icon" /> },
    { id: 'blockchain', label: '3. Verificar & Blockchain', icon: <Link className="icon" /> },
  ];

  const supportItems = [
    { id: 'history', label: 'Historial y Dossier PDF', icon: <History className="icon" /> },
    { id: 'chat', label: 'Asistente IA', icon: <MessageSquare className="icon" /> },
    { id: 'resources', label: 'Planillas, Sedes y Auditoría', icon: <FolderOpen className="icon" /> },
  ];

  const isItemActive = (id) => {
    if (id === 'resources') {
      return activeTab === 'resources' || activeTab === 'forms' || activeTab === 'survival' || activeTab === 'prevalidation';
    }
    return activeTab === id;
  };

  return (
    <div className="sidebar">
      {/* Barra superior móvil fija */}
      <div className="mobile-top-bar">
        <div
          onClick={() => setIsProfileOpen(true)}
          title="Editar Mi Perfil Académico"
          style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer' }}
        >
          <div style={{ width: 32, height: 32, borderRadius: '50%', backgroundColor: 'var(--color-ink-black)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff' }}>
            <User size={15} color="#ffffff" />
          </div>
          <div>
            <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-ink-black)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              {user?.nombre ? `${user.nombre.split(' ')[0]} ${user.nombre.split(' ').slice(-1)[0]}` : 'Graduando USM'}
              <Settings size={11} color="var(--color-slate-gray)" />
            </p>
            <p style={{ margin: 0, fontSize: '0.7rem', color: 'var(--color-slate-gray)' }}>
              {user?.cedula || 'Portal USM'}
            </p>
          </div>
        </div>

        <button
          onClick={onLogout}
          aria-label="Cerrar Sesión"
          style={{
            background: 'rgba(185, 28, 28, 0.08)',
            border: '1px solid rgba(185, 28, 28, 0.25)',
            borderRadius: 'var(--radius-pill)',
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.35rem 0.75rem',
            fontSize: '0.75rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          <LogOut size={13} />
          <span>Salir</span>
        </button>
      </div>
      <div className="sidebar-brand">
        <h1>Universidad Santa María<br /><span style={{ fontSize: '0.86rem', color: 'var(--color-slate-gray)', fontWeight: 400 }}>Plataforma de Apostilla</span></h1>
        <p>Sistema Distribuido de Verificación Blockchain</p>
      </div>

      {/* Perfil del usuario */}
      {user && (
        <div className="user-profile" style={{ padding: '0 1rem', marginBottom: '1rem' }}>
          <div
            onClick={() => setIsProfileOpen(true)}
            title="Haz clic para ver o editar tu perfil académico"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-cards)',
              padding: '0.85rem 1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.65rem',
              cursor: 'pointer',
              transition: 'border-color 0.2s ease, box-shadow 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', overflow: 'hidden' }}>
              <div style={{ width: 34, height: 34, borderRadius: '50%', backgroundColor: 'var(--color-ink-black)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#ffffff' }}>
                <User size={16} color="#ffffff" />
              </div>
              <div style={{ overflow: 'hidden' }}>
                <p style={{ fontWeight: 600, fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--color-ink-black)', margin: 0 }}>
                  {user.nombre?.split(' ')[0]} {user.nombre?.split(' ').slice(-1)[0]}
                </p>
                <p style={{ color: 'var(--color-slate-gray)', fontSize: '0.73rem', margin: '0.12rem 0 0 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user.cedula ? `${user.cedula} · ` : ''}{user.carrera?.split(' ').slice(-1)[0] || 'USM'}
                </p>
              </div>
            </div>
            <Settings size={15} color="var(--color-slate-gray)" style={{ flexShrink: 0 }} />
          </div>
        </div>
      )}

      <StudentProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={user}
        onProfileUpdated={onUpdateUser}
      />

      <div className="nav-menu">
        <div style={{
          fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.07em',
          color: 'var(--color-slate-gray)', padding: '0.45rem 0.9rem 0.25rem 0.9rem',
          textTransform: 'uppercase'
        }}>
          Flujo Principal
        </div>
        {flowItems.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className={`nav-item ${isItemActive(item.id) ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab(item.id); } }}
          >
            {item.icon}
            <span>{item.label}</span>
          </div>
        ))}

        <div style={{
          fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.07em',
          color: 'var(--color-slate-gray)', padding: '0.95rem 0.9rem 0.25rem 0.9rem',
          textTransform: 'uppercase'
        }}>
          Recursos y Soporte
        </div>
        {supportItems.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className={`nav-item ${isItemActive(item.id) ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab(item.id); } }}
          >
            {item.icon}
            <span>{item.label}</span>
          </div>
        ))}

        <div style={{ flex: 1 }} />

        {/* Cerrar sesión */}
        <div
          className="nav-item"
          onClick={onLogout}
          style={{ color: 'var(--danger)', marginTop: '0', flexShrink: 0 }}
        >
          <LogOut className="icon" />
          <span>Cerrar Sesión</span>
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
