import React, { useEffect, useState } from 'react';
import { 
  User, Sun, Moon, Palette, Sliders, Volume2, HardDrive, 
  Trash2, ShieldCheck, Mail, Check, RotateCcw, Upload, Download,
  Edit3, HelpCircle, Save, Sparkles, AlertCircle, ImagePlus, LogOut, Loader2
} from 'lucide-react';
import { UserProfile, AppSettings, Book } from '../types';
import { ACCENT_COLORS, AVATAR_TEMPLATES } from '../mockData';
import { useAuth } from '../contexts/AuthContext';
import { isCapacitorNative } from '../utils/ttsUtils';
import { sendFeedbackDirect } from '../utils/nativeApiFallback';

interface SettingsProps {
  userProfile: UserProfile;
  onUpdateProfile: (name: string, avatar: string) => void;
  settings: AppSettings;
  onUpdateSettings: (updater: AppSettings | ((prev: AppSettings) => AppSettings)) => void;
  books: Book[];
  onRestoreBackup: (books: Book[]) => void;
  onClearCache: () => void;
  accentColor: string;
}

const Settings = React.memo(function Settings({
  userProfile,
  onUpdateProfile,
  settings,
  onUpdateSettings,
  books,
  onRestoreBackup,
  onClearCache,
  accentColor
}: SettingsProps) {
  const { user, isSigningIn, authError, signInWithGoogle, signOutUser } = useAuth();

  // Editing profile states
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(userProfile.name);
  const [profileAvatar, setProfileAvatar] = useState(userProfile.avatar);

  useEffect(() => {
    if (!isEditingProfile) {
      setProfileName(userProfile.name);
      setProfileAvatar(userProfile.avatar);
    }
  }, [userProfile.name, userProfile.avatar, isEditingProfile]);

  // Modal lists
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Pronunciation Editor local states
  const [newOrigWord, setNewOrigWord] = useState('');
  const [newReplWord, setNewReplWord] = useState('');

  const handleAddPronunciation = () => {
    if (newOrigWord.trim() && newReplWord.trim()) {
      const newRule = {
        id: Math.random().toString(36).substr(2, 9),
        original: newOrigWord.trim(),
        replaced: newReplWord.trim()
      };
      onUpdateSettings(prev => ({
        ...prev,
        pronunciations: [...(prev.pronunciations || []), newRule]
      }));
      setNewOrigWord('');
      setNewReplWord('');
    }
  };

  const handleRemovePronunciation = (id: string) => {
    onUpdateSettings(prev => ({
      ...prev,
      pronunciations: (prev.pronunciations || []).filter(rule => rule.id !== id)
    }));
  };

  const handleSaveProfile = () => {
    if (profileName.trim()) {
      onUpdateProfile(profileName.trim(), profileAvatar);
      setIsEditingProfile(false);
    }
  };

  const handleSettingsAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = Math.min(img.width, img.height);
        canvas.width = 250;
        canvas.height = 250;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const offsetX = (img.width - size) / 2;
          const offsetY = (img.height - size) / 2;
          ctx.drawImage(img, offsetX, offsetY, size, size, 0, 0, 250, 250);
          const croppedBase64 = canvas.toDataURL('image/jpeg', 0.85);
          setProfileAvatar(croppedBase64);
          if (!isEditingProfile) {
            onUpdateProfile(userProfile.name, croppedBase64);
          }
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Back up download logic (JSON export)
  const handleExportBackup = () => {
    const backupData = {
      books,
      userProfile,
      settings,
      version: "1.0",
      exportedAt: new Date().toISOString()
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href",     dataStr);
    downloadAnchor.setAttribute("download", `YuBooks_Backup_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Restore backup logic (JSON import)
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result as string);
        if (parsed && Array.isArray(parsed.books)) {
          onRestoreBackup(parsed.books);
          if (parsed.userProfile) onUpdateProfile(parsed.userProfile.name, parsed.userProfile.avatar);
          if (parsed.settings) onUpdateSettings(parsed.settings);
          alert("Backup restaurado com sucesso! Biblioteca e preferências atualizadas.");
        } else {
          alert("Formato de arquivo inválido. Certifique-se de que é um backup válido do YuBooks.");
        }
      } catch (err) {
        alert("Falha ao ler o arquivo de backup de dados.");
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="w-full flex-1 overflow-y-auto no-scrollbar pb-[calc(var(--nav-height,60px)+var(--miniplayer-offset,0px)+28px+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] px-4 md:px-8 max-w-4xl mx-auto select-none">
      {/* 1. Header Profile personalization Card */}
      <div className="liquid-glass rounded-3xl p-6 border border-black/[0.08] dark:border-white/10 mb-6 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl relative overflow-hidden">
        {/* Decorative glass blob */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left w-full">
          <input 
            type="file" 
            id="settings-profile-file-input" 
            accept="image/*" 
            className="hidden" 
            onChange={handleSettingsAvatarChange} 
          />
          <button 
            onClick={() => document.getElementById('settings-profile-file-input')?.click()}
            className="relative w-20 h-20 rounded-full border-2 border-black/10 dark:border-white/20 shadow-md overflow-hidden flex-shrink-0 group hover:scale-105 active:scale-95 transition cursor-pointer"
            title="Alterar foto de perfil"
          >
            <img 
              src={isEditingProfile ? profileAvatar : userProfile.avatar} 
              alt={userProfile.name} 
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            {/* Hover overlay glass effect */}
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-[10px] text-white font-bold backdrop-blur-[1px]">
              Enviar Foto
            </div>
          </button>
          
          <div className="flex-1 min-w-0">
            {isEditingProfile ? (
              <div className="flex flex-col gap-2 w-full max-w-xs mx-auto sm:mx-0">
                <input 
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/5 border border-black/10 dark:border-white/10 text-gray-900 dark:text-white text-base focus:outline-none focus:border-blue-500"
                />
                
                {/* Avatars picker list */}
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  {AVATAR_TEMPLATES.map((av, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setProfileAvatar(av)}
                      className={`w-8 h-8 rounded-full overflow-hidden border-2 transition ${profileAvatar === av ? 'border-blue-500 scale-110' : 'border-transparent'}`}
                    >
                      <img src={av} alt="avatar option" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => document.getElementById('settings-profile-file-input')?.click()}
                    className="h-8 px-2.5 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/15 text-[11px] font-medium text-gray-800 dark:text-white flex items-center gap-1 transition"
                    title="Galeria"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Galeria</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <span className="text-[10px] uppercase font-mono tracking-wider text-gray-500">
                  {user ? 'Conta Google' : 'Perfil Local'}
                </span>
                <h2 className="font-display font-bold text-xl text-gray-900 dark:text-white mt-0.5 truncate">{userProfile.name}</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate">
                  {user?.email ? user.email : `${books.length} eBooks`}
                </p>
                {authError && (
                  <p className="text-xs text-red-500 dark:text-red-400 mt-1 truncate">{authError}</p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto flex-shrink-0">
          {!isCapacitorNative() && (!user ? (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={signInWithGoogle}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold bg-white text-gray-900 border border-black/10 dark:border-transparent hover:bg-gray-100 active:scale-95 transition whitespace-nowrap shadow-sm disabled:opacity-60 w-full sm:w-auto"
            >
              {isSigningIn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
              )}
              <span>Entrar com Google</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signOutUser}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 text-gray-800 dark:text-gray-200 active:scale-95 transition whitespace-nowrap w-full sm:w-auto"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          ))}

          <button
            onClick={isEditingProfile ? handleSaveProfile : () => setIsEditingProfile(true)}
            className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-white transition whitespace-nowrap w-full sm:w-auto"
            style={{ backgroundColor: accentColor }}
          >
            {isEditingProfile ? (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Perfil</span>
              </>
            ) : (
              <>
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar Perfil</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Settings Grid Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* SECTION A: Visual Style & Liquid glass configurations */}
        <div className="liquid-glass rounded-3xl p-6 border border-black/[0.08] dark:border-white/10 shadow flex flex-col gap-5">
          <div className="flex items-center gap-2 pb-3 border-b border-black/[0.06] dark:border-white/5">
            <Sun className="w-5 h-5 text-yellow-500 dark:text-yellow-400" />
            <h3 className="font-display font-semibold text-sm text-gray-900 dark:text-white">Visual e Tema</h3>
          </div>

          {/* Theme selection tabs */}
          <div className="flex flex-col gap-2">
            <span className="text-[10px] uppercase font-mono text-gray-500">Tema do Aplicativo</span>
            <div className="flex bg-black/[0.05] dark:bg-white/5 rounded-2xl p-1 border border-black/[0.06] dark:border-white/5">
              {[
                { id: 'light', label: 'Claro', icon: Sun },
                { id: 'dark', label: 'Escuro', icon: Moon },
                { id: 'auto', label: 'Automático', icon: RotateCcw }
              ].map((th) => {
                const IconComp = th.icon;
                const isSelected = settings.theme === th.id;
                return (
                  <button
                    key={th.id}
                    onClick={() => onUpdateSettings(prev => ({ ...prev, theme: th.id as any }))}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
                      isSelected ? 'bg-white dark:bg-white/10 text-gray-900 dark:text-white shadow-sm font-bold' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    <IconComp className="w-3.5 h-3.5" />
                    <span>{th.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color presets */}
          <div className="flex flex-col gap-2">
            <span className="text-[10px] uppercase font-mono text-gray-500">Cor Principal (Accent)</span>
            <div className="grid grid-cols-6 gap-2 mt-1">
              {ACCENT_COLORS.map((color) => {
                const isSelected = settings.accentColor === color.value;
                return (
                  <button
                    key={color.name}
                    onClick={() => onUpdateSettings(prev => ({ ...prev, accentColor: color.value }))}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:scale-110 active:scale-95 transition"
                    style={{ backgroundColor: color.value }}
                    title={color.name}
                  >
                    {isSelected && <Check className="w-4.5 h-4.5 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* SECTION B: Audio Narration & Speech synthesis configuration */}
        <div className="liquid-glass rounded-3xl p-6 border border-black/[0.08] dark:border-white/10 shadow flex flex-col gap-5">
          <div className="flex items-center gap-2 pb-3 border-b border-black/[0.06] dark:border-white/5">
            <Volume2 className="w-5 h-5 text-purple-500 dark:text-purple-400" />
            <h3 className="font-display font-semibold text-sm text-gray-900 dark:text-white">Leitura em Voz Alta (TTS)</h3>
          </div>

          {/* Def Narrator speed preset */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-[10px] uppercase font-mono text-gray-500">
              <span>Velocidade de Narração Padrão</span>
              <span>{settings.defaultSpeechSpeed}x</span>
            </div>
            <input 
              type="range"
              min={0.5}
              max={3.0}
              step={0.1}
              value={settings.defaultSpeechSpeed}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                localStorage.setItem('yubooks_speech_speed', val.toString());
                onUpdateSettings(prev => ({ ...prev, defaultSpeechSpeed: val }));
              }}
              className="w-full h-1.5 bg-white/10 rounded-full appearance-none cursor-pointer focus:outline-none"
              style={{
                background: `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${((settings.defaultSpeechSpeed - 0.5) / 2.5) * 100}%, rgba(255,255,255,0.1) ${((settings.defaultSpeechSpeed - 0.5) / 2.5) * 100}%, rgba(255,255,255,0.1) 100%)`
              }}
            />
          </div>

          {/* Def Narrator pitch preset */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-[10px] uppercase font-mono text-gray-500">
              <span>Tom de Voz Padrão (Pitch)</span>
              <span>{(settings.defaultSpeechPitch ?? 1.0).toFixed(1)}</span>
            </div>
            <input 
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={settings.defaultSpeechPitch ?? 1.0}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                localStorage.setItem('yubooks_speech_pitch', val.toString());
                onUpdateSettings(prev => ({ ...prev, defaultSpeechPitch: val }));
              }}
              className="w-full h-1.5 bg-white/10 rounded-full appearance-none cursor-pointer focus:outline-none"
              style={{
                background: `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${(((settings.defaultSpeechPitch ?? 1.0) - 0.5) / 1.5) * 100}%, rgba(255,255,255,0.1) ${(((settings.defaultSpeechPitch ?? 1.0) - 0.5) / 1.5) * 100}%, rgba(255,255,255,0.1) 100%)`
              }}
            />
          </div>

          {/* Standard reading behavior options toggles */}
          <div className="flex items-center justify-between pt-1">
            <div>
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300 block">Leitura Infinita</span>
              <span className="text-[9px] text-gray-500">Abre e lê automaticamente o próximo livro após terminar o atual</span>
            </div>
            <button
              onClick={() => onUpdateSettings(prev => ({ ...prev, infiniteReading: !prev.infiniteReading }))}
              className="w-11 h-6 rounded-full transition-colors relative focus:outline-none"
              style={{ backgroundColor: settings.infiniteReading ? accentColor : 'rgba(128,128,128,0.3)' }}
            >
              <div 
                className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-all duration-300 ${settings.infiniteReading ? 'right-1' : 'left-1'}`}
              />
            </button>
          </div>
        </div>

        {/* SECTION PRE-C: Pronunciation Dictionary Editor */}
        <div className="liquid-glass rounded-3xl p-6 border border-black/[0.08] dark:border-white/10 shadow flex flex-col gap-4">
          <div className="flex items-center gap-2 pb-3 border-b border-black/[0.06] dark:border-white/5">
            <Edit3 className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
            <h3 className="font-display font-semibold text-sm text-gray-900 dark:text-white">Dicionário de Pronúncias</h3>
          </div>
          <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed">
            Personalize a pronúncia de palavras ou abreviações que o assistente de voz do dispositivo possa ler de forma equivocada.
          </p>

          <div className="flex flex-col gap-2.5 bg-black/[0.03] dark:bg-white/5 p-3 rounded-2xl border border-black/[0.06] dark:border-white/5">
            <span className="text-[9px] uppercase font-mono text-gray-500 dark:text-gray-400 font-bold">Adicionar Regra de Substituição</span>
            <div className="grid grid-cols-2 gap-2">
              <input 
                type="text" 
                placeholder="Palavra original (ex: AI)" 
                value={newOrigWord}
                onChange={(e) => setNewOrigWord(e.target.value)}
                className="px-3 py-2 text-base bg-white/80 dark:bg-white/5 border border-black/10 dark:border-white/10 rounded-xl text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500"
              />
              <input 
                type="text" 
                placeholder="Pronúncia (ex: inteligência artificial)" 
                value={newReplWord}
                onChange={(e) => setNewReplWord(e.target.value)}
                className="px-3 py-2 text-base bg-white/80 dark:bg-white/5 border border-black/10 dark:border-white/10 rounded-xl text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={handleAddPronunciation}
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition"
            >
              Adicionar Regra
            </button>
          </div>

          <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
            <span className="text-[9px] uppercase font-mono text-gray-500">Substituições Ativas ({settings.pronunciations?.length || 0})</span>
            {(!settings.pronunciations || settings.pronunciations.length === 0) ? (
              <p className="text-[10px] text-gray-500 italic text-center py-2">Nenhuma regra de pronúncia cadastrada.</p>
            ) : (
              settings.pronunciations.map((rule) => (
                <div key={rule.id} className="flex items-center justify-between p-2 rounded-xl bg-black/[0.04] dark:bg-white/5 border border-black/[0.06] dark:border-white/5 text-xs">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="font-semibold text-gray-800 dark:text-gray-300 truncate">{rule.original}</span>
                    <span className="text-gray-500 font-mono">➔</span>
                    <span className="text-indigo-600 dark:text-indigo-300 truncate italic">"{rule.replaced}"</span>
                  </div>
                  <button
                    onClick={() => handleRemovePronunciation(rule.id)}
                    className="p-1.5 text-red-500 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition"
                    title="Remover regra"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* SECTION C: Backup, Restoration & local data storage */}
        <div className="liquid-glass rounded-3xl p-6 border border-black/[0.08] dark:border-white/10 shadow flex flex-col gap-5">
          <div className="flex items-center gap-2 pb-3 border-b border-black/[0.06] dark:border-white/5">
            <HardDrive className="w-5 h-5 text-blue-500 dark:text-blue-400" />
            <h3 className="font-display font-semibold text-sm text-gray-900 dark:text-white">Backup e Armazenamento</h3>
          </div>

          <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed">
            Faça download dos seus metadados de biblioteca, notas pessoais, marcadores e destaques, ou carregue um arquivo existente de backup.
          </p>

          <div className="flex gap-3">
            <button
              onClick={handleExportBackup}
              className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-black/[0.04] dark:bg-white/5 hover:bg-black/[0.08] dark:hover:bg-white/10 text-xs text-gray-800 dark:text-white border border-black/[0.06] dark:border-white/5 transition"
            >
              <Download className="w-4 h-4 text-blue-500 dark:text-blue-400" />
              <span>Exportar Dados</span>
            </button>

            <label className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-black/[0.04] dark:bg-white/5 hover:bg-black/[0.08] dark:hover:bg-white/10 text-xs text-gray-800 dark:text-white border border-black/[0.06] dark:border-white/5 transition cursor-pointer">
              <Upload className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              <span>Importar Backup</span>
              <input 
                type="file"
                accept=".json"
                onChange={handleImportBackup}
                className="hidden"
              />
            </label>
          </div>

          <div className="border-t border-black/[0.06] dark:border-white/5 my-1" />

          {/* Delete Cache cleaner */}
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 block">Limpar Cache de Leitura</span>
              <span className="text-[9px] text-gray-500">Remove temporários locais sem apagar livros</span>
            </div>
            <button
              onClick={() => {
                onClearCache();
                alert("Cache e configurações restauradas aos padrões com sucesso.");
              }}
              className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-500 dark:text-red-400 text-xs transition"
              title="Limpar Cache"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* SECTION D: Feedback, Support & Policies */}
        <div className="liquid-glass rounded-3xl p-6 border border-black/[0.08] dark:border-white/10 shadow flex flex-col gap-5">
          <div className="flex items-center gap-2 pb-3 border-b border-black/[0.06] dark:border-white/5">
            <ShieldCheck className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
            <h3 className="font-display font-semibold text-sm text-gray-900 dark:text-white">Sobre e Legal</h3>
          </div>

          <div className="flex flex-col gap-3">
            <button
              onClick={() => setShowFeedbackModal(true)}
              className="flex items-center justify-between p-3 rounded-2xl bg-black/[0.04] dark:bg-white/5 hover:bg-black/[0.08] dark:hover:bg-white/10 text-xs text-left text-gray-800 dark:text-gray-300 transition"
            >
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-purple-500 dark:text-purple-400" />
                <span>Enviar Comentários / Feedback</span>
              </div>
              <Check className="w-4 h-4 text-gray-400 dark:text-gray-600" />
            </button>

            <button
              onClick={() => setShowPrivacyModal(true)}
              className="flex items-center justify-between p-3 rounded-2xl bg-black/[0.04] dark:bg-white/5 hover:bg-black/[0.08] dark:hover:bg-white/10 text-xs text-left text-gray-800 dark:text-gray-300 transition"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                <span>Política de Privacidade</span>
              </div>
              <Check className="w-4 h-4 text-gray-400 dark:text-gray-600" />
            </button>
          </div>

          {/* Version details footer */}
          <div className="text-center text-[9px] font-mono text-gray-500 dark:text-gray-600 mt-2">
            <p>YuBooks Reader v1.0.0</p>
            <p className="mt-0.5">Sync Google</p>
          </div>
        </div>
      </div>

      {/* 2. Feedback Modal */}
      {showFeedbackModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md"
          onClick={() => {
            if (!feedbackSending) {
              setFeedbackStatus(null);
              setShowFeedbackModal(false);
            }
          }}
        >
          <div
            className="liquid-glass rounded-3xl p-6 w-full max-w-sm border border-black/10 dark:border-white/20 animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display font-semibold text-base text-gray-900 dark:text-white">Enviar Feedback</h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 mb-4">
              Apenas seu primeiro nome e a mensagem serão enviados.
            </p>
            
            <textarea
              value={feedbackText}
              onChange={(e) => {
                setFeedbackText(e.target.value);
                if (feedbackStatus) setFeedbackStatus(null);
              }}
              maxLength={2000}
              disabled={feedbackSending}
              placeholder="Digite o que podemos melhorar ou novos recursos..."
              className="w-full text-base bg-black/[0.04] dark:bg-white/5 rounded-xl border border-black/10 dark:border-white/10 p-3 text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 h-28 no-scrollbar mb-3 resize-none disabled:opacity-60"
            />

            {feedbackStatus && (
              <p
                className={`text-xs mb-3 rounded-xl px-3 py-2 ${
                  feedbackStatus.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                    : 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/20'
                }`}
              >
                {feedbackStatus.text}
              </p>
            )}

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                disabled={feedbackSending}
                onClick={() => {
                  setFeedbackText('');
                  setFeedbackStatus(null);
                  setShowFeedbackModal(false);
                }}
                className="px-4 py-2 rounded-xl text-xs bg-black/[0.05] dark:bg-white/5 text-gray-700 dark:text-gray-300 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={feedbackSending || feedbackText.trim().length < 3}
                onClick={async () => {
                  const message = feedbackText.trim();
                  if (message.length < 3 || feedbackSending) return;
                  const firstName = (userProfile.name || '').trim().split(/\s+/)[0] || 'Leitor';
                  setFeedbackSending(true);
                  setFeedbackStatus(null);
                  try {
                    if (isCapacitorNative()) {
                      await sendFeedbackDirect(firstName, message);
                    } else {
                      const res = await fetch('/api/feedback', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ firstName, message }),
                      });
                      const raw = await res.text();
                      let data: any = null;
                      try {
                        data = raw ? JSON.parse(raw) : null;
                      } catch {
                        data = null;
                      }
                      if (!res.ok) {
                        throw new Error(data?.error || 'Falha ao enviar feedback.');
                      }
                    }
                    setFeedbackText('');
                    setFeedbackStatus({
                      type: 'success',
                      text: 'Feedback enviado com sucesso! Obrigado por ajudar o YuBooks.',
                    });
                    setTimeout(() => {
                      setFeedbackStatus(null);
                      setShowFeedbackModal(false);
                    }, 1800);
                  } catch (err: any) {
                    setFeedbackStatus({
                      type: 'error',
                      text: err?.message || 'Não foi possível enviar agora. Tente novamente.',
                    });
                  } finally {
                    setFeedbackSending(false);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs text-white font-medium hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5"
                style={{ backgroundColor: accentColor }}
              >
                {feedbackSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{feedbackSending ? 'Enviando...' : 'Enviar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Privacy Policy Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md" onClick={() => setShowPrivacyModal(false)}>
          <div className="liquid-glass rounded-3xl p-6 w-full max-w-md border border-black/10 dark:border-white/20 animate-scale-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-semibold text-base text-gray-900 dark:text-white mb-2">Diretrizes de Privacidade</h3>
            <div className="text-xs text-gray-700 dark:text-gray-300 space-y-3 max-h-60 overflow-y-auto no-scrollbar pr-1">
              <p>O YuBooks Reader valoriza imensamente a segurança e o sigilo de seus dados literários.</p>
              <p><strong>1. Armazenamento Local:</strong> Todos os seus eBooks importados, páginas marcadas e notas permanecem guardados na memória local do seu dispositivo para leitura offline.</p>
              <p><strong>2. Ausência de Rastreamento:</strong> Não possuímos ferramentas de analytics invasivos nem rastreadores de publicidade de terceiros.</p>
              <p><strong>3. Conta Google e Tradução:</strong> Ao entrar com o Google, apenas seu perfil, preferências e progresso de leitura são sincronizados. Na tradução, apenas o texto enviado é processado para gerar a versão traduzida.</p>
            </div>

            <button
              onClick={() => setShowPrivacyModal(false)}
              className="w-full mt-6 py-2.5 rounded-xl text-xs font-semibold text-white text-center hover:brightness-110 transition"
              style={{ backgroundColor: accentColor }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

export default Settings;
