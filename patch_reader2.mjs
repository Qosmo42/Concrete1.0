import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

// 1. Header Replace
const headerRegex = /<header className="liquid-glass border-b border-white\/10 px-4 py-4 flex items-center justify-between z-40 relative animate-slide-down">.*?<\/header>/s;
const newHeader = `<header className="liquid-glass border-b border-white/10 px-4 py-4 flex items-center justify-between z-40 relative animate-slide-down">
          <div className="flex items-center gap-4">
            <button onClick={onClose} className="p-2 -ml-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition" title="Voltar">
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              onClick={() => {
                setShowBookSearch(!showBookSearch);
                if (showBookSearch) setBookSearchQuery('');
              }}
              className={\`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition \${showBookSearch ? 'bg-white/10 text-white' : ''}\`}
              title="Pesquisar"
            >
              <Search className="w-5 h-5" />
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowSideDrawer(showSideDrawer === 'index' ? null : 'index')}
              className={\`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition \${showSideDrawer === 'index' ? 'bg-white/10 text-white' : ''}\`}
              title="Índice"
            >
              <List className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowSideDrawer(showSideDrawer === 'settings' ? null : 'settings')}
              className={\`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex items-center justify-center \${showSideDrawer === 'settings' ? 'bg-white/10 text-white' : ''}\`}
              title="Configurações de Leitura"
            >
              <span className="font-serif font-bold text-lg leading-none" style={{ display: 'inline-block', width: '20px', height: '20px' }}>A</span>
            </button>
          </div>
        </header>`;

c = c.replace(headerRegex, newHeader);

// 2. Footer Replace
const footerRegex = /<footer className="liquid-glass border-t border-white\/10 px-4 py-3 z-40 relative flex flex-col gap-2 animate-slide-up select-none">.*?<\/footer>/s;
const newFooter = `<footer className="liquid-glass border-t border-white/10 px-4 py-3 z-40 relative flex flex-col gap-2 animate-slide-up select-none">
          {ttsErrorMessage && (
            <div className="flex items-center justify-between bg-red-500/20 border border-red-500/30 rounded-xl px-3 py-2 text-[11px] text-red-200 mb-2">
              <span className="flex-1 text-left">{ttsErrorMessage}</span>
              <button onClick={() => setTtsErrorMessage(null)} className="text-red-400 hover:text-white ml-2 transition font-mono font-bold">✕</button>
            </div>
          )}
          
          <div className="flex items-center gap-2 w-full">
            <button
              id="tts-play-button"
              onClick={isPlaying ? handlePauseSpeech : handlePlaySpeech}
              className="rounded-full text-white shadow-xl hover:scale-105 active:scale-95 transition-all duration-300 relative z-10 flex items-center justify-center w-12 h-12 flex-shrink-0"
              style={{ backgroundColor: accentColor }}
              title={isPlaying ? "Pausar" : "Reproduzir"}
              disabled={isTtsConnecting}
            >
              {isTtsConnecting ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-1" />
              )}
            </button>
            
            <div className="relative">
              <button
                onClick={() => setShowVoiceSelector(!showVoiceSelector)}
                className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex-shrink-0"
                title="Mais Opções"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              
              {showVoiceSelector && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowVoiceSelector(false)} />
                  <div className="absolute bottom-12 left-0 mt-2 w-64 rounded-2xl liquid-glass border border-white/20 z-20 shadow-2xl p-3 flex flex-col gap-3">
                    <div>
                      <div className="text-[10px] font-mono text-gray-400 font-bold uppercase tracking-wider mb-2">Velocidade</div>
                      <div className="flex justify-between items-center bg-white/5 rounded-xl p-1">
                        {[0.75, 1.0, 1.25, 1.5, 2.0].map((s) => (
                          <button
                            key={s}
                            onClick={() => { setSpeechSpeed(s); speechSpeedRef.current = s; }}
                            className={\`px-2 py-1 rounded-lg text-xs transition \${speechSpeed === s ? 'bg-white/20 text-white font-bold' : 'text-gray-400 hover:text-white'}\`}
                          >
                            {s}x
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-mono text-gray-400 font-bold uppercase tracking-wider mb-2">Vozes</div>
                      <div className="flex flex-col gap-1 max-h-40 overflow-y-auto pr-1 no-scrollbar">
                        {sortedVoices.map((v, index) => {
                          const isSelected = selectedVoice?.key === v.key;
                          return (
                            <button
                              key={v.key || index}
                              onClick={() => {
                                setSelectedVoice(v);
                                setShowVoiceSelector(false);
                                if (isPlaying) {
                                  speakCurrentSentence(currentPage, currentSentenceIndex, v);
                                }
                              }}
                              className={\`w-full text-left px-2 py-2 rounded-xl text-xs transition flex items-center justify-between \${isSelected ? 'text-white font-medium bg-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}\`}
                            >
                              <span className="truncate max-w-[180px]">{v.name === 'faber' ? 'Felipe (Offline)' : v.name === 'edresson' ? 'Edresson (Offline)' : v.name} ({v.language})</span>
                              {isSelected && <Check className="w-3 h-3 text-white flex-shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
            
            <button 
              onClick={() => {
                if (currentSentenceIndex > 0) setCurrentSentenceIndex(currentSentenceIndex - 1);
                else if (currentPage > 1) { setCurrentPage(currentPage - 1); setCurrentSentenceIndex(0); }
              }}
              className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex-shrink-0"
              title="Retroceder 10s"
            >
              <RotateCcw className="w-5 h-5 -scale-x-100" />
            </button>
            
            <button 
              onClick={() => {
                setCurrentSentenceIndex(currentSentenceIndex + 1);
              }}
              className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex-shrink-0"
              title="Avançar 10s"
            >
              <RotateCcw className="w-5 h-5" />
            </button>
            
            <div className="flex-1 flex items-center px-2">
              <input 
                type="range"
                min={1}
                max={book.totalPages}
                value={currentPage}
                onChange={(e) => {
                  setCurrentPage(parseInt(e.target.value));
                  setCurrentSentenceIndex(0);
                }}
                className="w-full h-1.5 bg-gray-200 dark:bg-white/10 rounded-full appearance-none cursor-pointer focus:outline-none focus:ring-0"
                style={{
                  background: \`linear-gradient(to right, \${accentColor} 0%, \${accentColor} \${((currentPage-1)/(book.totalPages-1 || 1))*100}%, rgba(255,255,255,0.1) \${((currentPage-1)/(book.totalPages-1 || 1))*100}%, rgba(255,255,255,0.1) 100%)\`
                }}
              />
            </div>
          </div>
          
          <div className="flex justify-between items-center px-2 mt-1 mb-1">
            <span className="text-[11px] text-gray-400 truncate max-w-[70%]">{book.title}</span>
            <span className="text-[11px] text-gray-400 font-medium">{currentPage}/{book.totalPages}</span>
          </div>
        </footer>`;

c = c.replace(footerRegex, newFooter);

fs.writeFileSync('src/components/ReaderView.tsx', c);
