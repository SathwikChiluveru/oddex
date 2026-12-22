'use client';
import { useState } from 'react';
import { useWallet } from '../Wallet';
import { useMarkets } from '../Markets';
import { marketLabel } from '../../lib/chain.mjs';
import { Banner, ConnectPrompt, Skeleton, VOTE_LABELS, RESULT_TEXT, duration, explorerAddr, explorerTx, formatWhen, friendlyError, keyStrings, num, shortAddr, unitsToMarco, useNow } from './helpers';
import './tabs.css';

// Work out which seat this wallet holds and what it is allowed to do right now.
function describe(account, address, now) {
  const judges = keyStrings(account.judges), appealJudges = keyStrings(account.appealJudges);
  const j = judges.indexOf(address), a = appealJudges.indexOf(address);
  if (j < 0 && a < 0) return null;
  const appeal = j < 0, seat = appeal ? a : j;
  const accepted = Boolean((appeal ? account.appealAccepted : account.accepted)[seat]);
  const voted = num((appeal ? account.appealVotes : account.votes)[seat]);
  const t = { betting: num(account.bettingClosesAt), opens: num(account.votingOpensAt), closes: num(account.votingClosesAt), challenge: num(account.challengeClosesAt), appeal: num(account.appealClosesAt) };
  const result = num(account.result), open = Boolean(account.open), challenged = Boolean(account.challenged), proposed = num(account.proposed);
  const acceptedCount = [...account.accepted, ...account.appealAccepted].filter(Boolean).length;
  const role = appeal ? 'Appeal judge' : 'Judge';
  const base = { appeal, seat, role, accepted, voted, t, result, acceptedCount };

  if (result !== 0) return { ...base, state: 'done', text: `Settled: ${RESULT_TEXT[result]}.${voted ? ` You voted ${VOTE_LABELS[voted]}.` : ''}` };
  if (!open) {
    if (now >= t.betting) return { ...base, state: 'done', text: 'This market never opened, so nothing is needed from you.' };
    if (!accepted) return { ...base, state: 'action', action: 'accept', text: `Accept the ${role.toLowerCase()} role before ${formatWhen(t.betting)} (in ${duration(t.betting - now)}).` };
    return { ...base, state: 'wait', text: `You accepted. Waiting for the other judges (${acceptedCount} of 6 accepted) and for the creator to open the market.` };
  }
  if (!appeal) {
    if (now < t.opens) return { ...base, state: 'wait', text: `Voting opens ${formatWhen(t.opens)} (in ${duration(t.opens - now)}). Betting is ${now < t.betting ? 'still open' : 'closed'} until then.` };
    if (now < t.closes) {
      if (voted) return { ...base, state: 'wait', text: `You voted ${VOTE_LABELS[voted]}. Voting closes in ${duration(t.closes - now)}.` };
      return { ...base, state: 'action', action: 'vote', text: `Voting is open for ${duration(t.closes - now)}. Read the rules, then cast your vote.` };
    }
    return { ...base, state: voted ? 'wait' : 'done', text: voted ? `You voted ${VOTE_LABELS[voted]}. The result is being settled automatically.` : 'Voting closed before you voted. The other judges decide this one.' };
  }
  // appeal judges only act if the result is challenged
  if (challenged) {
    if (now >= t.challenge && now < t.appeal) {
      if (voted) return { ...base, state: 'wait', text: `You voted ${VOTE_LABELS[voted]} on the appeal. Closes in ${duration(t.appeal - now)}.` };
      return { ...base, state: 'action', action: 'appealVote', text: `The result was challenged. Cast your appeal vote within ${duration(t.appeal - now)}.` };
    }
    if (now >= t.appeal) return { ...base, state: 'done', text: voted ? `You voted ${VOTE_LABELS[voted]} on the appeal.` : 'The appeal window has closed.' };
  }
  return { ...base, state: 'wait', text: proposed ? 'Nothing to do unless someone challenges the proposed result.' : 'You are only needed if the result is challenged.' };
}

function Card({ item, address, now, onDone }) {
  const { getClient } = useWallet();
  const { market: m, info } = item;
  const addr = m.address.toString();
  const [busy, setBusy] = useState('');
  const [banner, setBanner] = useState(null);
  const [blindOk, setBlindOk] = useState(false); // judge confirms voting without seeing the question
  const [actedFor, setActedFor] = useState(''); // hide the buttons right after a successful action, before the next poll catches up

  async function run(kind, choice) {
    setBusy(kind + (choice || '')); setBanner(null);
    try {
      const client = await getClient();
      let sig;
      if (kind === 'accept') sig = await client.acceptJudge(addr, info.appeal);
      else sig = await client.vote(addr, choice, kind === 'appealVote');
      setBanner({ kind: 'ok', text: <>{kind === 'accept' ? 'Role accepted.' : `Vote submitted: ${VOTE_LABELS[choice]}.`} <a href={explorerTx(sig)} target="_blank" rel="noreferrer">View transaction ↗</a></> });
      setActedFor(info.action); onDone();
    } catch (e) { setBanner({ kind: 'err', text: friendlyError(e) }); }
    finally { setBusy(''); }
  }

  return (
    <article className={`tb-item ${info.state === 'action' ? 'action' : ''}`}>
      <div className="tb-item-top">
        <h4>{marketLabel(m)}</h4>
        <span className={`tb-badge ${info.appeal ? 'warn' : 'accent'}`}>{info.role} {info.seat + 1}</span>
      </div>
      {m.rules && <div className="tb-desc"><span className="tb-label">Resolution rules</span><p>{m.rules}</p></div>}
      <p>{info.text}</p>
      <div className="tb-meta"><span>Pools: YES {unitsToMarco(m.account.pools[0])} · NO {unitsToMarco(m.account.pools[1])} MARCO</span><a className="tb-link" href={explorerAddr(addr)} target="_blank" rel="noreferrer">Explorer ↗</a></div>
      {info.action === 'accept' && actedFor !== 'accept' && <div className="tb-actions"><button type="button" className="tb-btn tb-btn-primary btn btn-primary" disabled={Boolean(busy)} onClick={() => run('accept')}>{busy ? 'Waiting for wallet…' : `Accept ${info.role.toLowerCase()} role`}</button></div>}
      {(info.action === 'vote' || info.action === 'appealVote') && actedFor !== info.action && !m.question && (
        <div className="tb-warn" role="alert">
          <p>You can't see this market's question. Ask the creator for the text or to add you to their group before voting.</p>
          <label className="tb-check"><input type="checkbox" checked={blindOk} onChange={e => setBlindOk(e.target.checked)} /> I know what this market asks</label>
        </div>
      )}
      {(info.action === 'vote' || info.action === 'appealVote') && actedFor !== info.action && (
        <div className="tb-actions" role="group" aria-label="Cast your vote">
          {[[1, 'Vote YES'], [2, 'Vote NO'], [3, 'Vote INVALID']].map(([choice, label]) => <button type="button" key={choice} className={`tb-btn ${choice < 3 ? 'tb-btn-primary btn btn-primary' : ''}`} disabled={Boolean(busy) || (!m.question && !blindOk)} onClick={() => run(info.action, choice)}>{busy === info.action + choice ? 'Waiting…' : label}</button>)}
          <span className="tb-hint">INVALID refunds everyone. Votes cannot be changed.</span>
        </div>
      )}
      <Banner kind={banner?.kind}>{banner?.text}</Banner>
    </article>
  );
}

export default function JudgePanel() {
  const { address } = useWallet();
  const { markets, loading, error, reload } = useMarkets();
  const now = useNow();

  if (!address) return <div className="tb-wrap"><div className="tb-head"><h1>Judge</h1></div><ConnectPrompt title="Connect to see your judging duties" body="Markets where your wallet was named as a judge will appear here." /></div>;

  const items = (markets || []).map(market => ({ market, info: describe(market.account, address, now) })).filter(x => x.info);
  const groups = [['action', 'Needs your action'], ['wait', 'Waiting'], ['done', 'Finished']].map(([state, title]) => ({ title, list: items.filter(x => x.info.state === state) })).filter(g => g.list.length);

  return (
    <div className="tb-wrap">
      <div className="tb-head"><div><h1>Judge</h1><p>Friends trust you to settle questions fairly. Accept the role, then vote when the time comes.</p><p>Judges vote YES, NO or INVALID once voting opens. Two of three matching votes decide the result. Judges can't bet on markets they judge.</p></div><button type="button" className="tb-btn tb-btn-sm" onClick={reload}>Refresh</button></div>
      {loading && !markets?.length ? <Skeleton rows={2} /> : error ? <Banner kind="err">Could not load markets. {friendlyError(error)}</Banner> : !items.length ? (
        <div className="tb-empty">
          <h3>You are not a judge on any market</h3>
          <p>Judges settle a market when betting ends: they read the rules and vote YES, NO or INVALID. Two matching votes out of three decide it, and the payout happens automatically.</p>
          <p>When a friend picks your wallet ({shortAddr(address)}) as a judge, the market shows up here.</p>
        </div>
      ) : groups.map(g => (
        <section className="tb-stack" key={g.title} aria-label={g.title}>
          <h3>{g.title} <span className="tb-badge">{g.list.length}</span></h3>
          <div className="tb-list">{g.list.map(item => <Card key={item.market.address.toString()} item={item} address={address} now={now} onDone={() => { reload(); setTimeout(reload, 3000); setTimeout(reload, 9000); }} />)}</div>
        </section>
      ))}
    </div>
  );
}
