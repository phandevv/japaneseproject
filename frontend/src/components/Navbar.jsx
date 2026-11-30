import React, { useRef, useState } from 'react';
import { BookOpen, Search, Home, Languages, Upload, Loader, Sparkles } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { vocabApi, getMediaUrl } from '../services/api';
import '../styles/Navbar.css';

const Navbar = ({ setCurrentPage, onLoginClick, user, onLogout, onProfileClick }) => {
  const { lang, toggleLang, t } = useLanguage();
  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setImporting(true);
      try {
        await vocabApi.importExcel(file);
        alert("Nhập Excel thành công!");
        window.location.reload();
      } catch (error) {
        alert("Nhập Excel thất bại: " + (error.response?.data?.message || error.message));
      } finally {
        setImporting(false);
      }
    }
  };

  const isAdmin = user && user.username === 'admin';

  return (
    <nav className="app-navbar">
      <div className="container navbar-inner">
        <div className="navbar-brand" onClick={() => setCurrentPage('landing')}>
          <div className="navbar-logo" style={{ background:'transparent', padding:0 }}>
            <img src="/assets/siro_logo.png" alt="Siro" style={{ width:44, height:44, objectFit:'contain' }} />
          </div>
          <div>
            <h1>SIRO NIHONGO</h1>
            <span>{t.nav.slogan}</span>
          </div>
        </div>

        <div className="navbar-links">
          <button className="nav-link" onClick={() => setCurrentPage('landing')}>{t.nav.home}</button>
          <button className="nav-link" onClick={() => setCurrentPage('search')}>{t.nav.search}</button>
          <button className="nav-link" onClick={() => setCurrentPage('daily')}>{t.nav.dailyStudy}</button>
          <button className="nav-link" onClick={() => setCurrentPage('flashcard')}>{t.nav.flashcard}</button>
          <button className="nav-link" onClick={() => setCurrentPage('review-vault')}>Kho ôn tập</button>
          <button className="nav-link" onClick={() => setCurrentPage('home')}>{t.nav.jlpt}</button>
          {isAdmin && (
            <>
              <input 
                type="file" 
                ref={fileInputRef} 
                accept=".xlsx, .xls" 
                onChange={handleFileChange} 
                style={{ display: 'none' }} 
              />
              <button 
                className="nav-link btn-import" 
                onClick={handleImportClick} 
                disabled={importing}
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '6px', 
                  border: '1.5px solid var(--success-color)', 
                  color: 'var(--success-color)',
                  backgroundColor: 'transparent',
                  padding: '4px 12px',
                  borderRadius: '12px',
                  marginLeft: '10px',
                  cursor: 'pointer'
                }}
              >
                {importing ? <Loader size={14} className="animate-spin" /> : <Upload size={14} />}
                Nhập Excel
              </button>
            </>
          )}
        </div>

        <div className="navbar-actions">
          <button className="lang-btn" onClick={toggleLang}>
            <Languages size={14} />
            {lang === 'vi' ? 'EN' : 'VI'}
          </button>
          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div 
                className="navbar-user" 
                onClick={onProfileClick}
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '8px', 
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: '8px',
                  transition: 'background-color 0.2s',
                  backgroundColor: 'var(--surface-hover)'
                }}
              >
                <div style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--accent-color)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.1rem',
                  fontWeight: 'bold',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                  overflow: 'hidden'
                }}>
                  {user.avatar && (user.avatar.startsWith('data:image') || user.avatar.startsWith('http') || user.avatar.startsWith('/')) ? (
                    <img 
                      src={getMediaUrl(user.avatar)} 
                      alt="avatar" 
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                    />
                  ) : (
                    user.avatar ? user.avatar : (user.displayName ? user.displayName[0] : user.username[0]).toUpperCase()
                  )}
                </div>
                <span style={{ fontWeight: 500, color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                  {user.displayName ? user.displayName : user.username}
                </span>
              </div>
              <button className="btn btn-logout" onClick={onLogout}>{t.home.logout}</button>
            </div>
          ) : (
            <button className="btn btn-login" onClick={onLoginClick} style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)', color: 'white', fontWeight: '800', border: 'none' }}>Học online</button>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;

