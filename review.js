/* Offline recap and optional, user-initiated sharing. Never serialize a whole
   session or digest here. The only outgoing data is the visible review text. */
'use strict';
const WorkoutReview = (() => {
  const endpointKey = 'liftlog.review.url';
  function recap(db, session) {
    const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.LiftCore;
    const unit = db.settings?.unit === 'kg' ? 'kg' : 'lb';
    const ordered = db.sessions.slice().sort((a,b) => a.date.localeCompare(b.date) ||
      String(a.start || '').localeCompare(String(b.start || '')));
    const index = ordered.findIndex(s => s.id === session.id);
    const mode = s => s.checkIn ? 'check-in' : s.quick || (s.built && s.effort === 'easy') ? 'easy' : 'regular';
    const previous = new Map();
    for (let i = index-1; i >= 0; --i) {
      const past = ordered[i];
      if (mode(past) !== mode(session)) continue;
      for (const item of past.ex) {
        const name = C.canon(item.name,db);
        if (previous.has(name) || !Object.hasOwn(C.CATALOG,name)) continue;
        const entry = C.readEntry(db,past,item);
        if (entry.work.length) previous.set(name,entry);
      }
    }
    const lines = [], differences = [];
    let focus = '', jumps = 0, work = 0;
    const setLabel = (set,info) => {
      const load = info.load === 'bw' ? 'BW+' + set.w : info.load === 'assisted' ? 'assist ' + Math.abs(set.w) : String(set.w);
      return load + '×' + set.r + (Number.isFinite(+set.rir) && set.rir !== '' ? ' @' + (+set.rir) + ' RIR' : '');
    };
    session.ex.forEach((item,i) => {
      const entry = C.readEntry(db,session,item);
      const {name,info} = entry;
      const label = Object.hasOwn(C.CATALOG,name) ? name : 'Custom movement ' + (i+1);
      if (info.kind === 'power') {
        const reps = entry.sets.filter(s => !s.warm && s.r > 0).map(s => s.r);
        if (reps.length) lines.push(label + ' · reps ' + reps.join(', '));
        jumps += C.jumpReps(entry);
        return;
      }
      if (!entry.work.length) return;
      work += entry.work.length;
      const t = C.parseTarget(item.target);
      const target = t.sets ? ' · target ' + t.sets + '×' + t.lo + (t.hi !== t.lo ? '–' + t.hi : '') : '';
      let sentence = label + target + ' · logged ' + entry.work.map(s => setLabel(s,info)).join(', ');
      const past = previous.get(name);
      if (past?.best && entry.best && !['bw','assisted'].includes(info.load) && info.kind !== 'core') {
        const delta = C.round1((entry.best/past.best-1)*100);
        sentence += ' · estimated max ' + past.best + ' → ' + entry.best;
        differences.push({label,delta});
      }
      if (!focus && t.lo && entry.work.some(s=>s.r<t.lo)) {
        focus = label + ' had a set below the planned rep range. Review the load and rest time next time.';
      }
      lines.push(sentence);
    });
    const best = differences.sort((a,b)=>b.delta-a.delta)[0];
    const highlight = best && best.delta > 0
      ? best.label + ' was up ' + best.delta + '% in estimated max versus your last matching session.'
      : work ? work + (work === 1 ? ' working set recorded.' : ' working sets recorded.')
      : jumps ? jumps + ' jumps recorded.' : 'Session recorded.';
    const next = focus || (mode(session) === 'easy' ? 'This was a light session. Compare it with other easy days.' :
      !work ? 'Power practice stays separate from your lifting records.' :
      best ? 'Compare reps at the same load and effort next time.' : 'Use these sets as a reference when you repeat the lifts.');
    const prompt = [
      'Review my ' + mode(session) + ' workout. Give one win, one thing to watch and one specific focus for next time. Keep it brief. Avoid making assumptions about form, injury or missed sets.',
      'Working sets only. Load in ' + unit + ' × reps. RIR means reps left in reserve. Estimated max changes compare with the previous matching workout type.',
      ...lines
    ].join('\n');
    return { highlight, next, prompt, available:lines.length>0 };
  }

  function validateEndpoint(text) {
    if (!text.trim()) return '';
    const u = new URL(text.trim());
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash ||
        u.pathname !== '/review' || u.hostname.endsWith('.openai.com')) throw new Error('Use your own HTTPS /review address.');
    return u.href;
  }
  function endpoint() {
    try { return validateEndpoint(localStorage.getItem(endpointKey) || ''); } catch { return ''; }
  }
  function settings(root) {
    const c = card(root,'Workout feedback');
    c.appendChild(el('p','muted small','After a session, tap Review workout for an offline recap. You can copy a short summary into ChatGPT without an API key.'));
    const more = el('details');
    const url = el('input'); url.type='url'; url.placeholder='https://your-server.example/review';
    url.value = endpoint(); url.setAttribute('aria-label','Private feedback endpoint');
    more.append(el('summary','','Connect a private OpenAI server'),
      el('p','muted small','Optional. Use a server you control. Keep the OpenAI key there. Only the server address is saved on this device. Clear the address to disconnect.'),
      url, btn('','Save address',() => {
        try {
          const address = validateEndpoint(url.value);
          if (address) localStorage.setItem(endpointKey,address);
          else localStorage.removeItem(endpointKey);
          url.value=address; toast(address ? 'Feedback server saved' : 'Disconnected');
        } catch { toast('Enter your own HTTPS address ending in /review'); }
      }));
    c.appendChild(more);
  }
  function addServer(sh, input, url) {
    const details = el('details');
    const code = el('input'); code.type='password'; code.autocomplete='off';
    code.placeholder='Private server access code'; code.setAttribute('aria-label',code.placeholder);
    const answer = el('p','review-answer'); answer.setAttribute('role','status');
    const controller = new AbortController();
    sh.addEventListener('dismiss',()=>{code.value='';controller.abort();},{once:true});
    const ask = btn('big','Send preview for feedback', async () => {
      const secret = code.value.trim(), text = input.value.trim();
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(secret) || /^sk-/i.test(secret)) {
        code.value=''; answer.textContent='Use your server access code. Keep API keys on the server.'; return;
      }
      if (!text || text.length>5000) {answer.textContent='Use 1 to 5,000 characters.';return;}
      code.value=''; ask.disabled=true; input.readOnly=true; answer.textContent='Reviewing…';
      const timeout=setTimeout(()=>controller.abort(),30000);
      try {
        const response = await fetch(url,{ method:'POST',signal:controller.signal,credentials:'omit',cache:'no-store',
          redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json', Authorization:'Bearer '+secret},
          body:JSON.stringify({text}) });
        if (!response.ok) throw Error();
        const result = await response.json();
        if (typeof result.feedback !== 'string' || !result.feedback.trim()) throw Error();
        answer.textContent = result.feedback;
      } catch {
        answer.textContent = controller.signal.aborted ? 'Request timed out. Reopen this review to try again.' :
          'Feedback unavailable. Check your server and access code. Your workout is unchanged.';
      } finally {
        clearTimeout(timeout); ask.disabled=controller.signal.aborted; input.readOnly=false;
      }
    });
    details.append(el('summary','','Ask via OpenAI API'),
      el('p','muted small','Send only the preview text through '+new URL(url).host+' to OpenAI. API charges may apply. The response stays here until you close this review.'),
      code,ask,answer);
    sh.appendChild(details);
  }
  function open(session) {
    const data = recap(db,session);
    openSheet(sh => {
      sh.classList.add('review-sheet');
      const head = el('div','edge');
      head.append(el('div','eyebrow','On this device'),btn('link','Close',closeSheet));
      sh.append(head,el('h2','','Workout review'),el('p','',data.highlight));
      if (!data.available) { sh.appendChild(el('p','muted','No working sets to compare yet.')); return; }
      sh.append(el('p','note',data.next),el('h3','','Ask ChatGPT'),
        el('p','muted small','Edit the text below, then copy and paste it into a chat. This preview leaves out notes, dates, body measurements and custom names.'));
      const input = el('textarea'); input.value=data.prompt; input.setAttribute('aria-label','Review preview');
      const status=el('p','muted small'); status.setAttribute('role','status');
      const buttons=el('div','tool-row');
      buttons.append(btn('primary','Copy review', async () => {
        try { await navigator.clipboard.writeText(input.value); status.textContent='Copied. Open ChatGPT, paste and send when ready.'; }
        catch { input.focus(); input.select(); status.textContent='Select Copy, then paste the text into ChatGPT.'; }
      }),btn('','Open ChatGPT ↗',()=>window.open('https://chatgpt.com/','_blank','noopener,noreferrer')));
      sh.append(input,buttons,status);
      const url=endpoint();
      if (url) addServer(sh,input,url);
    });
  }
  function button(session) {
    const b=btn('review-button','Review workout',()=>open(session));
    b.appendChild(el('span','','↗')); return b;
  }
  return { recap, validateEndpoint, settings, button };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WorkoutReview;
