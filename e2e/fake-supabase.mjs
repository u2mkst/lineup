import { handle as claimHandle } from '../supabase/functions/claim-player/logic.ts';
// In-memory stand-in for the Supabase REST/auth API, with the main RLS rules of the team-mode schema.
const PK = { players: ['id'], matches: ['id'], attendance: ['match_id', 'player_id'], members: ['user_id'], team: ['singleton'], team_secret: ['singleton'],
  match_stats: ['match_id', 'player_id'], player_ratings: ['player_id'], player_codes: ['player_id'], posts: ['id'], post_comments: ['id'], tactics: ['id'], tactic_comments: ['id'], admins: ['user_id'], player_media: ['player_id'] };

export function makeState() {
  const db = {
    team: [{ singleton: true, name: '우리 팀', public_page: true, intro: null, public_scorers: false, public_roster: false, instagram_handle: null, youtube_handle: null, instagram_posts: [] }],
    team_secret: [{ singleton: true, join_code: 'JOIN123456', admin_code: 'ADMIN12345' }],
    members: [],
    players: [['p14', '14', '박나로', 'GK', 1990], ['p1', '1', '강예준', 'DF', 1994], ['p3', '3', '김서준', 'DF', 1992], ['p8', '8', '김하민', 'MF', 1996], ['p7', '7', '김태완', 'FW', 1998], ['p9', '9', '이유찬', 'FW', 1995]]
      .map(([id, number, name, pos, birth_year]) => ({ id, number, name, pos, alt_pos: [], injured: false, injury_note: null, birth_year })),
    matches: [], match_stats: [], player_ratings: [], player_codes: [], attendance: [], posts: [], post_comments: [], tactics: [], tactic_comments: [], admins: [], player_media: [], storage: {},
  };
  db.player_codes = db.players.map((p, i) => ({ player_id: p.id, code: `AAAA${2222 + i}`, username: null, claimed_by: null, used_at: null }));
  return { users: new Map(), seq: 0, calls: [], db, redirects: [], resent: [] };
}

export function installFake(ctx, HOST, S = makeState()) {
  const { users, db, calls, redirects, resent } = S;
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const uid = () => `00000000-0000-4000-8000-${String(++S.seq).padStart(12, '0')}`;
  const uuid = () => `11111111-1111-4111-8111-${String(++S.seq).padStart(12, '0')}`;
  const jwtFor = u => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800, email: u.email })}.sig`;
  const sessionFor = u => ({ access_token: jwtFor(u), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r-' + u.id,
    user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, identities: [{}], created_at: '2026-01-01T00:00:00Z' } });
  let currentUser = null;               // set by the token endpoint for convenience when a bearer is missing
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const err = (route, code, message, status = 403) => json(route, { code, message }, status);

  const callerOf = req => {
    const a = (req.headers()['authorization'] || '').replace(/^Bearer /, '');
    try { const p = JSON.parse(Buffer.from(a.split('.')[1], 'base64url').toString()); return p.sub ? p : null; } catch { return null; }
  };
  const memberOf = c => (c ? db.members.find(m => m.user_id === c.sub) : null);
  const isMember = c => !!memberOf(c);
  const isAdmin = c => memberOf(c)?.role === 'admin';

  const matchOpen = (id, now = Date.now()) => { const m = db.matches.find(x => x.id === id); return !!m && m.status === 'scheduled' && new Date(m.vote_deadline ?? m.kickoff).getTime() > now; };

  /** may this caller write this row? (mirrors the RLS policies) */
  function allowed(table, op, row, c) {
    if (!c) return false;
    const admin = isAdmin(c); const member = isMember(c); const me = memberOf(c);
    switch (table) {
      case 'players': case 'matches': case 'match_stats': return admin;
      case 'team': case 'player_ratings': case 'player_media': return admin;
      case 'members': return admin || (op === 'delete' && row.user_id === c.sub);
      case 'attendance': return admin || (member && row.player_id === me.player_id && matchOpen(row.match_id));
      case 'posts': case 'post_comments': return member && (op === 'insert' ? true : (row.author_id === c.sub || admin));
      case 'tactics': return admin && (op === 'insert' ? true : row.owner_id === c.sub);
      case 'tactic_comments': return member && (op === 'insert' ? !!db.tactics.find(t => t.id === row.tactic_id && t.is_public) : (admin || (row.kind === 'ack' && row.player_id === me.player_id)));
      default: return false;
    }
  }
  function readable(table, row, c) {
    if (!c) return false;
    if (table === 'team_secret' || table === 'player_ratings' || table === 'player_codes') return isAdmin(c);
    if (table === 'admins') return row.user_id === c.sub;
    if (!isMember(c) && table !== 'members') return false;
    if (table === 'members') return isMember(c) || row.user_id === c.sub;
    if (table === 'tactics') return row.owner_id === c.sub || row.is_public;
    if (table === 'tactic_comments') { const t = db.tactics.find(x => x.id === row.tactic_id); return !!t && (t.is_public || t.owner_id === c.sub); }
    return true;
  }

  const filt = (rows, url) => {
    let out = rows;
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k)) continue;
      if (v.startsWith('eq.')) { const val = v.slice(3); out = out.filter(r => String(r[k]) === val); }
      else if (v.startsWith('in.(')) { const vals = v.slice(4, -1).split(','); out = out.filter(r => vals.includes(String(r[k]))); }
    }
    const order = url.searchParams.getAll('order');
    if (order.length) out = [...out].sort((a, b) => { for (const o of order) { const [col, dir] = o.split('.'); if (a[col] === b[col]) continue; const s = a[col] > b[col] ? 1 : -1; return dir === 'desc' ? -s : s; } return 0; });
    const lim = url.searchParams.get('limit'); if (lim) out = out.slice(0, Number(lim));
    return out;
  };
  const project = (table, rows, url) => rows.map(r => {
    const sel = url.searchParams.get('select') || '*';
    const out = sel === '*' ? { ...r } : Object.fromEntries(sel.split(',').map(s => s.trim()).filter(s => !s.includes('(')).map(s => [s, r[s]]));
    if (table === 'posts' && sel.includes('post_comments(count)')) out.post_comments = [{ count: db.post_comments.filter(c => c.post_id === r.id).length }];
    return out;
  });
  const key = (table, r) => PK[table].map(k => r[k]).join('|');
  const defaults = (table, row, c) => {
    const r = { ...row };
    if (table === 'matches') Object.assign(r, { id: r.id ?? uuid(), kind: 'match', status: 'scheduled', our_score: null, opp_score: null, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null, notes: null, venue: null, opponent: null, ...row });
    if (table === 'posts') Object.assign(r, { id: uuid(), author_id: c.sub, pinned: isAdmin(c) ? !!row.pinned : false, created_at: new Date().toISOString() });
    if (table === 'post_comments') Object.assign(r, { id: uuid(), author_id: c.sub, created_at: new Date().toISOString() });
    if (table === 'tactic_comments') Object.assign(r, { id: uuid(), created_at: new Date().toISOString(), body: row.body ?? '' });
    if (table === 'tactics') Object.assign(r, { owner_id: c.sub });
    if (table === 'players') Object.assign(r, { id: r.id ?? uuid(), alt_pos: r.alt_pos ?? [], injured: r.injured ?? false, injury_note: null, birth_year: r.birth_year ?? null });
    if (table === 'attendance' || table === 'match_stats') Object.assign(r, { ...row });
    return r;
  };

  ctx.route(`${HOST}/**`, async route => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method(); const path = url.pathname;
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (m === 'GET' && path.startsWith('/storage/v1/object/public/player-media/')) {
      const k = decodeURIComponent(path.replace('/storage/v1/object/public/player-media/', ''));
      if (!db.storage[k]) return route.fulfill({ status: 404, headers: cors, body: 'not found' });
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
    }
    if (path.startsWith('/storage/v1/object/')) {
      const c0 = callerOf(req);
      if (!isAdmin(c0)) return json(route, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }, 403);
      if (m === 'POST') {
        const key = decodeURIComponent(path.replace('/storage/v1/object/player-media/', ''));
        const raw = req.postDataBuffer();
        if (db.storage[key]) return json(route, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }, 400);
        db.storage[key] = { buf: raw, size: raw ? raw.length : 0, type: (req.headers()['content-type'] || '').split(';')[0] };
        return json(route, { Id: key, Key: `player-media/${key}` });
      }
      if (m === 'DELETE') {
        const prefixes = JSON.parse(req.postData() || '{}').prefixes ?? [];
        const gone = prefixes.filter(k => db.storage[k]);
        for (const k of gone) delete db.storage[k];
        return json(route, gone.map(k => ({ name: k })));
      }
    }
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    const prefer = req.headers()['prefer'] || '';
    const wantsRows = prefer.includes('return=representation');
    const single = (req.headers()['accept'] || '').includes('pgrst.object');
    calls.push(`${m} ${path}${url.search ? '?' + url.searchParams.get('select') : ''}`);
    const c = callerOf(req);

    // ── edge function: claim-player (runs the real logic against this in-memory store) ──
    if (path === '/functions/v1/claim-player') {
      const store = {
        findCode: async code => db.player_codes.find(r => r.code === code) ?? null,
        playerName: async id => db.players.find(p => p.id === id)?.name ?? null,
        createUser: async (email, password) => {
          if (users.has(email.toLowerCase())) return { error: 'taken' };
          const u = { id: uid(), email: email.toLowerCase(), password, confirmed: true }; users.set(u.email, u); return { id: u.id };
        },
        updatePassword: async (id, pw) => { const u = [...users.values()].find(x => x.id === id); if (!u) return false; u.password = pw; return true; },
        addMember: async (userId, playerId) => { if (db.members.some(x => x.player_id === playerId)) return false; db.members.push({ user_id: userId, role: 'player', player_id: playerId, nickname: null, joined_at: new Date().toISOString() }); return true; },
        markUsed: async (playerId, userId, username) => { Object.assign(db.player_codes.find(r => r.player_id === playerId), { used_at: new Date().toISOString(), claimed_by: userId, username }); },
        deleteUser: async id => { for (const [k, u] of users) if (u.id === id) users.delete(k); db.members = db.members.filter(x => x.user_id !== id); },
      };
      S.claimCalls = (S.claimCalls ?? 0) + 1;
      const r = await claimHandle(body, store, async () => {});
      return json(route, r.body, r.status);
    }

    // ── auth ──
    if (path === '/auth/v1/token') {
      const u = users.get(String(body.email).toLowerCase());
      if (!u || u.password !== body.password) return json(route, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      if (u.confirmed === false) return json(route, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }, 400);
      return json(route, sessionFor(u));
    }
    if (path === '/auth/v1/signup') {
      const email = String(body.email).toLowerCase();
      if (users.has(email)) return json(route, { id: uid(), email, identities: [] });
      const u = { id: uid(), email, password: body.password, confirmed: !email.startsWith('confirm') }; users.set(email, u);
      redirects.push(url.searchParams.get('redirect_to'));
      if (email.startsWith('confirm')) return json(route, { ...sessionFor(u).user, id: u.id });  // no session -> "check your mail"
      return json(route, sessionFor(u));
    }
    if (path === '/auth/v1/resend') { resent.push(body.email); return json(route, {}); }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    if (path === '/auth/v1/user') return json(route, c ? sessionFor([...users.values()].find(u => u.id === c.sub)).user : { message: 'no' }, c ? 200 : 401);

    // ── rpc ──
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop();
      if (fn === 'public_overview') {
        // mirrors the SQL function: whitelisted fields only, open to anyone
        const t = db.team[0];
        const social = { instagram: { handle: t.instagram_handle, posts: t.public_page ? t.instagram_posts : [] }, youtube: { handle: t.youtube_handle } };
        if (!t.public_page) return json(route, { enabled: false, name: t.name, social });
        const fin = db.matches.filter(x => x.kind === 'match' && x.status === 'finished' && x.our_score != null && x.opp_score != null);
        const thisYear = new Date().getFullYear();
        const years = fin.map(x => new Date(x.kickoff).getFullYear());
        const yr = years.includes(thisYear) ? thisYear : years.length ? Math.max(...years) : thisYear;
        const inYr = fin.filter(x => new Date(x.kickoff).getFullYear() === yr);
        const opp = x => x.opponent || x.title;
        const scorers = !t.public_scorers ? undefined : (() => {
          const tot = {};
          for (const st of db.match_stats) if (inYr.some(x => x.id === st.match_id) && st.goals > 0) tot[st.player_id] = (tot[st.player_id] ?? 0) + st.goals;
          return Object.entries(tot).map(([id, goals]) => { const p = db.players.find(x => x.id === id); return { name: p.name, number: p.number, goals }; }).sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name)).slice(0, 5);
        })();
        return json(route, {
          enabled: true, name: t.name, intro: t.intro, social, ...(scorers ? { scorers } : {}),
          record: { year: yr, games: inYr.length, wins: inYr.filter(x => x.our_score > x.opp_score).length, draws: inYr.filter(x => x.our_score === x.opp_score).length, losses: inYr.filter(x => x.our_score < x.opp_score).length,
            goalsFor: inYr.reduce((a, x) => a + x.our_score, 0), goalsAgainst: inYr.reduce((a, x) => a + x.opp_score, 0) },
          results: [...fin].sort((a, b) => b.kickoff.localeCompare(a.kickoff)).slice(0, 60).map(x => ({ kickoff: x.kickoff, opponent: opp(x), venue: x.venue ?? null, ourScore: x.our_score, oppScore: x.opp_score })),
          upcoming: db.matches.filter(x => x.kind === 'match' && x.status === 'scheduled' && new Date(x.kickoff) >= new Date()).sort((a, b) => a.kickoff.localeCompare(b.kickoff)).slice(0, 12).map(x => ({ kickoff: x.kickoff, opponent: opp(x), venue: x.venue ?? null })),
          ...(t.public_roster ? { squad: [...db.players].sort((a, b) => ['GK', 'DF', 'MF', 'FW'].indexOf(a.pos) - ['GK', 'DF', 'MF', 'FW'].indexOf(b.pos) || (parseInt(a.number, 10) || 999) - (parseInt(b.number, 10) || 999)).map(p => {
            const mine = inYr.filter(x => db.match_stats.some(st => st.match_id === x.id && st.player_id === p.id && st.goals > 0)).sort((a, b) => b.kickoff.localeCompare(a.kickoff));
            const goalsIn = x => db.match_stats.find(st => st.match_id === x.id && st.player_id === p.id).goals;
            const pm = db.player_media.find(x => x.player_id === p.id);
            return { number: p.number, name: p.name, pos: p.pos, photo: pm?.photo_path ?? null, signature: pm?.signature_path ?? null, goals: mine.reduce((a, x) => a + goalsIn(x), 0), log: mine.map(x => ({ kickoff: x.kickoff, opponent: opp(x), ourScore: x.our_score, oppScore: x.opp_score, goals: goalsIn(x) })) };
          }) } : {}),
        });
      }
      if (!c) return err(route, '28000', 'sign in first', 401);
      const me = memberOf(c); const sec = db.team_secret[0];
      if (fn === 'reissue_player_code') {
        if (!isAdmin(c)) return err(route, '42501', 'admin only', 403);
        const row = db.player_codes.find(r => r.player_id === body.pid);
        if (!row) return err(route, 'P0002', 'no such player', 404);
        row.code = `NEW${String(++S.seq).padStart(5, '0')}`.slice(0, 8).replace(/0/g, '2').replace(/1/g, '3'); row.used_at = null;
        return json(route, row.code);
      }
      if (fn === 'join_team') {
        if (me) return json(route, me.role);
        if (String(body.code).trim().toUpperCase() !== sec.join_code) return err(route, '28P01', 'wrong code', 400);
        db.members.push({ user_id: c.sub, role: 'player', player_id: null, nickname: null, joined_at: new Date().toISOString() });
        return json(route, 'player');
      }
      if (fn === 'claim_admin') {
        if (db.members.some(x => x.role === 'admin') || !sec.admin_code || String(body.code).trim().toUpperCase() !== sec.admin_code) return err(route, '28P01', 'wrong code', 400);
        const ex = memberOf(c); if (ex) ex.role = 'admin'; else db.members.push({ user_id: c.sub, role: 'admin', player_id: null, nickname: null, joined_at: new Date().toISOString() });
        sec.admin_code = null; return json(route, 'admin');
      }
      if (fn === 'regenerate_join_code') { if (!isAdmin(c)) return err(route, '42501', 'admin only'); sec.join_code = 'NEWCODE' + String(++S.seq).padStart(3, '0'); return json(route, sec.join_code); }
      if (fn === 'link_my_player') {
        if (!me) return err(route, '42501', 'members only');
        if (me.player_id) return err(route, '23505', 'already linked', 409);
        if (db.members.some(x => x.player_id === body.pid)) return err(route, '23505', 'player taken', 409);
        me.player_id = body.pid; return route.fulfill({ status: 204, headers: cors });
      }
      if (fn === 'set_nickname') { if (me) me.nickname = String(body.n).trim().slice(0, 20) || null; return route.fulfill({ status: 204, headers: cors }); }
      return err(route, 'PGRST202', 'no such function', 404);
    }

    // ── tables ──
    const table = path.replace('/rest/v1/', '');
    if (!db[table]) return json(route, { message: 'unmocked ' + m + ' ' + path }, 404);
    if (m === 'GET') {
      const rows = project(table, filt(db[table].filter(r => readable(table, r, c)), url), url);
      if (single) return rows[0] ? json(route, rows[0]) : json(route, { code: 'PGRST116', message: 'no rows' }, 406);
      return json(route, rows);
    }
    if (m === 'POST') {
      const inputs = [].concat(body); const out = [];
      for (const raw of inputs) {
        const row = defaults(table, raw, c || {});
        const upsert = prefer.includes('resolution=merge-duplicates');
        const existing = db[table].find(r => key(table, r) === key(table, row));
        if (existing && !upsert) {
          const dupMsg = table === 'players' ? 'players_number_key' : 'duplicate key';
          return err(route, '23505', `duplicate key value violates unique constraint "${dupMsg}"`, 409);
        }
        if (table === 'players' && db.players.some(p => p.number === row.number && p.id !== row.id)) return err(route, '23505', 'duplicate key players_number_key', 409);
        if (!allowed(table, existing ? 'update' : 'insert', existing ?? row, c)) return err(route, '42501', 'new row violates row-level security policy for table "' + table + '"');
        if (existing) { Object.assign(existing, row); out.push(existing); } else { db[table].push(row); out.push(row); if (table === 'players') db.player_codes.push({ player_id: row.id, code: `NEWP${String(++S.seq).padStart(4, '2')}`.slice(0, 8), username: null, claimed_by: null, used_at: null }); }
      }
      if (!wantsRows) return route.fulfill({ status: 201, headers: cors });
      return json(route, single ? project(table, out, url)[0] : project(table, out, url), 201);
    }
    if (m === 'PATCH') {
      const rows = filt(db[table].filter(r => readable(table, r, c)), url).filter(r => allowed(table, 'update', r, c));
      for (const r of rows) {
        if (table === 'members' && r.role === 'admin' && body.role && body.role !== 'admin' && db.members.filter(x => x.role === 'admin').length === 1) return err(route, '23514', 'last admin', 409);
        if (table === 'players' && body.number && db.players.some(p => p.number === body.number && p.id !== r.id)) return err(route, '23505', 'duplicate key players_number_key', 409);
        Object.assign(r, body);
      }
      return wantsRows ? json(route, single ? project(table, rows, url)[0] : project(table, rows, url)) : route.fulfill({ status: 204, headers: cors });
    }
    if (m === 'DELETE') {
      const rows = filt(db[table].filter(r => readable(table, r, c)), url).filter(r => allowed(table, 'delete', r, c));
      for (const r of rows) {
        if (table === 'members' && r.role === 'admin' && db.members.filter(x => x.role === 'admin').length === 1) return err(route, '23514', 'last admin', 409);
        db[table].splice(db[table].indexOf(r), 1);
        if (table === 'matches') { db.attendance = db.attendance.filter(a => a.match_id !== r.id); db.match_stats = db.match_stats.filter(a => a.match_id !== r.id); }
      }
      return wantsRows ? json(route, project(table, rows, url)) : route.fulfill({ status: 204, headers: cors });
    }
    return json(route, { message: 'unmocked' }, 404);
  });
  return S;
}
