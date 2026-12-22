/* Workout previews, technique videos and strength check-ins. Videos are only
   requested from the bundled catalog, never from a pasted plan or user URL. */
'use strict';
const Studio = (() => {
  const title = (sh, label, name) => {
    const h = el('div', 'edge');
    h.append(el('div', 'eyebrow', label), btn('link', 'Close', closeSheet));
    sh.append(h, el('h2', '', name));
  };
  const demoName = name => name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-');
  const isJump = name => name === 'Box Jump' || name === 'Broad Jump';
  const jump = () => ({ name:'Box Jump', target:'2x3', rest:90,
    cue:'Warm up first. Use a stable low box. Land softly, stand up and step down. Stop if control fades.' });

  function guide(name, back) {
    const n = canon(name,db);
    if (!Object.hasOwn(LiftCues,n)) return library();
    openSheet(sh => {
      title(sh, 'Form guidance', n);
      if (back) sh.prepend(btn('link','‹ Back', back));
      const movie = el('video','form-video');
      movie.muted = true; movie.loop = true; movie.playsInline = true; movie.controls = true;
      movie.setAttribute('aria-label', n + ' · animated technique demonstration');
      const tools = el('div','edge film-tools');
      const label = el('span','muted small','Loading demo…');
      const speed = btn('tiny', 'Half speed', () => {
        movie.playbackRate = movie.playbackRate === 1 ? .5 : 1;
        speed.textContent = movie.playbackRate === 1 ? 'Half speed' : 'Normal speed';
      });
      tools.append(label, speed);
      sh.append(movie,tools);
      const failed = () => {
        movie.hidden = true; speed.hidden = true;
        label.textContent = 'Demo unavailable. Try again online. The cues below work offline.';
      };
      const controller = new AbortController();
      let link;
      sh.addEventListener('dismiss', () => {
        controller.abort();
        if (link) {
          movie.pause(); movie.removeAttribute('src'); movie.load();
          URL.revokeObjectURL(link);
        }
      }, {once:true});
      movie.onerror = failed;
      movie.onloadedmetadata = () => {
        label.textContent = '3D demo · simplified equipment';
        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) movie.play().catch(() => {});
      };
      fetch('demos/' + demoName(n) + '.mp4', { signal: controller.signal })
        .then(response => {
          if (response.status !== 200) throw new Error('Missing demo');
          return response.blob();
        })
        .then(blob => {
          if (controller.signal.aborted) return;
          link = URL.createObjectURL(blob); movie.src = link;
        }).catch(failed);
      LiftCues[n].forEach((text,i) => {
        const step = el('div','cue-step');
        step.append(el('b','', ['Setup','Move','Control'][i]),el('span','',text)); sh.appendChild(step);
      });
      sh.appendChild(el('p','muted small','Use a comfortable range. Stop if you feel pain or lose control.'));
    });
  }

  function guideButton(parent, name, back, small = false) {
    if (!Object.hasOwn(LiftCues,canon(name,db))) return;
    const b = btn('guide-btn' + (small ? ' compact' : ''), small ? '▷' : '▷  Form guidance', () => guide(name, back));
    b.setAttribute('aria-label','Form guidance for ' + name); parent.appendChild(b);
  }

  function library(search = '') {
    openSheet(sh => {
      title(sh,'Form guidance','Movement library');
      const input = el('input'); input.type = 'search'; input.value = search;
      input.placeholder = 'Search lifts or movements'; input.setAttribute('aria-label',input.placeholder);
      const list = el('div','form-list');
      const recent = [...new Set(db.sessions.slice().sort(byDateDesc).slice(0,3).flatMap(s => s.ex.map(e => canon(e.name,db))))];
      const all = Object.keys(LiftCues).sort();
      function draw() {
        list.replaceChildren();
        const query = input.value.trim().toLowerCase();
        const names = [...new Set(['Box Jump', ...recent, ...all])].filter(n => all.includes(n) &&
          (n + ' ' + C.CATALOG[n][3] + ' ' + Object.keys(C.CATALOG[n][0]).map(k => MUSCLE_LABEL[k]).join(' ')).toLowerCase().includes(query));
        list.appendChild(el('p','muted small',names.length ? names.length + ' demos · Tap a lift to watch' : 'No match. Try a muscle or movement.'));
        for (const name of names) {
          const b = btn('library-row',name,() => guide(name, () => library(input.value)));
          b.appendChild(el('span','','▷')); list.appendChild(b);
        }
      }
      input.oninput = draw; draw(); sh.append(input,list);
    });
  }

  function previewExercises(sh, plan, back) {
    const rows = el('div','moves');
    plan.ex.forEach((e,i) => {
      const r = el('div','move');
      const desc = el('div');
      desc.append(el('strong','',canon(e.name,db)),el('div','muted small',showTarget(e.target,e.rest)));
      if (e.changed) desc.appendChild(el('div','change-note',e.from ? 'Replaces ' + e.from : 'New set and rep target'));
      r.append(el('span','',String(i+1).padStart(2,'0')),desc);
      guideButton(r,e.name,back,true); rows.appendChild(r);
    });
    sh.appendChild(rows);
  }

  function showMix(plan, seed = 0, original = false) {
    const chosen = original ? plan : LiftTraining.vary(db,plan,seed);
    openSheet(sh => {
      const again = () => showMix(plan,seed,original);
      title(sh,'Session mix',plan.day);
      const changed = chosen.ex.filter(e => e.changed).length;
      sh.appendChild(el('p','muted small', original ? 'Your original plan.' : changed
        ? chosen.leadNote || 'Keep the opening lifts. Try the highlighted swaps and rep targets.'
        : 'No suitable changes for today. Your original plan is ready.'));
      const controls = el('div','tool-row');
      if (!original && changed) controls.appendChild(btn('','Shuffle again', () => showMix(plan,seed+1)));
      controls.appendChild(btn('',original ? 'Try a mix' : 'Show original', () => showMix(plan,seed,!original)));
      sh.appendChild(controls);
      previewExercises(sh,chosen,again);
      sh.appendChild(btn('primary big','Start ' + (original || !changed ? 'original' : 'this mix'), () => {
        closeSheet(); startSession(chosen);
      }));
    });
  }

  function program(root, plan, training) {
    const chosen = db.settings.mix === false ? plan : training.mix(plan);
    const changes = chosen.ex.filter(e => e.changed);
    const c = card(root,null,'program');
    const h = el('div','edge');
    h.append(el('div','eyebrow','Up next'),el('span','muted small',chosen.ex.length + ' exercises'));
    c.append(h, el('h2','', plan.day), el('div','muted small',chosen.focus || 'From your program'));
    if (changes.length) {
      const swaps = changes.filter(e => e.from);
      const targets = changes.length - swaps.length;
      const summary = [swaps.length && (swaps.length + (swaps.length === 1 ? ' swap' : ' swaps')),
        targets && (targets + (targets === 1 ? ' new rep target' : ' new rep targets'))].filter(Boolean);
      c.appendChild(el('div','change-note mix-summary',summary.join(' · ')));
    }
    c.append(btn('link', changes.length ? 'Review mix or use original  ↗' : 'View exercises  ↗', () => showMix(plan,0,!changes.length)),
      btn('action','Start ' + plan.day + '  →', () => startSession(chosen)));
  }

  function boxJumps() {
    const plan = db.plan || LiftQuick.nextProgram(db);
    openSheet(sh => {
      title(sh,'Power practice','Box jumps');
      sh.append(el('p','', '2 sets of 3 jumps · Rest 90 sec or longer'),
        el('p','muted', jump().cue),
        el('div','note','Choose this when you feel fresh. Skip it if the box or landing space feels uncertain.'));
      guideButton(sh,'Box Jump',boxJumps);
      if (plan?.ex && !plan.ex.some(e=>exInfo(e.name,db).kind === 'power')) {
        sh.appendChild(btn('primary big','Add before ' + plan.day, () => {
          const base = (db.plan || db.settings.mix === false) ? plan : LiftTraining.vary(db,plan);
          closeSheet(); startSession({ ...base, ex:[jump(), ...base.ex] });
        }));
      }
      sh.appendChild(btn('big','Start jumps only', () => { closeSheet(); startSession({day:'Jump practice',ex:[jump()]}); }));
    });
  }

  function check() { return LiftTraining.checkIn(db, db.settings.checkEvery ?? 8); }
  function frequency(parent) {
    const row = el('label','frequency');
    const select = el('select'); select.setAttribute('aria-label','Check-in frequency');
    for (const n of [4,6,8,10,12,16,0]) {
      const op = el('option','',n ? 'Every ' + n + ' sessions' : 'No reminders');
      op.value = n; op.selected = (db.settings.checkEvery ?? 8) === n; select.appendChild(op);
    }
    select.onchange = () => {db.settings.checkEvery = +select.value;save();render();};
    row.append(el('span','','Strength check-in'), select); parent.appendChild(row);
  }
  function result(parent, record) {
    const box = el('div','result-grid');
    box.appendChild(el('div','muted small',record.date + ' · Estimated 1RM · ' + unit() + (record.complete?'':' · Partial')));
    for (const score of record.scores) {
      const row = el('div','result-line');
      const change = score.previous === null ? 'Baseline' : (score.pct>0?'+':'') + score.pct + '%';
      row.append(el('b','',score.name), el('span','',String(score.e1)),el('span',score.pct>0?'gain':'muted',change));
      box.appendChild(row);
    }
    parent.appendChild(box);
  }
  function previewCheck() {
    const {plan,history} = check();
    openSheet(sh => {
      title(sh,'Strength check-in', history.length ? 'Repeat your lifts' : 'Set a baseline');
      sh.appendChild(el('p','muted','Warm up for each lift. Log five smooth reps with about two left in reserve. Use the same setup each time.'));
      if (plan) {
        previewExercises(sh,plan,previewCheck);
        sh.appendChild(el('p','small muted','Two scored lifts complete a check-in. We compare estimated maxes, so there’s no need to lift to failure. Your regular plan stays saved.'));
        if (history.length) result(sh, history[0]);
        if (!db.active) sh.appendChild(btn('primary big','Start check-in', () => { closeSheet(); startSession(plan); }));
        else sh.appendChild(el('p','note','Finish your current workout before starting another.'));
      } else sh.appendChild(el('div','note','Log two familiar compound lifts first. Your check-in will use exercises from your history.'));
    });
  }
  function todayTools(root) {
    const tools = el('div','tool-row launches');
    const b = btn('', 'Form library', () => library());
    const j = btn('', 'Box jumps', boxJumps);
    b.prepend(el('span','', '▷')); j.prepend(el('span','', '↗'));
    tools.append(b,j); root.appendChild(tools);
  }
  function checkCard(root,state,compact=false) {
    if (compact && (!state.due || !state.plan)) return;
    const c = card(root,null,'check-card');
    const heading = el('div','edge');
    heading.append(el('div','eyebrow','Strength check-in'), el('span','muted small', state.due && state.plan ? 'Ready' : state.interval ? Math.min(state.since,state.interval) + ' / ' + state.interval : 'On demand'));
    c.appendChild(heading);
    const progress = el('div','check-steps');
    for (let i=0;i<state.interval;i++) progress.appendChild(el('i',i<state.since?'lit':''));
    if (state.interval) c.appendChild(progress);
    c.appendChild(el('h2','', state.history.length ? 'Compare your lifts' : 'Set a baseline'));
    c.appendChild(el('p','muted small',state.plan ? 'Five reps per lift. Track your estimated max with the same movements over time.' : 'Log at least two compound lifts to build your first check-in.'));
    if (!compact) {
      for (const item of state.history.slice(0,1)) result(c,item);
      if (state.history.length > 1) {
        const d=el('details'); d.appendChild(el('summary','','Previous check-ins'));
        state.history.slice(1).forEach(item=>result(d,item)); c.appendChild(d);
      }
      frequency(c);
      c.appendChild(el('p','muted small','The reminder counts regular strength sessions. Quick Play, check-ins and jumps alone don’t move it forward.'));
    }
    if (state.plan) c.appendChild(btn('action','Preview check-in  →',previewCheck));
  }
  function badges(root,earned) {
    if (!earned.length) return;
    const c=card(root, null, 'milestones');
    const h = el('div','edge');
    h.append(el('h2','','Milestones'),el('span','muted small',earned.length + ' earned')); c.appendChild(h);
    const grid = el('div','badge-grid');
    for (const [i,b] of earned.entries()) {
      const m = el('div','medal');
      const mark = sv('svg',{viewBox:'0 0 64 64','aria-hidden':'true'});
      mark.append(sv('path',{d:'M12 3h15l6 13L39 3h14L41 25H23z',fill:'currentColor',opacity:'.55'}),
        sv('circle',{cx:32,cy:37,r:22,fill:'none',stroke:'currentColor','stroke-width':3}),
        sv('circle',{cx:32,cy:37,r:18,fill:'currentColor'}));
      const sigil=sv('path',{d:['M21 36l7 7 14-14','M22 40l10-12 10 12M32 28v19','M23 33v8m18-8v8m-18-4h18m-14-9v18m10-18v18','M20 40l7-7 6 6 11-12'][i%4],fill:'none',stroke:'#172015','stroke-width':3,'stroke-linejoin':'round'});
      mark.appendChild(sigil);
      m.append(mark,el('b','',b.title),el('span','muted small',b.detail));grid.appendChild(m);
    }
    c.appendChild(grid);
  }
  function powerEntry(e,info,t) {
    const jumpSet = isJump(info.name);
    const key = db.active.id + '|' + e.name;
    const draft = uiState.drafts[key] || { r:t.lo || 3, w:0 };
    const keep = () => {uiState.drafts[key]=draft;saveUi();};
    const box = el('div','power-entry');
    if (!jumpSet) box.appendChild(numField('Ball weight',draft.w,1,n=>{draft.w=n;keep();},{min:0}));
    box.appendChild(numField(jumpSet?'Jumps':'Reps',draft.r,1,n=>{draft.r=n;keep();},{min:1}));
    box.appendChild(btn('primary logbtn',jumpSet?'Log jumps':'Log reps',()=>{
      if (!Number.isInteger(draft.r) || draft.r<1) return toast('Enter a whole number of reps');
      e.sets.push({w:jumpSet?0:draft.w,r:draft.r,rir:'',t:'n',at:new Date().toISOString()});
      delete uiState.drafts[key]; saveUi(); save(true);
      startRest(restFor(e),nextUp(db.active,e)); render();
    }));
    return box;
  }
  return { todayTools, guideButton, library, showMix, program, checkCard, check, result, badges, frequency, powerEntry, isJump };
})();
