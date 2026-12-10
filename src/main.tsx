import { render } from 'preact';
import type { TargetedEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, avatars, configured, RpcError } from './lib/api';
import type { Beer, Guest, Lobby, Rating, State } from './lib/api';
import { deviceToken, read, readGuest, write } from './lib/storage';
import type { Pending } from './lib/storage';
import { Questions } from './questions';
import './styles.css';

function message(e: unknown) {
  return e instanceof Error ? e.message : 'Eitthvað fór úrskeiðis. Reyndu aftur.';
}

function Join({ onJoin }: { onJoin(guest: Guest): void }) {
  const [lobby, setLobby] = useState<Lobby>();
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!configured) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const value = await api.lobby();
        if (active) { setLobby(value); setLoadError(''); }
      } catch (e) { if (active) setLoadError(message(e)); }
      if (active) timer = setTimeout(load, 3000);
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, []);

  async function join(confirm: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const token = deviceToken();
      const guest = await api.join({
        p_name: name, p_avatar: avatar, p_join_code: code || null,
        p_device_token: token, p_confirm_duplicate: confirm,
      });
      write('guest', guest);
      onJoin(guest);
    } catch (e) {
      if (e instanceof RpcError && e.code === 'duplicate_name') setDuplicate(true);
      else setError(message(e));
    } finally { setBusy(false); }
  }

  return <main className="shell">
    <p className="mb-2 text-candle">🍺 Jólabjórsmakkið</p>
    <h1>Velkomin í Jólabjórsmakkið! 🎄</h1>
    {!configured ? <p className="banner">Tenging við gagnagrunn hefur ekki verið sett upp.</p> :
      loadError ? <p role="status" className="banner">{loadError}</p> :
      !lobby ? <p role="status" className="banner">Sæki upplýsingar um smakkið…</p> :
      lobby.phase === 'results' ? <p className="banner">Skráning er lokuð. Niðurstöður hafa verið birtar.</p> : null}
    {lobby && lobby.phase !== 'results' && <form className="panel space-y-5" onSubmit={(event: TargetedEvent<HTMLFormElement>) => {
      event.preventDefault();
      void join(false);
    }}>
      <div>
        <label for="name" className="block font-bold">Nafnið þitt</label>
        <p id="name-help" className="muted mb-2 text-sm">Nafnið birtist á sjónvarpinu.</p>
        <input id="name" className="field" value={name} required minLength={2} maxLength={24}
          aria-describedby="name-help" autocomplete="nickname" onInput={event => {
            setName(event.currentTarget.value); setDuplicate(false); setError('');
          }} />
      </div>
      <fieldset>
        <legend className="mb-2 font-bold">Veldu jólasvein</legend>
        <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
          {avatars.map(([id, label, icon]) => <button type="button" className="option break-words" key={id}
            aria-pressed={id === avatar} onClick={() => { setAvatar(id); setError(''); }}>
            <span aria-hidden="true">{icon} </span>{label}
          </button>)}
        </div>
      </fieldset>
      {lobby.join_code_required && <label className="block font-bold">Aðgangskóði
        <input className="field mt-2" value={code} required maxLength={80} onInput={event => setCode(event.currentTarget.value)} />
      </label>}
      {duplicate && <div className="banner" role="status">
        <p className="font-bold">Er þetta þú?</p>
        <p>Ef þú ert þegar skráð skaltu nota tækið sem þú skráðir þig á. Annars geturðu fengið númer við nafnið.</p>
        <button type="button" className="button secondary mt-2" disabled={busy} onClick={() => void join(true)}>Mæta með númeri</button>
      </div>}
      {error && <p className="banner" role="alert">{error}</p>}
      <button type="submit" className="button w-full" disabled={busy}>{busy ? 'Skrái þig…' : 'Mæta í smakkið'}</button>
    </form>}
  </main>;
}

function BeerTitle({ beer, total, simple }: { beer: Beer; total: number; simple: boolean }) {
  const meta = [beer.brewery, beer.style, beer.abv === null ? null : beer.abv.toLocaleString('is-IS') + '%'].filter(Boolean);
  return <>
    <p className="mb-1 text-candle">Bjór {beer.position} af {total}</p>
    {simple ? <h2>{beer.name}</h2> : <h1>{beer.name}</h1>}
    {meta.length > 0 && <p className="muted mt-2">{meta.join(' · ')}</p>}
    {!simple && beer.image_url && /^https:\/\//i.test(beer.image_url) && <img className="mt-3 max-h-44 max-w-full rounded-xl object-contain"
      src={beer.image_url} alt="" referrerPolicy="no-referrer" />}
  </>;
}

function RatingFields({ beer, state, rating, editable, change }: {
  beer: Beer; state: State; rating: Rating; editable: boolean; change(rating: Rating): void;
}) {
  return <div className="space-y-5">
    {state.event.categories.map(category => <fieldset disabled={!editable} key={category.key}>
      <legend className="font-bold">{category.emoji} {category.label}</legend>
      <div className="stars">
        {[1, 2, 3, 4, 5].map(value => <button type="button" key={value}
          className={'star' + (value <= (rating.scores[category.key] ?? 0) ? ' selected' : '')}
          aria-label={category.label + ': ' + value + ' af 5 stjörnum'} aria-pressed={rating.scores[category.key] === value}
          onClick={() => change({ ...rating, scores: { ...rating.scores, [category.key]: value } })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.9 6.2 6.8.9-5 4.7 1.3 6.8-6-3.3-6 3.3 1.3-6.8-5-4.7 6.8-.9Z"/></svg>
        </button>)}
      </div>
    </fieldset>)}
    {!state.event.simple_ballot && state.event.tags.length > 0 && <fieldset disabled={!editable}>
      <legend className="mb-2 font-bold">Bragðmerki <span className="muted text-sm font-normal">(valfrjálst)</span></legend>
      <div className="flex flex-wrap gap-2">
        {state.event.tags.map(tag => <button key={tag} type="button" className="option" aria-pressed={rating.tags.includes(tag)}
          onClick={() => change({ ...rating, tags: rating.tags.includes(tag) ? rating.tags.filter(value => value !== tag) : [...rating.tags, tag] })}>{tag}</button>)}
      </div>
    </fieldset>}
    {!state.event.simple_ballot && <>
      <label for={'comment-' + beer.id} className="block font-bold">Ein setning um bjórinn <span className="muted text-sm font-normal">(valfrjálst)</span></label>
      <textarea id={'comment-' + beer.id} className="field" rows={2} maxLength={140} value={rating.comment ?? ''} disabled={!editable}
        onInput={event => change({ ...rating, comment: event.currentTarget.value })} />
    </>}
  </div>;
}

function BeerPicker({ state, selected, onSelect }: { state: State; selected?: string; onSelect(beer: Beer): void }) {
  return <div className="mb-5">
    <h1 id="choose-beer">Veldu bjór</h1>
    <nav className="beer-picker mt-3" aria-labelledby="choose-beer">
      {state.beers.map(beer => {
        const photo = beer.image_url && /^https:\/\//i.test(beer.image_url) ? beer.image_url : null;
        const rated = state.ratings.find(rating => rating.beer_id === beer.id);
        const questions = state.questions.filter(question => question.beer_id === beer.id);
        const answered = rated && state.event.categories.length > 0
          && state.event.categories.every(category => Number.isInteger(rated.scores[category.key]))
          && questions.every(question => state.answers.some(answer => answer.question_id === question.id));
        return <button className="option beer-card" type="button" key={beer.id} aria-pressed={selected === beer.id} onClick={() => onSelect(beer)}>
          <span className="beer-card-photo" aria-hidden="true">
            {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" /> : <span>🍺</span>}
          </span>
          <span className="font-bold">{beer.name}</span>
          <span className="text-sm">{answered ? 'Vistað ✓' : beer.voting_open ? 'Opið' : 'Lokað'}</span>
        </button>;
      })}
    </nav>
  </div>;
}

function GuestView({ guest, onExpired }: { guest: Guest; onExpired(): void }) {
  const [state, setState] = useState<State>();
  const [summary, setSummary] = useState<{points:number;rank:number|null}>();
  const [selected, setSelected] = useState<string>();
  const [connection, setConnection] = useState(navigator.onLine);
  const [failure, setFailure] = useState('');
  const queueKey = 'queue:' + guest.participant_id;
  const [pending, setPending] = useState(() => read<Pending>(queueKey, {}));
  const [queueWarning, setQueueWarning] = useState(false);
  const queue = useRef(pending);
  const readyAt = useRef(0);
  const flushing = useRef(false);
  const version = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const ballot = useRef<HTMLElement>(null);

  function setQueue(value: Pending) {
    queue.current = value;
    setPending(value);
    setQueueWarning(!write(queueKey, value));
  }

  async function flush() {
    if (flushing.current || !navigator.onLine || Date.now() < readyAt.current) return;
    flushing.current = true;
    try {
      for (const [id, entry] of Object.entries(queue.current)) {
        if (entry.error || queue.current[id] !== entry) continue;
        try {
          await api.save(guest.token, entry.rating);
          version.current++;
          setState(previous => previous && ({ ...previous, ratings: [...previous.ratings.filter(r => r.beer_id !== id), entry.rating] }));
          if (queue.current[id] === entry) {
            const remaining = { ...queue.current };
            delete remaining[id];
            setQueue(remaining);
          }
          setConnection(true);
        } catch (e) {
          if (e instanceof RpcError && e.code === 'invalid_token') { onExpired(); break; }
          if (!(e instanceof RpcError) || e.code === 'offline') { setConnection(false); break; }
          if (queue.current[id] === entry) setQueue({ ...queue.current, [id]: { ...entry, error: message(e) } });
        }
      }
    } finally { flushing.current = false; }
  }

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const observed = version.current;
      try {
        const value = await api.state(guest.token);
        if (!active) return;
        if (observed === version.current) setState(value);
        if (value.event.phase === 'results') {
          const personal=await api.summary(guest.token);
          if(active)setSummary(personal);
        } else setSummary(undefined);
        setFailure('');
        setConnection(true);
        void flush();
      } catch (e) {
        if (!active) return;
        if (e instanceof RpcError && e.code === 'invalid_token') { onExpired(); return; }
        setFailure(e instanceof RpcError && e.code !== 'offline' ? message(e) : '');
        setConnection(false);
      }
      if (active) timer = setTimeout(poll, 3000);
    }
    const online = () => { void flush(); };
    const offline = () => setConnection(false);
    addEventListener('online', online);
    addEventListener('offline', offline);
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(debounce.current);
      removeEventListener('online', online);
      removeEventListener('offline', offline);
    };
  }, [guest.token]);

  function change(rating: Rating) {
    if (state?.event.simple_ballot) {
      const scores = Object.fromEntries(state.event.categories.flatMap(category => {
        const value = rating.scores[category.key];
        return value === undefined ? [] : [[category.key, value]];
      }));
      rating = { ...rating, scores };
    }
    readyAt.current = Date.now() + 500;
    setQueue({ ...queue.current, [rating.beer_id]: { rating } });
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { void flush(); }, 510);
  }

  const simple = state?.event.simple_ballot === true;
  const live = state?.beers.find(beer => beer.id === state.event.active_beer_id);
  const beer = state?.beers.find(item => item.id === selected) ?? live ?? (simple ? state?.beers.find(item => item.voting_open) : undefined);
  const canEdit = Boolean(beer?.voting_open && (simple || (live && beer.position <= live.position)));
  const saved = state?.ratings.find(rating => rating.beer_id === beer?.id);
  const current = beer && (pending[beer.id]?.rating ?? saved ?? { beer_id: beer.id, scores: {}, tags: [], comment: null });
  function updateAnswer(answer:State['answers'][number]) {
    version.current++;
    setState(previous=>previous&&({...previous,answers:[...previous.answers.filter(a=>a.question_id!==answer.question_id),answer]}));
  }

  return <main className="shell">
    <p className="mb-2 font-bold text-candle">🍺 {state?.event.name ?? 'Jólabjórsmakkið'}</p>
    {!connection && <p className="banner" role="status">Næ ekki sambandi… reyni aftur.</p>}
    {queueWarning && <p className="banner" role="alert">Vafrinn nær ekki að vista biðröðina. Hafðu síðuna opna þar til einkunnin vistast.</p>}
    {failure && <p className="banner" role="alert">{failure}</p>}
    {state ? state.event.phase === 'lobby' ? <section className="panel">
      <h1>Bíddu aðeins, smakkið hefst bráðum ☕</h1>
      <p className="mt-4">{state.participant_count} {state.participant_count === 1 ? 'mættur þátttakandi' : 'mættir þátttakendur'}</p>
      <p className="muted mt-1">Þú ert skráð með nafninu {state.participant.name}.</p>
    </section> : state.event.phase === 'results' ? <section className="panel">
      <h1>Fylgstu með sjónvarpinu 📺</h1>
      {summary&&<p className="mt-3">{summary.points} stig í spurningakeppninni{summary.rank!==null?' · '+summary.rank+'. sæti':''}</p>}
      <h2 className="mt-4">Þínar einkunnir</h2>
      {state.ratings.length ? <ul className="mt-2 space-y-2">
        {state.beers.filter(item => state.ratings.some(r => r.beer_id === item.id)).map(item => {
          const own = state.ratings.find(r => r.beer_id === item.id)!;
          return <li key={item.id}><strong>{item.name}</strong>
            <p className="muted">{state.event.categories.filter(c=>own.scores[c.key]!==undefined).map(c=>c.label+' '+own.scores[c.key]+'/5').join(' · ')}</p>
          </li>;
        })}
      </ul> : <p className="muted mt-2">Engar einkunnir enn.</p>}
    </section> : <>
      {simple && state.beers.length > 0 && <BeerPicker state={state} selected={beer?.id} onSelect={item => {
        setSelected(item.id);
        requestAnimationFrame(() => {
          ballot.current?.focus({ preventScroll: true });
          ballot.current?.scrollIntoView({ block: 'start' });
        });
      }}/>}
      {state.general_questions_open&&<Questions state={state} token={guest.token} update={updateAnswer}/>}
      {beer && current ? <>
        <BeerTitle beer={beer} total={state.beers.length} simple={simple} />
        <section className="panel" ref={ballot} tabIndex={simple ? -1 : undefined} aria-label={simple ? beer.name : undefined}>
          <div className="mb-4">
            <p className="font-bold text-candle">{canEdit ? 'Opið fyrir einkunnir' : 'Lokað 🔒'}</p>
            <p className="muted mt-1 text-sm" role="status">{pending[beer.id]?.error
              ?? (pending[beer.id] ? connection ? 'Vistar…' : 'Einkunn bíður sendingar' : saved ? 'Vistað ✓' : '')}</p>
          </div>
          <RatingFields beer={beer} state={state} rating={current} editable={canEdit} change={change} />
          {simple && !state.general_questions_open && <Questions compact state={state} token={guest.token} beerId={beer.id} update={updateAnswer}/>}
        </section>
        {!simple&&!state.general_questions_open&&beer.id===live?.id&&<Questions state={state} token={guest.token} beerId={beer.id} update={updateAnswer}/>}
      </> : <p className="banner">{simple ? 'Bíddu þar til opnað verður fyrir atkvæði.' : 'Bíddu eftir að stjórnandi velji bjór.'}</p>}
      {!simple && state.beers.length > 0 && <nav className="flex flex-wrap gap-2" aria-label="Bjórar í smakkinu">
        {state.beers.map(item => {
          const entry = state.ratings.find(r => r.beer_id === item.id);
          const done = entry && state.event.categories.length > 0 && state.event.categories.every(cat => Number.isInteger(entry.scores[cat.key]));
          return <button type="button" key={item.id} className="option min-w-11 text-center"
            aria-label={'Bjór ' + item.position + ': ' + item.name + (done ? ', lokið' : '')}
            aria-pressed={item.id === beer?.id} onClick={() => setSelected(item.id === live?.id ? undefined : item.id)}>
            {item.position}{done ? ' ✓' : ''}
          </button>;
        })}
        {live && beer?.id !== live.id && <button type="button" className="button secondary" onClick={() => setSelected(undefined)}>Virkur bjór</button>}
      </nav>}
    </> : <p className="mt-4" role="status">Sæki upplýsingar um smakkið…</p>}
  </main>;
}

function App() {
  const [guest, setGuest] = useState(readGuest);
  return guest && configured ? <GuestView key={guest.participant_id} guest={guest} onExpired={() => {
    write('guest', null);
    write('device', null);
    setGuest(null);
  }} /> : <Join onJoin={setGuest} />;
}

render(<App />, document.getElementById('app')!);
