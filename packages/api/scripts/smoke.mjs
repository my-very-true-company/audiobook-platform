#!/usr/bin/env node
/**
 * End-to-end smoke test against an API running in mock mode
 * (DATA_SOURCE=mock). Walks the product lifecycle through the public API,
 * using the dev personas:
 *
 *   node scripts/smoke.mjs [http://localhost:3003]
 */
const API = process.argv[2] ?? 'http://localhost:3003';
let failures = 0;

class Session {
  constructor(name) {
    this.name = name;
    this.cookies = {};
  }
  async req(method, path, body, raw) {
    const headers = { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ') };
    if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
    if (raw) headers['Content-Type'] = 'application/octet-stream';
    const res = await fetch(API + path, { method, headers, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined), redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const [k, v] = kv.split('=');
      this.cookies[k] = v;
    }
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, body: json, headers: res.headers };
  }
  get = (p) => this.req('GET', p);
  post = (p, b = {}) => this.req('POST', p, b);
  put = (p, b = {}) => this.req('PUT', p, b);
  patch = (p, b = {}) => this.req('PATCH', p, b);
  del = (p) => this.req('DELETE', p);
}

const check = (label, cond, extra) => {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures++;
    console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : '');
  }
};
const expectStatus = (label, res, status) => check(`${label} → ${status}`, res.status === status, { got: res.status, body: res.body });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(name) {
  const s = new Session(name);
  const personas = (await s.get('/auth/dev/personas')).body;
  const p = personas.find((x) => x.displayName === name);
  if (!p) throw new Error(`persona ${name} not found`);
  const r = await s.post('/auth/dev/login-as', { userId: p.id });
  if (r.status !== 200) throw new Error(`login ${name} failed: ${r.status}`);
  s.id = p.id;
  return s;
}

async function main() {
  console.log(`smoke test against ${API}\n`);
  const anon = new Session('anon');
  const maryam = await login('مریم صالحی');
  const ali = await login('علی احمدی');
  const reviewer = await login('مهسا کریمی');
  const editor = await login('سردبیر نوا');
  const finance = await login('واحد مالی نوا');
  const admin = await login('مدیر سامانه');
  const rights = await login('کارشناس حقوق نشر');

  console.log('discovery');
  const home = await anon.get('/home');
  expectStatus('home (anonymous)', home, 200);
  const search = await anon.get('/search?q=' + encodeURIComponent('داستایفسکی'));
  check('search finds Dostoevsky books', search.body.counts.books >= 3, search.body.counts);
  const notFound = await anon.get('/search?q=' + encodeURIComponent('سووشون'));
  const savushun = notFound.body.books[0];
  check('سووشون: requestable, rights pending', savushun?.requestable && savushun.book.rightsStatus === 'pending_review', savushun);

  console.log('\nbook request & demand');
  const before = savushun.request.demand.supporters;
  const req = await maryam.post(`/books/${savushun.book.id}/request`, {
    preferences: [{ dimensionKey: 'voice', optionKey: 'female' }],
    proposal: 'صدای راوی زنی میان‌سال باشد با لهجهٔ ملایم شیرازی؛ موسیقی فقط در آغاز فصل‌ها.',
  });
  expectStatus('support book (with preference + proposal)', req, 201);
  check('demand increased by exactly one', req.body.demand?.supporters === before + 1, req.body.demand);
  const again = await maryam.post(`/books/${savushun.book.id}/request`, {});
  expectStatus('supporting twice is rejected', again, 409);
  const undo = await maryam.del(`/requests/${req.body.id}/support`);
  check('withdraw (بازگردانی) restores the count', undo.body.demand?.supporters === before, undo.body.demand);
  await maryam.post(`/books/${savushun.book.id}/request`, {});

  const potter = (await anon.get('/search?q=' + encodeURIComponent('هری پاتر'))).body.books[0];
  check('unavailable rights: request still kept', potter.book.rightsStatus === 'unavailable' && potter.request?.stage === 'unavailable', potter.request);

  console.log('\ncreative direction (سمفونی مردگان)');
  const sym = (await anon.get('/search?q=' + encodeURIComponent('سمفونی مردگان'))).body.books[0];
  const dir = await maryam.get(`/directions/by-request/${sym.request.id}`);
  check('maryam answered 4 of 6', dir.body.viewer?.participation.answered === 4, dir.body.viewer);
  const pace = dir.body.dimensions.find((d) => d.key === 'pacing');
  check('aggregated pacing leader = slow 74%', pace.leader.key === 'slow' && pace.leader.percent === 74, pace.leader);
  const voted = await maryam.post(`/directions/${dir.body.id}/votes`, { votes: [{ dimensionKey: 'voice', optionKey: 'male' }, { dimensionKey: 'narrator_count', optionKey: 'multiple' }] });
  check('voting completes participation', voted.body.viewer?.participation.complete === true, voted.body.viewer);
  const badVote = await maryam.post(`/directions/${dir.body.id}/votes`, { votes: [{ dimensionKey: 'voice', optionKey: 'robot' }] });
  expectStatus('unknown option rejected', badVote, 422);
  const props = await anon.get(`/directions/${dir.body.id}/proposals?sort=top`);
  check('top proposal has the most support', props.body.items[0].supportCount >= props.body.items[1].supportCount, props.body.items.slice(0, 2).map((p) => p.supportCount));
  const hamedProp = props.body.items.find((p) => p.author.displayName === 'حامد بهداد‌نیا');
  const supp = await maryam.post(`/proposals/${hamedProp.id}/vote`, { value: 'support' });
  check('support a proposal', supp.body.viewerVote === 'support', supp.body);

  console.log('\nnarrator competition (جنایت و مکافات — نسخهٔ نمایشی)');
  const crime = (await anon.get('/search?q=' + encodeURIComponent('جنایت و مکافات'))).body.books[0];
  const bookPage = await maryam.get(`/books/${crime.book.id}`);
  expectStatus('book page', bookPage, 200);
  check('three editions (2 published, 1 forming)', bookPage.body.counts.published === 2 && bookPage.body.counts.forming === 1, bookPage.body.counts);
  const forming = bookPage.body.formingEdition;
  const callId = forming.call.id;
  const call = await maryam.get(`/calls/${callId}`);
  check('call open with 3 slots, 127 applicants', call.body.slots === 3 && call.body.stats.applicants === 127, call.body.stats);
  check('maryam used 2 of 3 supports', call.body.viewer.supportsUsed === 2, call.body.viewer);
  const apps = await anon.get(`/calls/${callId}/applications?sort=top`);
  check('42 competing auditions, Ali first', apps.body.length === 42 && apps.body[0].narrator.displayName === 'علی احمدی', apps.body.length);
  const third = apps.body.find((a) => !a.viewerSupported && a.narrator.displayName === 'کاوه نوروزی');
  const s3 = await maryam.post(`/applications/${third.id}/support`);
  check('third support allowed', s3.body.used === 3, s3.body);
  const s4 = await maryam.post(`/applications/${apps.body[5].id}/support`);
  expectStatus('fourth support rejected (limit 3)', s4, 422);
  const self = await ali.post(`/applications/${apps.body[0].id}/support`);
  expectStatus('self support forbidden', self, 403);
  const listenAudition = await anon.get(`/playback/applications/${apps.body[0].id}`);
  check('auditions playable by anyone via signed grant', listenAudition.status === 200 && listenAudition.body.url.includes('/media/stream/'), listenAudition.body);
  const bytes = await fetch(listenAudition.body.url, { headers: { Range: 'bytes=0-99' } });
  check('stream supports Range', bytes.status === 206, bytes.status);
  const comment = await maryam.post(`/comments/narrator_application/${apps.body[0].id}`, { body: 'اجرای بسیار دقیقی بود.' });
  expectStatus('comment on audition (explicit context)', comment, 201);
  const reapply = await ali.post(`/calls/${callId}/applications`, { proposal: { description: 'تفسیر دوباره از متن برای آزمون دوم' }, pitch: 'اجرای دوباره برای آزمون دوم', auditionAssetId: crypto.randomUUID() });
  expectStatus('narrator cannot apply twice', reapply, 409);
  const listenerApply = await maryam.post(`/uploads`, { purpose: 'audition', contextId: callId, filename: 'a.wav', totalBytes: 1000 });
  expectStatus('listener without narrator profile cannot upload an audition', listenerApply, 403);

  console.log('\nselection (editor) — close call, shortlist, evaluate, finalize');
  expectStatus('listener cannot finalize selection', await maryam.post(`/admin/calls/${callId}/finalize`, { picks: [] }), 403);
  const closed = await editor.post(`/admin/calls/${callId}/close`);
  check('call → evaluating', closed.body.status === 'evaluating', closed.body);
  const top = apps.body.slice(0, 4);
  for (const a of top) {
    await editor.post(`/admin/applications/${a.id}/decision`, { action: 'shortlist' });
    await editor.post(`/admin/applications/${a.id}/evaluations`, { scores: { audio_quality: 9 }, overall: a.narrator.displayName === 'بهراد صفایی' ? 6 : 8.5 + Math.random() });
  }
  const ranking = await editor.get(`/admin/calls/${callId}/ranking`);
  check('ranking computed with scoring config', ranking.body.ranking.length > 0 && ranking.body.config.weights.editorial > 0, ranking.body.config);
  const over = await editor.post(`/admin/calls/${callId}/finalize`, { picks: top.map((a) => ({ applicationId: a.id, role: 'راوی', rationale: '' })) });
  expectStatus('more picks than slots rejected', over, 422);
  const picks = [{ applicationId: top[0].id, role: 'راوی و راسکولنیکف', rationale: 'نزدیک‌ترین اجرا به شرح جامعه.' }];
  const fin = await editor.post(`/admin/calls/${callId}/finalize`, { picks, publicSummary: 'انتخاب نهایی', defaultFeedback: 'سپاس از مشارکت' });
  check('selection finalized', fin.status === 201 && fin.body.status === 'finalized', fin.body);
  const result = await anon.get(`/calls/${callId}/result`);
  check('public result lists the selected narrator', result.body.picks?.[0]?.narrator?.displayName === 'علی احمدی', result.body.picks);

  console.log('\nproduction setup (editor + finance)');
  const editionId = forming.id;
  const planned = await editor.post(`/admin/editions/${editionId}/episodes`, { episodes: [1, 2, 3].map((n) => ({ number: n, title: `فصل ${n}` })) });
  expectStatus('plan episodes', planned, 201);
  const startNoContract = await editor.post(`/admin/editions/${editionId}/start-production`);
  expectStatus('production needs an active agreement', startNoContract, 422);
  const agreements = await finance.get(`/admin/finance/editions/${editionId}/agreements`);
  const draft = agreements.body[0];
  check('draft agreement created at selection', draft?.status === 'draft' && draft.terms.narratorSplits.length === 1, draft);
  await finance.post(`/admin/finance/agreements/${draft.id}/sign`);
  const act = await finance.post(`/admin/finance/agreements/${draft.id}/activate`);
  check('agreement activated', act.body.status === 'active', act.body);
  expectStatus('editor cannot set prices (finance permission)', await editor.patch(`/admin/editions/${editionId}/pricing`, { priceAmount: 1, freePreviewEpisodes: 0, purchasable: true }), 403);
  await finance.patch(`/admin/editions/${editionId}/pricing`, { priceAmount: 1_500_000, freePreviewEpisodes: 1, purchasable: true });
  const started = await editor.post(`/admin/editions/${editionId}/start-production`);
  check('edition → in production', started.body.status === 'in_production', started.body);

  console.log('\nepisodic production (narrator → processing → review → publication)');
  const eps = (await ali.get(`/studio/editions/${editionId}`)).body.episodes;
  const ep1 = eps[0];
  const outsider = await maryam.post('/uploads', { purpose: 'episode', contextId: ep1.id, filename: 'ch1.wav', totalBytes: 100 });
  expectStatus('non-narrator cannot upload', outsider, 403);
  const mp3 = await ali.post('/uploads', { purpose: 'episode', contextId: ep1.id, filename: 'ch1.mp3', totalBytes: 100 });
  expectStatus('MP3 masters rejected', mp3, 422);
  const wav = makeWav(4);
  const sess = await ali.post('/uploads', { purpose: 'episode', contextId: ep1.id, filename: 'ch1-master.wav', totalBytes: wav.length });
  expectStatus('upload session', sess, 201);
  const half = Math.floor(wav.length / 2);
  await ali.req('PUT', `/uploads/${sess.body.id}/chunks?offset=0`, undefined, wav.subarray(0, half));
  const wrongOffset = await ali.req('PUT', `/uploads/${sess.body.id}/chunks?offset=0`, undefined, wav.subarray(half));
  check('resume needs the server offset', wrongOffset.status === 409 && wrongOffset.body.details?.receivedBytes === half, wrongOffset.body);
  await ali.req('PUT', `/uploads/${sess.body.id}/chunks?offset=${half}`, undefined, wav.subarray(half));
  const done = await ali.post(`/uploads/${sess.body.id}/complete`);
  check('upload complete → processing job', !!done.body.jobId, done.body);
  let ep;
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    ep = (await ali.get(`/studio/episodes/${ep1.id}/upload`)).body.episode;
    if (ep.status === 'processed' || ep.status === 'processing_failed') break;
  }
  check('asynchronous processing finished', ep.status === 'processed', ep.status);
  const early = await reviewer.post(`/admin/episodes/${ep1.id}/review`, { decision: 'approve' });
  expectStatus('cannot review before submission', early, 409);
  await ali.patch(`/studio/episodes/${ep1.id}`, { title: 'فصل یکم — آغاز', markers: [{ atSec: 0, label: 'آغاز' }] });
  const submitted = await ali.post(`/studio/episodes/${ep1.id}/submit`);
  check('submitted for review', submitted.body.status === 'ready_for_review', submitted.body);
  const selfReview = await ali.post(`/admin/episodes/${ep1.id}/review`, { decision: 'approve' });
  expectStatus('narrator cannot review (no permission)', selfReview, 403);
  const approved = await reviewer.post(`/admin/episodes/${ep1.id}/review`, { decision: 'approve' });
  check('reviewer approves', approved.body.status === 'approved', approved.body);
  const pubEp = await editor.post(`/admin/episodes/${ep1.id}/publish`);
  expectStatus('episode cannot be published before its edition', pubEp, 422);
  const pubEd = await editor.post(`/admin/editions/${editionId}/publish`);
  check('edition published (approved episode released)', pubEd.body.publicationStatus === 'published', pubEd.body);
  const epList = await anon.get(`/editions/${editionId}/episodes`);
  check('episode 1 now listenable', epList.body[0].listenable === true, epList.body[0]);
  const revise = await ali.post('/uploads', { purpose: 'episode', contextId: ep1.id, filename: 'ch1-v2.wav', totalBytes: 1000 });
  expectStatus('published episode requires an explicit revision reason', revise, 422);

  console.log('\npurchase → payment → entitlement → ledger');
  const fresh = await login('حمید رضایی');
  const ep2grant = await fresh.get(`/playback/episodes/${epList.body[0].id}`);
  check('free preview episode playable', ep2grant.status === 200, ep2grant.body);
  const checkout = await fresh.post(`/editions/${editionId}/checkout`);
  check('checkout returns gateway redirect', checkout.body.redirectUrl?.includes('/payments/mock-gateway/'), checkout.body);
  const authority = checkout.body.redirectUrl.split('/').pop();
  const failCb = await anon.get(`/payments/callback?Authority=${authority}&Status=OK`);
  const failed = (await fresh.get(`/me/purchases/${checkout.body.purchaseId}`)).body;
  check('callback without real payment → FAILED (gateway not confirmed)', failed.status === 'failed', failed);
  const ents0 = await finance.get(`/admin/commerce/users/${fresh.id}/entitlements`);
  check('failed payment created no entitlement', !ents0.body.some((e) => e.editionId === editionId), ents0.body);
  const co2 = await fresh.post(`/editions/${editionId}/checkout`);
  const auth2 = co2.body.redirectUrl.split('/').pop();
  const pay = await anon.req('POST', `/payments/mock-gateway/${auth2}/pay`);
  check('mock bank redirects to callback', pay.status === 303, pay.status);
  await anon.get(new URL(pay.headers.get('location')).pathname + new URL(pay.headers.get('location')).search);
  const paid = (await fresh.get(`/me/purchases/${co2.body.purchaseId}`)).body;
  check('payment verified → PAID', paid.status === 'paid', paid);
  const twice = await fresh.post(`/editions/${editionId}/checkout`);
  expectStatus('cannot buy twice', twice, 409);
  const ledger = await finance.get(`/admin/finance/ledger?editionId=${editionId}`);
  const sum = ledger.body.filter((l) => l.purchaseId === paid.id).reduce((a, l) => a + l.amount, 0);
  check('ledger lines sum to the gross amount', sum === 1_500_000, sum);
  const refund = await finance.post(`/admin/commerce/purchases/${paid.id}/refund`, { reason: 'درخواست مشتری' });
  check('refund', refund.body.status === 'refunded', refund.body);
  const ents = await finance.get(`/admin/commerce/users/${fresh.id}/entitlements`);
  check('refund revoked the entitlement', ents.body.find((e) => e.editionId === editionId)?.status === 'revoked', ents.body);
  const aliEarnings = await ali.get('/studio/earnings');
  check('narrator sees only own earnings', aliEarnings.status === 200 && typeof aliEarnings.body.balance === 'number', aliEarnings.body.balance);
  expectStatus('narrator cannot read the global ledger', await ali.get('/admin/finance/ledger'), 403);

  console.log('\nlistening & ratings');
  const ed1984 = (await anon.get('/search?q=1984')).body.books[0];
  const page1984 = await maryam.get(`/editions/${ed1984.bestRating?.editionId ?? ''}`);
  const cine = (await anon.get(`/books/${ed1984.book.id}/editions`)).body.find((e) => e.title === 'نسخهٔ سینمایی');
  const p1984 = await maryam.get(`/editions/${cine.id}`);
  check('edition page: 7 of 24 published', p1984.body.progress.published === 7 && p1984.body.progress.planned === 24, p1984.body.progress);
  check('maryam resumes at chapter 4', p1984.body.viewer.resume?.number === 4, p1984.body.viewer);
  const ep5 = p1984.body.episodes.find((e) => e.number === 5);
  const anonEp5 = await anon.get(`/playback/episodes/${ep5.id}`);
  expectStatus('paid episode needs login/entitlement', anonEp5, 403);
  const mEp5 = await maryam.get(`/playback/episodes/${ep5.id}`);
  check('entitled listener can stream', mEp5.status === 200, mEp5.body);
  const rateEarly = await fresh.put(`/editions/${cine.id}/rating`, { score: 5 });
  expectStatus('cannot rate without listening', rateEarly, 422);
  const prog = await maryam.post('/listening/progress', { episodeId: ep5.id, positionSec: 300, listenedSec: 300 });
  expectStatus('progress reported', prog, 201);
  const rated = await maryam.put(`/editions/${cine.id}/rating`, { score: 4.5, review: 'فضاسازی عالی' });
  check('listener rates the edition', rated.status === 200 && rated.body.score === 4.5, rated.body);
  const ownRate = await ali.put(`/editions/${cine.id}/rating`, { score: 5 });
  expectStatus('narrator cannot rate own edition', ownRate, 403);

  console.log('\nrights termination cascades');
  const solitude = (await anon.get('/search?q=' + encodeURIComponent('بیگانه'))).body.books[0];
  const rightsChange = await rights.post(`/admin/books/${solitude.book.id}/rights`, { status: 'restricted', reason: 'اختلاف حقوقی با ناشر' });
  check('rights → restricted', rightsChange.body.rightsStatus === 'restricted', rightsChange.body);
  const strangerEds = (await anon.get(`/books/${solitude.book.id}/editions`)).body;
  check('published editions suspended', strangerEds.filter((e) => e.publicationStatus === 'published').length === 0, strangerEds.map((e) => e.publicationStatus));
  const buyStranger = await fresh.post(`/editions/${strangerEds[0].id}/checkout`);
  expectStatus('suspended edition cannot be sold', buyStranger, 422);

  console.log('\nadmin & audit');
  const dash = await admin.get('/admin/dashboard');
  check('admin dashboard', dash.status === 200 && dash.body.queues !== undefined, dash.body.queues);
  expectStatus('listener cannot open the admin dashboard', await maryam.get('/admin/dashboard'), 403);
  const events = await admin.get('/admin/events?type=PaymentCompleted,NarratorSelected,EpisodePublished,EditionPublished');
  check('domain events recorded', events.body.length >= 4, events.body.map((e) => e.type));
  const machines = await admin.get('/admin/state-machines');
  check('state machines exposed', machines.body.episode?.not_started?.includes('uploaded'), machines.body.episode);
  const inbox = await ali.get('/me/notifications');
  check('narrator got a selection notification', inbox.body.items.some((n) => n.title.includes('انتخاب شدید')), inbox.body.items.slice(0, 3).map((n) => n.title));

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

/** A tiny valid 48 kHz / 24-bit WAV (silence) — accepted as a production master. */
function makeWav(seconds) {
  const rate = 48_000;
  const bytes = rate * 3 * seconds;
  const b = Buffer.alloc(44 + bytes);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + bytes, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 3, 28);
  b.writeUInt16LE(3, 32);
  b.writeUInt16LE(24, 34);
  b.write('data', 36);
  b.writeUInt32LE(bytes, 40);
  return b;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
