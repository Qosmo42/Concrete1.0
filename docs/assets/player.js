// Phrase boundaries and peaks from the bundled, synthetic English recording.
(() => {
  const {times, bars} = {"times": [0, 1.008, 2.558, 3.958, 5.87, 6.828], "bars": [0, 0, 1, 8, 54, 88, 100, 95, 100, 68, 95, 82, 69, 76, 69, 50, 30, 5, 2, 2, 0, 0, 0, 0, 0, 1, 2, 33, 54, 60, 68, 70, 66, 78, 83, 85, 74, 100, 29, 39, 25, 93, 97, 74, 63, 36, 56, 60, 54, 28, 92, 59, 26, 4, 1, 1, 0, 0, 0, 0, 0, 1, 5, 38, 78, 100, 81, 55, 37, 68, 55, 23, 67, 62, 22, 17, 46, 58, 54, 47, 39, 31, 33, 40, 28, 7, 1, 1, 0, 0, 0, 0, 0, 0, 1, 25, 44, 45, 100, 91, 78, 75, 62, 61, 62, 58, 73, 68, 65, 25, 90, 78, 23, 61, 58, 49, 67, 53, 39, 38, 40, 51, 58, 53, 42, 37, 29, 10, 11, 8, 2, 1, 1, 0, 0, 0, 0, 0, 1, 12, 22, 100, 94, 94, 90, 62, 56, 39, 44, 42, 37, 11, 3, 2, 2, 0, 0, 0]};
  const media = byId('call');
  const play = byId('listen');
  const trim = byId('cut');
  const volume = byId('volume');
  const seek = byId('seek');
  const track = byId('track-bars');
  const duration = times.at(-1);
  const texts = window.examples.en.chunks;
  let reduced = false, frame = 0, last = -1;
  const start = () => reduced ? times[2] : 0;
  const end = () => reduced ? times[4] : duration;
  const pos = n => n/duration * 632;
  const index = time => Math.min(4,times.findLastIndex(t => t <= time+.0001));
  const pad = n => String(n).padStart(2,'0');
  const stamp = t => '00:' + pad(Math.floor(t)) + '.' + Math.floor((t % 1)*10);

  track.innerHTML = '<rect x="'+pos(times[2])+'" y="0" width="'+pos(times[4]-times[2])+'" height="108" fill="currentColor" opacity=".08"/>' +
    Array.from({length:63},(_,i)=>'<path stroke="currentColor" opacity=".45" stroke-width="1" d="M'+(5+10*i)+' 0v'+(i%5===0?7:3)+'"/>').join('') +
    bars.map((v,i)=>{
      const t=(i+.5)/bars.length*duration;
      const h = Math.max(3,.86*v);
      const retained = t>=times[2] && t<times[4];
      return '<rect ' + (retained?'':'class="cuttable" ') + 'x="'+(i*4+.5)+'" y="'+(56-h/2)+'" width="2.9" height="'+h+'" rx="1.25" fill="currentColor"/>';
    }).join('')+
    [times[2],times[4]].map(t=>'<path stroke="currentColor" stroke-width="1.45" d="M'+pos(t)+' 0v108"/>').join('');

  function update() {
    const t=Math.min(end(),Math.max(start(),media.currentTime));
    const i=index(Math.max(0,Math.min(t,end()-.001)));
    if (i!==last) {
      [...byId('original').children].forEach((row,n) => row.classList.toggle('listening',!media.paused && i === n));
      last=i;
      byId('phrase-no').textContent = pad(i+1)+' / 05';
      byId('screen-text').textContent = '“'+texts[i].text+'”';
    }
    byId('head').style.left = (100*t/duration)+'%';
    byId('counter').textContent = stamp(t);
    seek.value = Math.round(t*1000);
    seek.setAttribute('aria-valuetext',t.toFixed(1)+' seconds');
  }
  function stop() {
    media.pause();
    media.currentTime=start();
    update();
  }
  function tick() {
    if (!media.paused && media.currentTime>=end()-.012) stop();
    update();
    if (!media.paused) frame=requestAnimationFrame(tick);
  }
  function sync() {
    const paused=media.paused;
    play.innerHTML=icon(paused?'play':'pause');
    play.title=paused?'Play example':'Pause example';
    play.setAttribute('aria-label',play.title);
    play.setAttribute('aria-pressed',String(!paused));
    cancelAnimationFrame(frame);
    last=-1;
    if(!paused) tick(); else update();
  }
  media.onplay=media.onpause=sync;
  media.onended=stop;
  media.addEventListener('rewind', () => {
    if (reduced) trim.click();
    stop();
  });
  media.onseeked=update;
  media.ontimeupdate=()=>{ if (reduced && media.currentTime>=end()) stop(); };
  play.onclick=()=>{
    if (!media.paused) {media.pause();return;}
    if(media.currentTime>=end()-.01 || media.currentTime<start()) media.currentTime=start();
    media.play().catch(()=>notify('Playback unavailable. Read the English transcript in the studio.'));
  };
  trim.onclick=()=>{
    reduced=!reduced;
    trim.setAttribute('aria-pressed',String(reduced));
    track.classList.toggle('trim',reduced);
    byId('tape-mode').textContent=reduced?'Trimmed':'Full call';
    media.currentTime=start();
    update();
  };
  const jump = t => {
    media.currentTime=Math.max(start(), Math.min(end()-.015,t));
    update();
  };
  seek.max=Math.round(duration*1000);
  seek.step=10;
  seek.oninput=()=>jump(Number(seek.value)/1000);
  byId('next').onclick=()=>jump(times[index(media.currentTime)+1]>=end()?start():times[index(media.currentTime)+1]);
  byId('prev').onclick=()=>jump(times[index(media.currentTime)-1]>=start()?times[index(media.currentTime)-1]:times[reduced?3:4]);
  volume.oninput=()=>{
    media.volume=Number(volume.value)/100;
  };
  volume.oninput();
  update();
})();
