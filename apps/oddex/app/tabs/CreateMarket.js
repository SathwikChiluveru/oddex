'use client';
import { useEffect, useMemo, useState } from 'react';
import { Keypair, PublicKey } from '@solana/web3.js';
import { useWallet } from '../Wallet';
import { useMarkets } from '../Markets';
import { questionHashFor } from '../../lib/chain.mjs';
import { createGroupClient } from '../../lib/groups.mjs';
import { Banner, ConnectPrompt, CopyButton, Skeleton, duration, explorerAddr, explorerTx, formatWhen, friendlyError, keyStrings, marcoToUnits, num, shortAddr, unitsToMarco, useNow } from './helpers';
import './tabs.css';

const MIN = 60, HOUR = 3600, DAY = 86400;
const BETTING = [['15m', '15 min', 15 * MIN, 'quick test'], ['1h', '1 hour', HOUR], ['1d', '1 day', DAY], ['3d', '3 days', 3 * DAY], ['custom', 'Pick a time', null]];
const GAPS = [['0', 'Right away', 0], ['1h', '1 hour later', HOUR], ['1d', '1 day later', DAY], ['3d', '3 days later', 3 * DAY]];
const WINDOWS = [['15m', '15 min', 15 * MIN, 'quick test'], ['1h', '1 hour', HOUR], ['6h', '6 hours', 6 * HOUR], ['1d', '1 day', DAY]];
const MIN_BETTING_LEAD = 10 * MIN; // judges must accept and the creator must open before betting closes
const STEPS = ['Question', 'Stake & timeline', 'Judges', 'Review'];
const JUDGE_SLOTS = [
  { group: 'judges', index: 0, label: 'Judge 1' }, { group: 'judges', index: 1, label: 'Judge 2' }, { group: 'judges', index: 2, label: 'Judge 3' },
  { group: 'appeal', index: 0, label: 'Appeal judge 1' }, { group: 'appeal', index: 1, label: 'Appeal judge 2' }, { group: 'appeal', index: 2, label: 'Appeal judge 3' },
];

const WIZARD_KEY = 'oddex.createWizard.v1';
const clearWizard = () => { try { window.sessionStorage.removeItem(WIZARD_KEY); } catch { /* ignore */ } };
const pad = n => String(n).padStart(2, '0');
const toLocalInput = sec => { const d = new Date(sec * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const validKey = text => { try { return new PublicKey(text.trim()).toBase58() === text.trim(); } catch { return false; } };

function Chips({ label, value, options, onChange }) {
  return (
    <div className="tb-field">
      <span>{label}</span>
      <div className="tb-chips" role="group" aria-label={label}>
        {options.map(([key, text, , tag]) => <button type="button" key={key} className="tb-chip" aria-pressed={value === key} onClick={() => onChange(key)}>{text}{tag ? ` · ${tag}` : ''}</button>)}
      </div>
    </div>
  );
}

function MyMarkets({ onRecreate }) {
  const { address, getClient } = useWallet();
  const { markets, loading, error, reload } = useMarkets();
  const now = useNow();
  const [busy, setBusy] = useState('');
  const [banner, setBanner] = useState(null);
  const isExpired = m => !m.account.open && now >= num(m.account.bettingClosesAt) && num(m.account.result) === 0;
  const mine = (markets || []).filter(m => m.account.creator.toString() === address).sort((x, y) => Number(isExpired(x)) - Number(isExpired(y)));

  async function open(m) {
    setBusy(m.address.toString()); setBanner(null);
    try { const client = await getClient(); const sig = await client.openMarket(m.address.toString()); setBanner({ kind: 'ok', text: <>Market opened. <a href={explorerTx(sig)} target="_blank" rel="noreferrer">View transaction ↗</a></> }); reload(); }
    catch (e) { setBanner({ kind: 'err', text: friendlyError(e) }); }
    finally { setBusy(''); }
  }

  return (
    <details className="tb-details" aria-label="Markets I created">
      <summary>Markets you created ({mine.length})</summary>
      <div className="tb-stack">
      <div className="tb-actions"><button type="button" className="tb-btn tb-btn-sm" onClick={reload}>Refresh</button></div>
      <Banner kind={banner?.kind}>{banner?.text}</Banner>
      {loading && !markets?.length ? <Skeleton rows={2} /> : error ? <Banner kind="err">Could not load markets. {friendlyError(error)}</Banner> : !mine.length ? (
        <div className="tb-empty"><h3>No markets yet</h3><p>Markets you create show up here while judges accept their roles, so you can open them for betting.</p></div>
      ) : (
        <div className="tb-list">
          {mine.map(m => {
            const a = m.account, addr = m.address.toString();
            const accepted = [...a.accepted, ...a.appealAccepted].filter(Boolean).length;
            const closes = num(a.bettingClosesAt), expired = !a.open && now >= closes && num(a.result) === 0;
            const ready = !a.open && accepted === 6 && now < closes;
            return (
              <article className="tb-item" key={addr}>
                <div className="tb-item-top">
                  <h4>{m.question || `Untitled market ${shortAddr(addr)}`}</h4>
                  <span className={`tb-badge ${a.open ? 'ok' : expired ? 'bad' : 'warn'}`}>{m.phase?.label || (a.open ? 'Open' : expired ? 'Expired' : 'Draft')}</span>
                </div>
                {!a.open && !expired && (
                  <>
                    <div className="tb-progress" aria-label={`${accepted} of 6 judges accepted`}>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < accepted ? 'on' : ''} />)}</div>
                    <div className="tb-meta"><span>{accepted} of 6 judges accepted</span><span>Betting would close {formatWhen(closes)} (in {duration(closes - now)})</span></div>
                  </>
                )}
                {a.open && <div className="tb-meta"><span>Betting closes {formatWhen(closes)}</span><span>Max stake {unitsToMarco(a.maxStake)} MARCO</span></div>}
                {expired && <div className="tb-meta"><span>Judges did not finish accepting before betting closed. Create the market again with a longer lead time.</span></div>}
                <div className="tb-actions">
                  {expired && <button type="button" className="tb-btn tb-btn-primary btn btn-primary" onClick={() => onRecreate?.(m)}>Recreate</button>}
                  {!a.open && !expired && <button type="button" className="tb-btn tb-btn-primary btn btn-primary" disabled={!ready || busy === addr} onClick={() => open(m)}>{busy === addr ? 'Opening…' : ready ? 'Open market' : 'Waiting for judges'}</button>}
                  <a className="tb-link" href={explorerAddr(addr)} target="_blank" rel="noreferrer">Explorer ↗</a>
                  <CopyButton text={addr} label="Copy address" />
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>
    </details>
  );
}

export default function CreateMarket() {
  const { address, getClient, session, signIn } = useWallet();
  const { reload } = useMarkets();
  const now = useNow();
  const [step, setStep] = useState(0);
  const [question, setQuestion] = useState('');
  const [rules, setRules] = useState('');
  const [stake, setStake] = useState('25');
  const [betting, setBetting] = useState('1d');
  const [custom, setCustom] = useState('');
  const [gap, setGap] = useState('0');
  const [voting, setVoting] = useState('1h');
  const [challenge, setChallenge] = useState('1h');
  const [appeal, setAppeal] = useState('1h');
  const [judges, setJudges] = useState(Array(6).fill(''));
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [restored, setRestored] = useState(false);
  const [judgeTouched, setJudgeTouched] = useState(false); // set once a judge field is left with content

  // Persist the wizard (no keys or secrets) so switching tabs does not lose it.
  useEffect(() => {
    try {
      const s = JSON.parse(window.sessionStorage.getItem(WIZARD_KEY) || 'null');
      if (s && typeof s === 'object') {
        if (Number.isInteger(s.step) && s.step >= 0 && s.step <= 3) setStep(s.step);
        if (typeof s.question === 'string') setQuestion(s.question);
        if (typeof s.rules === 'string') setRules(s.rules);
        if (typeof s.stake === 'string') setStake(s.stake);
        if (BETTING.some(b => b[0] === s.betting)) setBetting(s.betting);
        if (typeof s.custom === 'string') setCustom(s.custom);
        if (GAPS.some(g => g[0] === s.gap)) setGap(s.gap);
        if (WINDOWS.some(w => w[0] === s.voting)) setVoting(s.voting);
        if (WINDOWS.some(w => w[0] === s.challenge)) setChallenge(s.challenge);
        if (WINDOWS.some(w => w[0] === s.appeal)) setAppeal(s.appeal);
        if (Array.isArray(s.judges) && s.judges.length === 6 && s.judges.every(j => typeof j === 'string')) setJudges(s.judges);
      }
    } catch { /* ignore corrupt or unavailable storage */ }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored || done) return;
    try { window.sessionStorage.setItem(WIZARD_KEY, JSON.stringify({ step, question, rules, stake, betting, custom, gap, voting, challenge, appeal, judges })); } catch { /* storage full or blocked */ }
  }, [restored, done, step, question, rules, stake, betting, custom, gap, voting, challenge, appeal, judges]);

  const groupApi = useMemo(() => {
    if (!session?.access_token) return null;
    try { return createGroupClient({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, accessToken: session.access_token }); } catch { return null; }
  }, [session?.access_token]);

  useEffect(() => {
    if (!groupApi) { setGroups([]); setGroupId(''); return; }
    let live = true;
    groupApi.listGroups().then(list => { if (live) setGroups(list || []); }).catch(() => {});
    return () => { live = false; };
  }, [groupApi]);

  // ---- derived values ----
  const bettingSeconds = betting === 'custom' ? (custom ? Math.floor(new Date(custom).getTime() / 1000) - now : NaN) : BETTING.find(b => b[0] === betting)[2];
  const bettingCloses = now + bettingSeconds;
  const votingOpens = bettingCloses + GAPS.find(g => g[0] === gap)[2];
  const votingCloses = votingOpens + WINDOWS.find(w => w[0] === voting)[2];
  const challengeCloses = votingCloses + WINDOWS.find(w => w[0] === challenge)[2];
  const appealCloses = challengeCloses + WINDOWS.find(w => w[0] === appeal)[2];

  const questionError = question.trim().length < 5 ? 'Ask a clear question (at least 5 characters).' : question.length > 240 ? 'Keep the question under 240 characters.' : '';
  const rulesError = rules.trim().length < 10 ? 'Explain how the winner is decided (at least 10 characters).' : rules.length > 5000 ? 'Keep the rules under 5,000 characters.' : '';
  let stakeError = ''; try { marcoToUnits(stake); } catch (e) { stakeError = e.message; }
  const timelineError = !Number.isFinite(bettingSeconds) ? 'Pick when betting closes.' : bettingSeconds < MIN_BETTING_LEAD ? 'Betting must stay open for at least 10 minutes so judges can accept first.' : '';
  const judgeErrors = judges.map((text, i) => {
    const t = text.trim();
    if (!t) return 'Required';
    if (!validKey(t)) return 'Not a valid Solana address';
    if (judges.some((other, j) => j !== i && other.trim() === t)) return 'Each judge must be a different wallet';
    return '';
  });
  const stepError = [questionError || rulesError, stakeError || timelineError, judgeErrors.find(Boolean) ? (judgeTouched && judges.some((t, i) => t.trim() && judgeErrors[i]) ? 'Fix the highlighted judge addresses.' : 'Add all six judge wallets.') : '', ''][step];
  const creatorIsJudge = judges.some(j => j.trim() === address);

  function setJudge(i, value) { setJudges(list => list.map((x, j) => (j === i ? value : x))); }

  async function submit() {
    if (!groupApi || !groupId || !session?.user?.id) { setError('Sign in and select a group so its members can read the question.'); return; }
    setBusy(true); setError('');
    try {
      const client = await getClient();
      const q = question.trim(), r = rules.trim();
      const marketKeypair = Keypair.generate();
      const fresh = Math.floor(Date.now() / 1000);
      const shift = fresh - now; // keep offsets relative to the moment of signing
      const { market, signature } = await client.createDraft({
        marketKeypair, questionHash: questionHashFor(q, r),
        judges: judges.slice(0, 3).map(x => x.trim()), appealJudges: judges.slice(3).map(x => x.trim()),
        bettingClosesAt: bettingCloses + shift, votingOpensAt: votingOpens + shift, votingClosesAt: votingCloses + shift,
        challengeClosesAt: challengeCloses + shift, appealClosesAt: appealCloses + shift, maxStake: marcoToUnits(stake),
      });
      let saved = null;
      if (groupId && groupApi) {
        try { await groupApi.createMarketMetadata(groupId, session.user.id, q, r); saved = true; } catch { saved = false; }
      }
      clearWizard();
      setDone({ market: market.toString(), signature, saved, groupName: groups.find(g => g.id === groupId)?.name });
      reload(); setTimeout(reload, 3000); setTimeout(reload, 9000); // RPC nodes can lag a moment behind a confirmed write
    } catch (e) { setError(friendlyError(e)); }
    finally { setBusy(false); }
  }

  function reset() { clearWizard(); setDone(null); setStep(0); setQuestion(''); setRules(''); setJudges(Array(6).fill('')); setJudgeTouched(false); setError(''); }
  function clearForm() {
    reset(); setStake('25'); setBetting('1d'); setCustom(''); setGap('0'); setVoting('1h'); setChallenge('1h'); setAppeal('1h'); setGroupId('');
  }
  function recreate(m) {
    reset(); setQuestion(m?.question || ''); setRules(m?.rules || '');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (!address) return <div className="tb-wrap"><div className="tb-head"><h1>Create</h1></div><ConnectPrompt title="Connect to create a market" body="You will sign one transaction on devnet. It costs a small amount of devnet SOL for fees and account rent." /></div>;

  if (done) {
    return (
      <div className="tb-wrap">
        <div className="tb-head"><h1>Market created</h1></div>
        <div className="tb-card tb-stack" role="status">
          <Banner kind="ok">Your draft market is on Solana devnet. It is not open for bets yet.</Banner>
          <dl className="tb-summary">
            <div><dt>Question</dt><dd>{question.trim()}</dd></div>
            <div><dt>Market address</dt><dd className="tb-row"><span className="tb-mono">{done.market}</span><CopyButton text={done.market} /></dd></div>
            <div><dt>Transaction</dt><dd><a className="tb-link" href={explorerTx(done.signature)} target="_blank" rel="noreferrer">View on Solana Explorer ↗</a></dd></div>
            {groupId && <div><dt>Description</dt><dd>{done.saved ? `Saved to “${done.groupName}” so your friends can read the question.` : 'Could not save the description to your group. You can add it again from the Groups tab with the same wording.'}</dd></div>}
          </dl>
          <h3>What happens next</h3>
          <ol className="tb-stack" style={{ paddingLeft: 20, margin: 0 }}>
            <li><p>Send the market address to your six judges. Each one opens the <b>Judge</b> tab and accepts their role.</p></li>
            <li><p>When all six have accepted, press <b>Open market</b> below. Betting starts straight away.</p></li>
            <li><p>After betting closes, judges vote. The result settles automatically; no one has to press anything.</p></li>
          </ol>
          <div className="tb-actions"><button type="button" className="tb-btn" onClick={reset}>Create another market</button></div>
        </div>
        <MyMarkets onRecreate={recreate} />
      </div>
    );
  }

  const needsGroup = !groupApi || groups.length === 0;
  const groupActions = (
    <div className="tb-actions tb-group-actions">
      {!groupApi && <button type="button" className="tb-btn tb-btn-sm" onClick={() => signIn()}>Sign in</button>}
      <button type="button" className="tb-btn tb-btn-sm" onClick={() => { window.location.hash = '#groups'; }}>Go to Groups</button>
    </div>
  );
  const stakeUnits = (() => { try { return marcoToUnits(stake); } catch { return null; } })();
  return (
    <div className="tb-wrap">
      <div className="tb-head"><div><h1>Create</h1><p>Ask a question, pick six judges, and let your friends bet on the answer.</p></div></div>

      <p className="tb-step-count">Step {step + 1} of {STEPS.length}</p>
      <ol className="tb-steps" aria-label="Progress">
        {STEPS.map((name, i) => <li key={name} className={i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}><b>{i < step ? '✓' : i + 1}</b><span>{name}</span></li>)}
      </ol>

      <div className="tb-card tb-stack">
        {step === 0 && (
          <>
            {needsGroup && (
              <div className="tb-stack tb-group-req" role="note">
                <Banner kind="warn">{!groupApi ? 'To create a market you need to sign in and belong to a group. The question text is saved to a group so its members can read it and bet.' : 'To create a market you need to create or join a group first. The question text is saved to a group so its members can read it and bet.'}</Banner>
                {groupActions}
              </div>
            )}
            <label className="tb-field"><span>Question</span>
              <input className="tb-input input" maxLength={240} placeholder="e.g. Will we book the trip by June?" value={question} onChange={e => setQuestion(e.target.value)} aria-invalid={Boolean(question) && Boolean(questionError)} />
              <span className="tb-hint">Make it a clear YES or NO question. {question.length}/240</span></label>
            <label className="tb-field"><span>How is the winner decided?</span>
              <textarea className="tb-textarea" maxLength={5000} placeholder="e.g. YES if the trip is booked by June 30, per the group chat. Otherwise NO." value={rules} onChange={e => setRules(e.target.value)} />
              <span className="tb-hint">Judges use these rules to vote, so be specific.</span></label>
            {Boolean(question || rules || judges.some(Boolean)) && <button type="button" className="tb-link" style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={clearForm}>Clear form</button>}
          </>
        )}

        {step === 1 && (
          <>
            <label className="tb-field"><span>Max stake per person (MARCO)</span>
              <input className="tb-input input" inputMode="decimal" value={stake} onChange={e => setStake(e.target.value)} aria-invalid={Boolean(stakeError)} />
              <span className="tb-hint">{stakeError || `Each bettor can put in at most ${stake || '0'} MARCO in total.`}</span></label>
            <Chips label="Betting closes in" value={betting} options={BETTING} onChange={setBetting} />
            {betting === 'custom' && (
              <label className="tb-field"><span>Betting closes at</span>
                <input className="tb-input input" type="datetime-local" min={toLocalInput(now + MIN_BETTING_LEAD)} value={custom} onChange={e => setCustom(e.target.value)} /></label>
            )}
            <Chips label="Voting opens" value={gap} options={GAPS} onChange={setGap} />
            <div className="tb-grid2">
              <Chips label="Judges have to vote within" value={voting} options={WINDOWS} onChange={setVoting} />
              <Chips label="Challenge window" value={challenge} options={WINDOWS} onChange={setChallenge} />
            </div>
            <Chips label="Appeal window (if challenged)" value={appeal} options={WINDOWS} onChange={setAppeal} />
            {timelineError ? <Banner kind="warn">{timelineError}</Banner> : (
              <ul className="tb-timeline" aria-label="Timeline preview">
                <li><div><strong>Betting closes</strong><small>Judges must accept and you must open the market before this.</small></div><time>{formatWhen(bettingCloses)}</time></li>
                <li><div><strong>Judges vote</strong><small>Majority of 3 decides the result.</small></div><time>{formatWhen(votingOpens)} – {formatWhen(votingCloses)}</time></li>
                <li><div><strong>Challenge window</strong><small>Anyone who bet can challenge the proposed result.</small></div><time>{formatWhen(challengeCloses)}</time></li>
                <li><div><strong>Appeal ends</strong><small>Only used if challenged; appeal judges decide.</small></div><time>{formatWhen(appealCloses)}</time></li>
              </ul>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <p>Judges are friends you trust to settle the question fairly. Paste each person’s Solana wallet address. All six must be different wallets, and <b>judges cannot bet</b> on this market.</p>
            {[['judges', 'Judges', 'Three judges vote on the result. Two matching votes decide it.', 0], ['appeal', 'Appeal judges', 'Only called in if someone challenges the result.', 3]].map(([key, title, help, offset]) => (
              <div className="tb-judge-group" key={key}>
                <div><h4>{title}</h4><p className="tb-hint">{help}</p></div>
                <div className="tb-judges">
                  {JUDGE_SLOTS.filter(s => s.group === key).map(s => {
                    const i = offset + s.index, text = judges[i];
                    return (
                      <div className="tb-field" key={s.label}>
                        <span>{s.label}</span>
                        <div className="tb-inline">
                          <input className="tb-input input" spellCheck={false} placeholder="Wallet address" value={text} onChange={e => setJudge(i, e.target.value)} onBlur={() => { if (text.trim()) setJudgeTouched(true); }} aria-invalid={Boolean(text) && Boolean(judgeErrors[i])} aria-label={s.label} />
                          <button type="button" className="tb-btn tb-btn-sm" onClick={() => setJudge(i, address)} disabled={judges.includes(address)}>Use mine</button>
                        </div>
                        {text && judgeErrors[i] && <span className="tb-error-text">{judgeErrors[i]}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {creatorIsJudge && <Banner kind="warn">Your wallet is one of the judges, so you will not be able to bet on this market.</Banner>}
          </>
        )}

        {step === 3 && (
          <>
            <dl className="tb-summary">
              <div><dt>Question</dt><dd>{question.trim()}</dd></div>
              <div><dt>Rules</dt><dd>{rules.trim()}</dd></div>
              <div><dt>Max stake</dt><dd>{stakeUnits ? unitsToMarco(stakeUnits) : '—'} MARCO per person</dd></div>
              <div><dt>Betting closes</dt><dd>{formatWhen(bettingCloses)} (in {duration(bettingSeconds)})</dd></div>
              <div><dt>Voting</dt><dd>{formatWhen(votingOpens)} to {formatWhen(votingCloses)}</dd></div>
              <div><dt>Challenge / appeal</dt><dd>until {formatWhen(challengeCloses)} / {formatWhen(appealCloses)}</dd></div>
              <div><dt>Judges</dt><dd>{judges.slice(0, 3).map(shortAddr).join(', ')}</dd></div>
              <div><dt>Appeal judges</dt><dd>{judges.slice(3).map(shortAddr).join(', ')}</dd></div>
            </dl>
            {groupApi && (
              <label className="tb-field"><span>Save the question for a group</span>
                <select className="tb-select" value={groupId} onChange={e => setGroupId(e.target.value)}>
                  <option value="">Select a group</option>
                  {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <span className="tb-hint">The blockchain only stores a fingerprint of your question. Saving the text lets group members read it on the Discover tab.</span></label>
            )}
            {needsGroup && (
              <div className="tb-stack tb-group-req">
                <p className="tb-hint">Sign in and create or join a group before creating a market. Group members need the saved question text to place bets.</p>
                {groupActions}
              </div>
            )}
            {groupApi && !groupId && <p className="tb-hint">Select a group to make the question readable to its members.</p>}
            <p className="tb-hint">Signing creates the market and a small vault account on devnet. You need a little devnet SOL for fees and rent.</p>
            <Banner kind="err">{error}</Banner>
          </>
        )}

        {step < 3 && stepError && (step === 0 ? (question || rules) : step === 2 ? judgeTouched : true) && <p className="tb-note tb-err" role="alert">{stepError}</p>}

        <div className="tb-actions">
          {step > 0 && <button type="button" className="tb-btn" onClick={() => { setStep(step - 1); setError(''); }} disabled={busy}>Back</button>}
          <span className="tb-spacer" />
          {step < 3 && stepError && <span id="tb-continue-why" className="tb-note tb-hint">{stepError}</span>}
          {step < 3
            ? <button type="button" className="tb-btn tb-btn-primary btn btn-primary" disabled={Boolean(stepError)} aria-disabled={Boolean(stepError)} aria-describedby={stepError ? 'tb-continue-why' : undefined} onClick={() => setStep(step + 1)}>Continue</button>
            : <button type="button" className="tb-btn tb-btn-primary btn btn-primary" disabled={busy || !groupApi || !groupId} onClick={submit}>{busy ? 'Waiting for wallet…' : 'Create market'}</button>}
        </div>
      </div>

      <MyMarkets onRecreate={recreate} />
    </div>
  );
}
