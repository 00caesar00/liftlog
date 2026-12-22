/* Today, Quick Play and the interactive Progress overview. Plain browser script,
   sharing the app's DOM helpers and using only the local log. */
'use strict';

const Momentum = (() => {
  let minutes = 8, focus = 'mix', seed = 0, range = 28, offset = 0;
  const count = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
  const number = n => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  const dateLabel = day => new Date(day + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const arrow = (label, fn, cls = '') => {
    const b = btn('action ' + cls, label, fn);
    b.appendChild(el('span', '', '→'));
    return b;
  };
  function select(labels, current, onChange, name) {
    const rail = el('div', 'choice');
    rail.setAttribute('role', 'group'); rail.setAttribute('aria-label', name);
    for (const [key, label] of labels) {
      const b = btn('', label, () => onChange(key));
      b.setAttribute('aria-pressed', String(key === current));
      rail.appendChild(b);
    }
    return rail;
  }
  const times = [[8, '8 min'], [15, '15 min'], [25, '25 min']];

  // A stack of perspective plates on a knurled handle, drawn locally.
  function bell() {
    const art = sv('svg', { viewBox: '0 0 188 144', class: 'bell', 'aria-hidden': 'true' });
    const g = sv('g', { transform: 'rotate(-32 94 72)', stroke: '#172214', 'stroke-width': 2.6 });
    const add = (tag, attrs) => g.appendChild(sv(tag, attrs));
    const ink = '#172214', lit = '#f2ffbf', shade = '#83ac36';
    const plate = (x, r, width) => {
      add('ellipse', { cx:x, cy:72, rx:r * .48, ry:r, fill:ink });
      add('path', { d:'M' + x + ' ' + (72-r) + 'h' + width + 'v' + (2*r) + 'h-' + width, fill:ink });
      const cx = x + width;
      add('ellipse', { cx, cy:72, rx:r * .48, ry:r, fill:lit });
      add('ellipse', { cx, cy:72, rx:r * .38, ry:r * .8, fill:shade });
      add('ellipse', { cx, cy:72, rx:r * .24, ry:r * .51, fill:ink });
    };
    plate(17,27,10); plate(34,37,13); plate(52,39,9);
    add('rect', { x:59,y:64,width:75,height:16,rx:4,fill:lit });
    for (let x=68;x<120;x+=5) add('path', { d:'M'+x+' 79l6-13', 'stroke-width':1.5 });
    plate(116,39,12); plate(136,37,13); plate(154,27,10); plate(165,10,10);
    art.appendChild(g);
    art.appendChild(sv('path', { fill:ink, d:'M53 6l3 11 11 3-11 3-3 11-3-11-11-3 11-3z M156 95l3 9 9 3-9 3-3 9-3-9-9-3 9-3z M176 81l2 5 5 2-5 2-2 5-2-5-5-2 5-2z' }));
    return art;
  }

  function week(root) {
    const ws = C.weekStart(today());
    const seen = new Set(db.sessions.map(s => s.date).filter(d => d <= today()));
    const target = db.profile.days_per_week || 4;
    const days = el('div', 'weekday-grid');
    let n = 0;
    'MTWTFSS'.split('').forEach((l,i) => {
      const d = addDays(ws, i), hit = seen.has(d);
      if (hit) n++;
      const cell = el('div', 'weekday' + (hit ? ' hit' : '') + (d === today() ? ' now' : ''));
      cell.append(el('span', '', l), el('b', '', hit ? '✓' : String(+d.slice(-2))));
      cell.setAttribute('aria-label', dateLabel(d) + (hit ? ', trained' : ''));
      days.appendChild(cell);
    });
    const c = el('section', 'weekline'), h = el('div', 'edge');
    h.append(el('h2', '', 'This week'), btn('link', n + ' of ' + target + ' days  ↗', () => go('stats')));
    c.append(h, days); root.appendChild(c);
  }

  function quickCard(root) {
    const c = card(root, null, 'play');
    const last = C.sessionDates(db).filter(d => d <= today()).pop();
    const played = last === today();
    const title = played ? 'Day logged.' : !last || daysAgo(last) >= 7 ? 'Ease back in.' : 'Short on time?';
    c.append(bell(), el('div', 'eyebrow', 'Quick play'), el('h2', '', title),
      el('p', '', played ? 'Nice work today. Here’s a short option for next time.' : 'Pick a time. Get a light workout. Keep your place in the program.'));
    const choices = el('div', 'play-times');
    const paint = () => {
      choices.replaceChildren(select(times, minutes, value => { minutes = value; paint(); }, 'Workout length'));
    };
    paint();
    c.append(choices, arrow('Pick a workout', showQuick, 'ink'));
  }

  function builderButton(root) {
    const b = btn('build-launch', 'Build a workout', () => showBuilder());
    const icon = sv('svg',{viewBox:'0 0 24 24',width:22,height:22,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','aria-hidden':'true'});
    icon.append(sv('path',{d:'M3 6h4m5 0h9M3 12h11m5 0h2M3 18h4m5 0h9'}));
    for (const [cx,cy] of [[9.5,6],[16.5,12],[9.5,18]]) icon.appendChild(sv('circle',{cx,cy,r:2.5}));
    b.prepend(icon);
    b.appendChild(el('span','','20–50 min  →'));
    root.appendChild(b);
  }

  function showBuilder(plan = LiftBuilder.build(db)) {
    if (db.active) return;
    const opts = { minutes:plan.minutes, focus:plan.focusKey, equipment:plan.equipment, effort:plan.effort, seed:plan.seed };
    openSheet(sh => {
      sh.classList.add('builder');
      const header = el('div','edge');
      header.append(el('div','eyebrow','Build a workout'),btn('link','Close',closeSheet));
      const description = el('p','muted small','Choose your time, focus, equipment and effort. Your regular day stays queued.');
      const settings = el('div','build-settings');
      const preview = el('div','build-preview');
      const footer = el('div','build-start');
      const start = btn('primary big','Start workout  →',() => {
        if (!plan.ex.length || db.active) return;
        closeSheet(); startSession(plan);
      });
      const estimate = el('div','muted small');
      estimate.setAttribute('aria-live','polite');
      footer.append(estimate,start);
      sh.append(header,description,settings,preview,footer);
      function row(key, label, choices) {
        const controls = select(choices, opts[key], value => {
          if (value === opts[key]) return;
          opts[key] = value; opts.seed = 0;
          [...controls.children].forEach((b,i) => b.setAttribute('aria-pressed',String(choices[i][0]===value)));
          plan = LiftBuilder.build(db,opts); draw();
        }, label);
        settings.appendChild(controls);
      }
      row('minutes','Time available',[[20,'20 min'],[35,'35 min'],[50,'50 min']]);
      row('focus','Workout focus',[['full','Full body'],['upper','Upper'],['lower','Lower']]);
      row('equipment','Equipment',[['gym','Full gym'],['machine','Machines'],['dumbbell','Dumbbells']]);
      row('effort','Effort',[['easy','Easy'],['regular','Regular']]);
      const location = el('p','small muted');
      const line = el('div','edge');
      const count = el('h3');
      line.append(count,btn('link','Shuffle all',() => {
        const old = plan.ex.map(e => e.name).join('|');
        const next = LiftBuilder.build(db,{...opts,seed:++opts.seed});
        if (next.ex.map(e => e.name).join('|') === old) return toast('Try different equipment for more options.');
        plan = next; draw();
      }));
      const moves = el('div','moves');
      preview.append(location,line,moves);
      function draw() {
        location.textContent = ({ gym:'Full gym access', machine:'Machines and cables', dumbbell:'Dumbbells and a bench' })[opts.equipment] +
          ' · ' + (opts.effort === 'easy' ? '4' : '2') + ' reps in reserve';
        count.textContent = plan.ex.length + (plan.ex.length===1?' exercise':' exercises');
        moves.replaceChildren();
        let sets = 0;
        plan.ex.forEach((e,i) => {
          const move = el('div','move'), description = el('div','move-description');
          sets += parseTarget(e.target).sets;
          description.append(el('strong','',e.name),el('div','muted small',e.target.split(' @')[0] + ' · ' + e.rest + 's rest'));
          move.appendChild(description);
          if (LiftBuilder.canSwap(db,plan,i)) {
            const swap = btn('tiny','Swap',() => {
              plan = LiftBuilder.swap(db,plan,i,opts); draw();
              moves.children[i].querySelector('.tiny')?.focus({preventScroll:true});
            });
            swap.setAttribute('aria-label','Swap ' + e.name); move.appendChild(swap);
          }
          Studio.guideButton(move,e.name,() => showBuilder(plan),true);
          moves.appendChild(move);
        });
        start.disabled = !plan.ex.length;
        estimate.textContent = plan.ex.length ? sets + ' sets · about ' + plan.estimatedMinutes + ' min' : 'No matching lifts. Try a different setup.';
      }
      draw();
    });
  }

  function showQuick() {
    if (db.active) return;
    openSheet(sh => {
      sh.classList.add('quick-sheet');
      function draw() {
        const plan = LiftQuick.pick(db, { minutes, focus, seed });
        sh.replaceChildren();
        const top = el('div','edge');
        top.append(el('div', 'eyebrow', 'Quick play'), btn('link', 'Close', closeSheet));
        const name = el('h2', '', plan.day); name.setAttribute('aria-live', 'polite');
        sh.append(top, name, el('p','muted small', plan.focus + ' Leave ' + parseTarget(plan.ex[0].target).rir + ' reps in reserve.'),
          select(times, minutes, v => { minutes = v; draw(); }, 'Workout length'),
          select([['mix', 'Mixed'], ['upper', 'Upper'], ['lower','Lower']], focus, v => { focus = v; seed = 0; draw(); }, 'Focus'));
        const moves = el('div','moves');
        plan.ex.forEach((e,i) => {
          const row = el('div','move');
          const desc = el('div');
          desc.append(el('strong','',canon(e.name,db)), el('div','muted small', '2 × 8–12  ·  ' + e.rest + ' sec rest'));
          row.append(el('span','',String(i+1).padStart(2,'0')),desc);
          Studio.guideButton(row,e.name,showQuick,true);
          moves.appendChild(row);
        });
        sh.append(moves, el('p', 'muted small', 'Choose a light weight. You can swap any move or finish early. Your regular plan stays saved.'),
          arrow('Start · ~' + minutes + ' min', () => { closeSheet(); if (!db.active) startSession(plan); }, 'primary'),
          btn('shuffle', 'Shuffle workout', () => { seed++; draw(); }));
      }
      draw();
    });
  }

  function recap(session) {
    const stats = LiftInsights.summary(db, 7, session.date);
    const returned = stats.comeback.lastReturn === session.date;
    const prs = C.prFeed(db).filter(p => p.sid === session.id);
    const sets = session.ex.reduce((n,e) => n + readEntry(db,session,e).work.length,0);
    const jumps = session.ex.reduce((n,e) => n + C.jumpReps(readEntry(db,session,e)),0);
    openSheet(sh => {
      const title = returned && !db.sessions.some(s => s.id !== session.id && s.date === session.date)
        ? 'Welcome back.' : session.quick ? 'You showed up.' : 'Session saved.';
      sh.append(el('div','eyebrow',session.day),el('h2','',title),
        el('p','muted',[sets ? count(sets, 'working set') + ' · ' + number(sessionVolume(session,db)) + ' ' + unit() + ' lifted' : '', jumps ? count(jumps, 'jump') : ''].filter(Boolean).join(' · ')),
        el('p','',count(stats.current.trainingDays, 'training day') + ' in the past week.'));
      if (returned) sh.appendChild(el('div','session-mode','That’s comeback number ' + stats.comeback.count + ' after a break of 10 days or more.'));
      if (prs.length) sh.appendChild(el('div','note', 'New estimated max · ' + prs.map(p => p.name + ' ' + p.e1 + ' ' + unit()).join(', ')));
      if (session.checkIn) {
        const record = Studio.check().history.find(r => r.sid === session.id);
        if (record) Studio.result(sh,record);
        else sh.appendChild(el('p','muted small','No scored sets. Your next check-in is still available.'));
      }
      if (session.quick || session.built || session.checkIn || !sets) {
        const next = db.plan || LiftQuick.nextProgram(db);
        if (next) sh.appendChild(el('p','muted small',next.day + ' is still up next.'));
      }
      sh.appendChild(WorkoutReview.button(session));
      sh.append(arrow('See progress', () => { closeSheet(); offset=0; go('stats'); }, 'primary'),btn('shuffle', 'Done', closeSheet));
    });
  }

  function overview(root) {
    const panel = card(root, null, 'insights');
    const last = C.sessionDates(db).filter(d => d <= today()).pop();
    function draw() {
      panel.replaceChildren();
      const end = addDays(today(), -offset);
      const s = LiftInsights.summary(db, range, end);
      const c = s.current, prev = s.previous;
      const head = el('div','edge');
      head.append(el('h2','','Training log'), select([[7,'7d'],[28,'28d'],[84,'84d']],range,v => {range=v; draw();},'Compare periods'));
      const pager = el('div','pager');
      const left = btn('', '‹', () => {offset += range; draw();});
      const right = btn('', '›', () => {offset = Math.max(0, offset-range); draw();});
      left.setAttribute('aria-label','Previous period'); right.setAttribute('aria-label','Next period');
      right.disabled = offset === 0;
      const start = s.calendar[0].date;
      const label = d => dateLabel(d) + (d.slice(0,4) !== today().slice(0,4) ? ' ' + d.slice(0,4) : '');
      pager.append(left, el('b','',label(start) + ' – ' + label(end)), right);
      const total = el('div','headline');
      total.append(el('strong','big-num',String(c.trainingDays)),el('span','muted', 'training ' + (c.trainingDays === 1 ? 'day' : 'days') + ' in ' + range));
      panel.append(head, pager, total);
      const grid = el('div','daygrid' + (range === 84 ? ' wide' : ''));
      const info = el('div','day-detail');
      info.setAttribute('aria-live', 'polite');
      const inspect = d => {
        info.replaceChildren(el('span','muted small', dateLabel(d.date) + ' · ' + count(d.sets, 'working set')));
        db.sessions.filter(x => x.date === d.date).forEach(x => info.appendChild(btn('link', (x.day || 'Session') + ' ↗', () => go('session:' + x.id))));
      };
      const latest = s.calendar.filter(d => d.sessions).pop();
      for (const d of s.calendar) {
        const b = btn(d.sessions ? 'trained' : '', String(+d.date.slice(-2)), () => {
          grid.querySelectorAll('.chosen').forEach(x => x.classList.remove('chosen'));
          b.classList.add('chosen'); inspect(d);
        });
        b.setAttribute('aria-label', dateLabel(d.date) + ', ' + count(d.sessions, 'session') + ', ' + count(d.sets,'set'));
        if (d.sessions) b.style.setProperty('--intensity', Math.min(.99,.42+d.sets/36));
        if (d === latest) b.classList.add('chosen');
        grid.appendChild(b);
      }
      if (latest) inspect(latest);
      else if (last && last < start) info.appendChild(btn('link', 'Show last active period ↗', () => {offset = daysAgo(last); draw();}));
      else info.appendChild(el('span','muted small','No sessions logged in this period.'));
      panel.append(grid, info);
      if (offset) panel.appendChild(btn('link','Back to today', () => {offset=0; draw();}));
      panel.appendChild(el('div','comparison','Compared with the previous ' + range + ' days'));
      const metrics = el('div','metrics');
      for (const [key, label] of [['sessions','Sessions'],['sets','Work sets'],['volume','Volume · '+unit()],['prs','Lift PRs'],['minutes','Minutes'],['quick','Quick plays']]) {
        const box = el('div'), delta = round1(c[key]-prev[key]);
        box.append(el('div','small muted',label), el('strong','',number(c[key])),
          el('div',delta > 0 ? 'gain' : 'muted', delta === 0 ? 'No change' : (delta > 0 ? '+' : '') + number(delta)));
        metrics.appendChild(box);
      }
      panel.appendChild(metrics);
      if (c.jumps || prev.jumps) {
        const jumps = el('div','jump-total');
        jumps.append(el('b','',count(c.jumps,'jump')),el('span','muted small',prev.jumps + ' in the previous period'));
        panel.appendChild(jumps);
      }
      if (s.movers.length) {
        const list = el('div','comparables');
        list.append(el('h3','','Lift changes'),el('p','small muted','Best estimated 1-rep max in each period · ' + unit()));
        const more = el('details');
        more.appendChild(el('summary','small', 'All ' + s.movers.length + ' lifts'));
        s.movers.forEach((m, i) => {
          const b = btn('mover','',() => go('lift:'+m.name));
          b.append(el('span','',m.name),el('span','muted',number(m.previous)+' → '+number(m.current)),
            el('b',m.pct > 0 ? 'gain' : '',(m.pct>0?'+':'')+m.pct+'%'));
          (i<3 ? list : more).appendChild(b);
        });
        if (s.movers.length>3) list.appendChild(more);
        panel.appendChild(list);
      }
      if (s.comeback.count && !offset) {
        const n = s.comeback.count;
        panel.appendChild(el('p','small','You’ve returned ' + (n === 1 ? 'once' : n + ' times') + ' after a break of 10 days or more. Your latest comeback was ' + label(s.comeback.lastReturn) + '.'));
      }
      const about = el('details','about');
      about.append(el('summary','small','How this works'),el('p','small muted','Each square is a day. Brighter days have more working sets. Warm-ups are excluded and two sides count as one set. Minutes use recorded start and finish times. A PR beats a previous best. Lift changes need a result in both periods.'));
      panel.appendChild(about);
    }
    draw();
  }

  return { builderButton, week, quickCard, showQuick, recap, overview };
})();
