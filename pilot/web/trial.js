(() => {
  'use strict';

  const copy = {
    sequence: ['First three on the new keyboard', 'პირველი სამი ცდა სხვა კლავიატურაზე'],
    yes: ['Match', 'დაემთხვა'],
    no: ['Review', 'გადამოწმება'],
    falseMatch: [
      'Different typist matched. This is a false match.',
      'სხვა მონაწილის რიტმი დაემთხვა. ეს მცდარი დამთხვევაა.',
    ],
    tag: ['Server trial', 'სერვერის ტესტი'],
    title: ['How stable is your rhythm?', 'რამდენად სტაბილურია შენი რიტმი?'],
    intro: [
      'Try the same phrase at a different pace or on another keyboard.',
      'ერთი და იგივე ფრაზა აკრიფე სხვა ტემპით ან სხვა კლავიატურაზე.',
    ],
    end: ['End & delete', 'დასრულება და წაშლა'],
    enroll: ['Build a baseline', 'საწყისი პროფილი'],
    compare: ['Compare attempts', 'მცდელობების შედარება'],
    training: [
      'Type this phrase eight times on your usual keyboard. Take a practice run before you start.',
      'ეს ფრაზა ჩვეულ კლავიატურაზე რვაჯერ აკრიფე. დაწყებამდე შეგიძლია გაივარჯიშო.',
    ],
    ready: [
      'Choose a condition before typing. Each attempt uses the same eight-sample baseline.',
      'აკრეფამდე აირჩიე პირობა. ყველა მცდელობა იმავე რვა ნიმუშს შედარდება.',
    ],
    caption: ['Test phrase · lowercase letters and digits', 'საცდელი ფრაზა · პატარა ასოები და ციფრები'],
    consentText: [
      'Only use the phrase shown. Each submission sends key hold times and intervals to this server. Your sign-in stays unchanged.',
      'გამოიყენე მხოლოდ ნაჩვენები ფრაზა. გაგზავნისას ეს სერვერი მიიღებს კლავიშებზე დაყოვნების დროს და დაჭერებს შორის ინტერვალებს. ანგარიშზე შესვლა უცვლელი რჩება.',
    ],
    agree: [
      'I agree to share my timings for this trial.',
      'თანახმა ვარ, ამ ცდისთვის გავაზიარო აკრეფის დროები.',
    ],
    start: ['Start private trial', 'ტესტის დაწყება'],
    condition: ['Condition', 'პირობა'],
    usual: ['Usual pace', 'ჩვეული ტემპი'],
    slower: ['Slower pace', 'ნელი ტემპი'],
    keyboard: ['New keyboard', 'სხვა კლავიატურა'],
    guest: ['Different typist', 'სხვა მონაწილე'],
    guestText: [
      'As the second typist, I agree to send my timings for the same trial.',
      'როგორც მეორე მონაწილე, თანახმა ვარ ამ ცდისთვის გავაგზავნო ჩემი აკრეფის დროები.',
    ],
    inputLabel: ['Type the test phrase here', 'აქ აკრიფე საცდელი ფრაზა'],
    instructions: [
      'Release all keys, then press Enter. Backspace clears the attempt.',
      'აუშვი ყველა კლავიშს, შემდეგ დააჭირე Enter-ს. Backspace ასუფთავებს ველს.',
    ],
    save: ['Add sample', 'დამატება'],
    send: ['Compare', 'შედარება'],
    report: ['Session report', 'სესიის ანგარიში'],
    counts: ['Matches / tests', 'დამთხვევა / ცდა'],
    note: [
      'A match for a different typist is an error. Only complete comparisons count. The eight baseline samples are excluded.',
      'სხვა მონაწილის დამთხვევა შეცდომაა. ითვლება მხოლოდ სრული შედარებები. საწყისი რვა ნიმუში გამორიცხულია.',
    ],
    privacyTitle: ['What the server keeps', 'რას ინახავს სერვერი'],
    privacy: [
      'The server replaces the first eight samples with a timing profile and keeps counts for each condition. Data stays in memory for up to 30 minutes from the start. Use End & delete to erase it sooner. Reloading loses access to this trial.',
      'პირველ რვა ნიმუშს დროების პროფილი ცვლის. სერვერი ინახავს თითოეული პირობის ჯამურ შედეგსაც. მონაცემები მეხსიერებაში რჩება დაწყებიდან მაქსიმუმ 30 წუთით. წასაშლელად აირჩიე „დასრულება და წაშლა“. გვერდის განახლებით მიმდინარე ცდაზე წვდომას დაკარგავ.',
    ],
    author: ['Created by Giorgi Inashvili', 'ავტორი · გიორგი ინაშვილი'],
    invitation: [
      'Tried this on your server? Share a short field report in GitHub Issues.',
      'გამოსცადე შენს სერვერზე? გაგვიზიარე მოკლე ანგარიში GitHub Issues-ში.',
    ],
    preview: ['Preview field report', 'ანგარიშის ნახვა'],
    instructionsShare: [
      'Review the totals. To share them, choose Issues → New issue → Server field report on GitHub, or comment on a similar report. Remove any sensitive details. Nothing is posted automatically.',
      'გადაამოწმე ჯამები. გასაზიარებლად GitHub-ზე აირჩიე Issues → New issue → Server field report ან დაწერე კომენტარი მსგავს ტესტზე. გამოტოვე პირადი ინფორმაცია. ავტომატურად არაფერი ქვეყნდება.',
    ],
    copy: ['Copy summary', 'შეჯამების კოპირება'],
    copied: [
      'Copied. You can paste these counts into an issue.',
      'დაკოპირდა. შედეგები შეგიძლია ჩასვა GitHub-ზე.',
    ],
    manual: ['Select and copy the text manually.', 'მონიშნე და დააკოპირე ტექსტი.'],
    deleted: ['Trial deleted from the server.', 'ცდა სერვერიდან წაიშალა.'],
    unavailable: [
      'The trial has expired or is unavailable. Start again to build a new baseline.',
      'ცდა დასრულდა ან მიუწვდომელია. ახალი პროფილისთვის თავიდან დაიწყე.',
    ],
    error: [
      'Could not confirm the request. End this trial or let it expire before starting again.',
      'მოთხოვნის შედეგი უცნობია. ხელახლა დაწყებამდე დაასრულე ცდა ან დაელოდე ვადის გასვლას.',
    ],
    capacity: ['The server is busy. Try again later.', 'სერვერი დატვირთულია. სცადე მოგვიანებით.'],
    invalid: [
      'Type the exact phrase manually on a physical keyboard. No sample sent.',
      'ზუსტი ფრაზა ხელით აკრიფე ფიზიკურ კლავიატურაზე. ნიმუში არ გაიგზავნა.',
    ],
    release: ['Release all keys before sending.', 'გაგზავნამდე აუშვი ყველა კლავიშს.'],
    saved: ['Sample added', 'ნიმუში დაემატა'],
    built: [
      'Baseline ready. Your next attempt is a comparison.',
      'პროფილი მზადაა. შემდეგი მცდელობა შედარდება.',
    ],
    match: ['Rhythm matched the baseline.', 'რიტმი დაემთხვა საწყის პროფილს.'],
    review: ['Rhythm differed from the baseline.', 'რიტმი განსხვავდება საწყისი პროფილისგან.'],
    complete: [
      'All comparisons complete. Review your report before deleting this trial.',
      'ყველა შედარება დასრულდა. წაშლამდე გადაამოწმე ანგარიში.',
    ],
    left: ['left', 'დარჩა'],
    close: ['Close', 'დახურვა'],
  };
  const el = id => document.getElementById(id);
  const t = key => copy[key][document.documentElement.lang === 'ka' ? 1 : 0];
  const modes = Array.from(el('mode').options, option => option.value);
  const field = el('typed');
  const prompt = 'orbitlane12';
  const capture = captureField(field, submit, highlight);
  // Keep the order in this tab only. The copied report contains totals.
  const firstThree = [];
  let trial = null;
  let timer;
  let busy = false;
  let stopped = false;
  let message = '';

  function comparing() {
    return trial && trial.enrolled === trial.required;
  }

  function highlight() {
    Array.from(el('prompt').children).forEach((key, i) => {
      key.className = i >= field.value.length ? '' : field.value[i] === prompt[i] ? 'hit' : 'miss';
    });
  }

  function guest() {
    return comparing() && el('mode').value === 'guest';
  }

  function render() {
    const testing = comparing();
    const enrolled = trial?.enrolled || 0;
    const total = trial?.required || 8;
    const complete = trial?.remaining === 0;
    el('end').hidden = !trial;
    el('end').disabled = busy;
    el('invite').hidden = !!trial;
    el('consent').disabled = busy;
    el('start').disabled = busy || !el('consent').checked;
    el('stage').textContent = t(testing ? 'compare' : 'enroll');
    el('step').textContent = testing ? '02' : '01';
    el('done').textContent = testing ? trial.remaining + ' ' + t('left') : enrolled + ' / ' + total;
    el('meter').replaceChildren(
      ...Array.from({ length: total }, (_, i) => {
        const bar = document.createElement('span');
        if (i < enrolled) bar.className = 'filled';
        return bar;
      })
    );
    el('guide').textContent = t(complete ? 'complete' : testing ? 'ready' : 'training');
    el('experiment').hidden = !trial || complete || stopped;
    el('settings').hidden = !testing;
    el('mode').disabled = busy;
    el('guestConsent').hidden = !guest();
    el('guest').disabled = busy;
    field.disabled = busy || !trial || (guest() && !el('guest').checked);
    el('send').disabled = field.disabled;
    el('send').textContent = t(testing ? 'send' : 'save');
    el('status').textContent = message ? t(message) : '';
    el('status').className = ['saved', 'match', 'built', 'deleted'].includes(message) ? 'good' : '';
    el('summary').disabled = busy || !trial || trial.step <= total;
    el('sequence').hidden = !firstThree.length && !(testing && el('mode').value === 'keyboard');
    el('firstThree').replaceChildren(
      ...[0, 1, 2].map(index => {
        const item = document.createElement('li');
        const outcome = firstThree[index];
        const label = outcome === 'match' ? t('yes') : outcome ? t('no') : '—';
        item.textContent = index + 1 + ' · ' + label;
        item.className = outcome || '';
        return item;
      })
    );
    el('rows').replaceChildren(
      ...modes.map(key => {
        const row = document.createElement('li');
        const label = document.createElement('span');
        const value = document.createElement('span');
        const count = trial?.counts[key];
        if (count?.attempts) {
          row.className = key === 'guest' && count.matches ? 'warn' : 'measured';
          value.textContent = count.matches + ' / ' + count.attempts;
        } else {
          value.textContent = '—';
        }
        label.textContent = t(key);
        row.append(label, value);
        return row;
      })
    );
    highlight();
  }

  function reset(note) {
    clearTimeout(timer);
    if (el('share').open) el('share').close();
    el('text').value = '';
    el('mode').value = 'usual';
    el('consent').checked = el('guest').checked = false;
    trial = null;
    firstThree.length = 0;
    stopped = false;
    capture.clear();
    message = note;
    render();
  }

  async function post(action, data) {
    if (busy) return;
    busy = true;
    render();
    const headers = { 'Content-Type': 'application/json', 'X-Keyprint': 'pilot-v1' };
    if (trial) headers['X-Keyprint-Trial'] = trial.token;
    try {
      const response = await fetch('./' + action, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers,
        body: JSON.stringify(data),
      });
      if (response.status === 404) return reset('unavailable');
      if (response.status === 429) {
        message = 'capacity';
        return;
      }
      if (!response.ok) throw new Error('Trial unavailable');
      const result = await response.json();
      if (action === 'end') return reset('deleted');
      if (action === 'start') {
        if (result.phrase !== prompt) throw new Error('Different phrase');
        trial = result;
        timer = setTimeout(() => reset('unavailable'), result.lifetime * 1000);
        message = '';
      } else if (trial) {
        if (data.condition === 'keyboard' && result.outcome && firstThree.length < 3) {
          firstThree.push(result.outcome);
        }
        Object.assign(trial, result);
        message = result.outcome || (comparing() ? 'built' : 'saved');
        if (data.condition === 'guest' && result.outcome === 'match') message = 'falseMatch';
      }
    } catch {
      // A timeout might have committed the sample. Never submit it a second time.
      stopped = !!trial;
      message = 'error';
    } finally {
      busy = false;
      render();
      if (trial && !stopped && trial.remaining && !field.disabled) field.focus();
    }
  }

  function submit() {
    if (busy || !trial || field.disabled || stopped || !trial.remaining) return;
    if (capture.holding()) {
      message = 'release';
      return render();
    }
    const { value, source, gaps, holds } = capture.read();
    capture.clear();
    if (
      value !== prompt ||
      source !== 'typed' ||
      gaps.length !== prompt.length - 1 ||
      holds.length !== prompt.length ||
      ![...gaps, ...holds].every(n => n >= 1 && n <= 3000)
    ) {
      message = 'invalid';
      render();
      field.focus();
      return;
    }
    const condition = comparing() ? el('mode').value : 'baseline';
    post('sample', { step: trial.step, condition, gaps, holds });
  }

  function translate() {
    document.querySelectorAll('[data-t]').forEach(node => (node.textContent = t(node.dataset.t)));
    el('close').setAttribute('aria-label', t('close'));
    render();
  }

  el('language').onclick = () => {
    const ka = document.documentElement.lang === 'en';
    document.documentElement.lang = ka ? 'ka' : 'en';
    el('language').lang = ka ? 'en' : 'ka';
    el('language').title = ka ? 'English' : 'ქართული';
    el('language').textContent = ka ? 'EN' : 'KA';
    translate();
  };
  el('consent').onchange = render;
  el('start').onclick = () => {
    if (el('consent').checked && !trial) post('start', { consent: true });
  };
  el('send').onclick = submit;
  el('end').onclick = () => post('end', {});
  el('mode').onchange = () => {
    capture.clear();
    el('guest').checked = false;
    message = '';
    render();
    if (!guest()) field.focus();
  };
  el('guest').onchange = () => {
    capture.clear();
    render();
    if (!field.disabled) field.focus();
  };
  el('summary').onclick = () => {
    const lines = [
      'Keyprint 3.1 · one server trial · 8 baseline samples',
      '',
      'Condition | Matches | Complete comparisons',
      '--- | ---: | ---:',
    ];
    for (const key of modes) {
      const { matches, attempts } = trial.counts[key];
      if (attempts) lines.push([copy[key][0], matches, attempts].join(' | '));
    }
    lines.push('', 'Conditions are self-reported. A match for a different typist is a false match.');
    el('text').value = lines.join('\n');
    el('copyState').textContent = '';
    el('share').showModal();
  };
  el('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(el('text').value);
      el('copyState').textContent = t('copied');
    } catch {
      el('text').select();
      el('copyState').textContent = t('manual');
    }
  };
  el('close').onclick = () => el('share').close();
  for (const character of prompt) {
    const key = document.createElement('span');
    key.textContent = character;
    el('prompt').append(key);
  }
  translate();
})();
