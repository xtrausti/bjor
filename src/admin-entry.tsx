import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { configured, rpc, RpcError } from './lib/api';
import type { Phase } from './lib/api';
import { awardPayloads, autoAnswers, beerBoard, beerPayload, numberText, peopleBoard, personIcon, questionPayload, ranking, voters } from './lib/display';
import type { AdminState, DisplayMode } from './lib/display';
import { beerResults } from './lib/scoring';
import { BeerForm, Empty, EventForm, QuestionForm } from './admin/forms';
import './styles.css';
import './admin/admin.css';

const key='jolabjor-admin:'+import.meta.env.BASE_URL;
const errorText=(e:unknown)=>e instanceof Error?e.message:'Eitthvað fór úrskeiðis.';
const phases=[['lobby','Móttaka'],['tasting','Smakk'],['results','Niðurstöður']] as const;
const panes=['Í beinni','Viðburður','Bjórar','Spurningar','Þátttakendur'];
type Session={session:string;expires_at:string};

function loadSession():Session|undefined {
  try {
    const value=JSON.parse(sessionStorage.getItem(key)??'null') as Session|null;
    if(value && typeof value.session==='string' && Date.parse(value.expires_at)>Date.now()) return value;
  } catch { /* In-memory access still works. */ }
}

function Login({signedIn}:{signedIn(session:Session):void}) {
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  return <main className="shell">
    <p className="text-candle mb-2">🍺 Jólabjórsmakkið</p><h1>Stjórnborð</h1>
    {!configured ? <p className="banner">Tenging við gagnagrunn hefur ekki verið sett upp.</p> :
      <form className="panel admin-form" onSubmit={async event=>{
        event.preventDefault();
        const d=new FormData(event.currentTarget as HTMLFormElement);
        setBusy(true);setMessage('');
        try {
          const result=await rpc<Session|{error:string}>('admin_login',{p_password:String(d.get('password')??'')});
          if('error' in result) throw new RpcError(result.error);
          signedIn(result);
        }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
      }}>
        <label className="admin-field">Lykilorð stjórnanda<input className="field" name="password" type="password"
          autocomplete="current-password" minLength={8} required/></label>
        {message&&<p role="alert" className="banner">{message}</p>}
        <button className="button" disabled={busy}>{busy?'Skrái inn…':'Skrá inn'}</button>
      </form>}
  </main>;
}

function Dashboard({session,signedOut}:{session:Session;signedOut():void}) {
  const [state,setState]=useState<AdminState>();
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [pane,setPane]=useState(0);
  const [busy,setBusy]=useState(false);
  const [beerEdit,setBeerEdit]=useState<string>();
  const [questionEdit,setQuestionEdit]=useState<string>();
  const [beerResult,setBeerResult]=useState('');
  const [questionResult,setQuestionResult]=useState('');
  const [award,setAward]=useState('');
  const [tvMessage,setTvMessage]=useState('');
  const [commentBeer,setCommentBeer]=useState('');
  const lock=useRef(false);
  const revision=useRef(0);
  const call=<T=void,>(name:string,args:Record<string,unknown>={})=>rpc<T>(name,{p_session:session.session,...args});

  useEffect(()=>{
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      const before=revision.current;
      try{
        const next=await call<AdminState>('admin_get_all');
        if(active&&!lock.current&&before===revision.current) setState(next);
      }catch(e){
        if(active&&e instanceof RpcError&&e.code==='invalid_admin_session'){signedOut();return;}
        if(active&&!lock.current)setError(errorText(e));
      }
      if(active)timer=setTimeout(poll,2000);
    }
    void poll();
    return()=>{active=false;clearTimeout(timer);};
  },[session.session]);

  async function run(task:()=>Promise<unknown>,feedback='Vistað ✓'){
    if(lock.current)return false;
    lock.current=true;revision.current++;setBusy(true);setError('');setStatus('');
    try{
      await task();
      setState(await call<AdminState>('admin_get_all'));
      setStatus(feedback);
      return true;
    }catch(e){
      if(e instanceof RpcError&&e.code==='invalid_admin_session')signedOut();
      else setError(errorText(e));
      return false;
    }finally{revision.current++;lock.current=false;setBusy(false);}
  }
  const action=(name:string,args:Record<string,unknown>)=>run(()=>call(name,args));
  const display=(mode:DisplayMode,payload:object={})=>run(()=>call('admin_set_display',{p_mode:mode,p_payload:payload}),'Sjónvarp uppfært ✓');
  async function finalizeAuto(beerId:string){
    const fresh=await call<AdminState>('admin_get_all');
    for(const result of autoAnswers(fresh,beerId))await call('admin_set_question_answer',result);
  }
  function setPhase(phase:Phase){
    void run(async()=>{
      await call('admin_set_phase',{p_phase:phase});
      if(phase==='results'){
        const fresh=await call<AdminState>('admin_get_all');
        await call('admin_set_phase',{p_phase:phase,p_summaries:ranking(fresh).map(p=>({id:p.id,points:p.total,rank:p.rank}))});
      }
    });
  }

  if(!state)return <main className="shell"><h1>Stjórnborð</h1><p className="banner">{error||'Sæki stöðuna…'}</p>
    <button className="button secondary" onClick={signedOut}>Til baka</button></main>;
  const active=state.beers.find(b=>b.id===state.event.active_beer_id);
  const resultBeer=state.beers.find(b=>b.id===beerResult)??active??state.beers[0];
  const showableQuestions=state.questions.filter(q=>!q.is_open||state.event.phase==='results');
  const qResult=showableQuestions.find(q=>q.id===questionResult)??showableQuestions[0];
  const awards=awardPayloads(state);
  const chosenAward=awards.find(a=>a.id===award)??awards[0];
  const boardStep=state.display.mode==='leaderboard_beers'?state.display.payload.step??0:0;
  const reviewedBeer=state.beers.find(b=>b.id===commentBeer)??active??state.beers[0];
  const summaries=beerResults(state.beers,state.event.categories,state.ratings);
  const activeGuests=state.participants.filter(g=>Date.now()-Date.parse(g.last_seen_at)<120000).length;
  const waiting=active?state.participants.filter(g=>!voters(state,active.id).has(g.id)):[];

  function reorder(index:number,shift:number){
    const ids=state!.beers.map(b=>b.id);
    [ids[index],ids[index+shift]]=[ids[index+shift],ids[index]];
    void action('admin_reorder_beers',{p_beer_ids:ids});
  }
  return <main className="admin-shell">
    <header className="admin-header"><div><p className="text-candle">🍺 Jólabjórsmakkið</p><h1>{state.event.name}</h1></div>
      <button className="button secondary" onClick={async()=>{try{await call('admin_logout');}finally{signedOut();}}}>Skrá út</button></header>
    <div className="admin-layout">
      <nav className="admin-nav" aria-label="Stjórnborð">
        {panes.map((label,i)=><button key={label} className="option" aria-pressed={pane===i} onClick={()=>setPane(i)}>{label}</button>)}
      </nav>
      <div className="admin-content">
        <div aria-live="polite">{(error||status||busy)&&<p className="banner">{error||(busy?'Vinn…':status)}</p>}</div>
        <fieldset disabled={busy}>
        {pane===0&&<>
          <section className="panel admin-form">
            <h2>Í beinni</h2><p>{state.participants.length} mætt · {activeGuests} virk síðustu tvær mínútur</p>
            <div className="admin-inline">{phases.map(([id,label])=><button key={id} className="option" aria-pressed={state.event.phase===id}
              onClick={()=>setPhase(id)}>{label}</button>)}</div>
            <div className="admin-inline">
              <button className="button secondary" onClick={()=>void action('admin_set_general_open',{p_open:!state.event.general_questions_open})}>
                {state.event.general_questions_open?'Loka almennri spurningalotu':'Opna almenna spurningalotu'}
              </button>
              {state.event.general_questions_open&&<span className="text-candle">Almenn spurningalota opin</span>}
            </div>
            {active&&<p className="muted">Eiga eftir á virkum bjór: {waiting.map(g=>g.name).join(', ')||'Enginn'}</p>}
          </section>
          <section className="panel admin-form">
            <h2>Bjórarnir</h2>
            {!state.beers.length&&<Empty>Bættu við fyrsta bjórnum undir Bjórar.</Empty>}
            {state.beers.map(beer=>{
              const result=summaries.find(row=>row.id===beer.id);
              return <article className="admin-row" key={beer.id}>
                <h3 className="font-bold">{beer.position} · {beer.name} {active?.id===beer.id?'· Virkur':''}</h3>
                <p className="muted">{beer.voting_open?'Opið':'Lokað'} · {voters(state,beer.id).size}/{state.participants.length} lokið · Meðaltal {numberText(result?.score)}</p>
                {result && <p className="muted">{state.event.categories.filter(c=>c.enabled).map(c=>c.label+' '+numberText(result.category_avg[c.key])).join(' · ')}</p>}
                <div className="admin-inline">
                  <button className="button secondary" onClick={()=>void action('admin_set_active_beer',{p_beer_id:beer.id})}>Velja bjór</button>
                  <button className="button secondary" onClick={()=>void run(async()=>{
                    await call('admin_set_beer_open',{p_beer_id:beer.id,p_open:!beer.voting_open});
                    if(beer.voting_open)await finalizeAuto(beer.id);
                  })}>{beer.voting_open?'Loka einkunnum':'Opna einkunnir'}</button>
                  <button className="button secondary" disabled={active?.id!==beer.id}
                    onClick={()=>void display('voting_status')}>Sýna stöðu á TV</button>
                  <button className="button secondary" onClick={()=>void display('beer_result',beerPayload(state,beer.id))}>Sýna niðurstöðu á TV</button>
                </div>
              </article>;
            })}
          </section>
          <section className="panel admin-form">
            <h2>Sjónvarp</h2>
            <div className="admin-inline">
              <button className="button secondary" onClick={()=>void display('welcome')}>Móttaka og QR-kóði</button>
              <button className="button secondary" disabled={!active} onClick={()=>void display('voting_status')}>Staða einkunna</button>
              <button className="button secondary" onClick={()=>void display('leaderboard_people',peopleBoard(state))}>Stigatafla fólks</button>
              <button className="button secondary" onClick={()=>void display('blank')}>Tómur skjár</button>
            </div>
            <div className="admin-inline">
              <button className="button secondary" onClick={()=>void display('leaderboard_beers',beerBoard(state,1))}>Hefja bjóralista</button>
              <button className="button secondary" disabled={state.display.mode!=='leaderboard_beers'||boardStep>=beerBoard(state,boardStep).total}
                onClick={()=>void display('leaderboard_beers',beerBoard(state,boardStep+1))}>Næsta sæti</button>
            </div>
            <label className="admin-field">Bjórniðurstaða<select className="field" value={resultBeer?.id??''} onChange={e=>setBeerResult(e.currentTarget.value)}>
              {state.beers.map(b=><option key={b.id} value={b.id}>{b.position} · {b.name}</option>)}</select></label>
            <button className="button secondary" disabled={!resultBeer} onClick={()=>resultBeer&&void display('beer_result',beerPayload(state,resultBeer.id))}>Birta bjórniðurstöðu</button>
            <label className="admin-field">Titill<select className="field" value={chosenAward.id} onChange={e=>setAward(e.currentTarget.value)}>
              {awards.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
            <button className="button secondary" onClick={()=>void display('award',chosenAward)}>Afhjúpa titil</button>
            <label className="admin-field">Niðurstaða spurningar<select className="field" value={qResult?.id??''} onChange={e=>setQuestionResult(e.currentTarget.value)}>
              {!showableQuestions.length&&<option value="">Engar lokaðar spurningar</option>}
              {showableQuestions.map(q=><option value={q.id} key={q.id}>{q.prompt}</option>)}</select></label>
            <button className="button secondary" disabled={!qResult} onClick={()=>qResult&&void display('question_result',questionPayload(state,qResult))}>Birta niðurstöðu spurningar</button>
            <label className="admin-field">Skilaboð á skjá<input className="field" value={tvMessage} maxLength={240} onInput={e=>setTvMessage(e.currentTarget.value)}/></label>
            <button className="button secondary" disabled={!tvMessage.trim()} onClick={()=>void display('message',{text:tvMessage.trim()})}>Birta skilaboð</button>
          </section>
          <section className="panel admin-form">
            <h2>Athugasemdir fyrir sjónvarp</h2>
            <label className="admin-field">Bjór<select className="field" value={reviewedBeer?.id??''} onChange={e=>setCommentBeer(e.currentTarget.value)}>
              {state.beers.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            {state.ratings.filter(r=>r.beer_id===reviewedBeer?.id&&r.comment).map(r=><article className="admin-row" key={r.id}>
              <p>{r.comment}</p><p className="muted">{state.participants.find(person=>person.id===r.participant_id)?.name}</p>
              <div className="admin-inline">
                <label className="admin-check"><input type="checkbox" checked={r.show_on_tv} onChange={e=>void action('admin_set_comment_flags',
                  {p_rating_id:r.id,p_show:e.currentTarget.checked,p_hide_name:r.hide_name_on_tv})}/> Sýna á TV</label>
                <label className="admin-check"><input type="checkbox" checked={r.hide_name_on_tv} onChange={e=>void action('admin_set_comment_flags',
                  {p_rating_id:r.id,p_show:r.show_on_tv,p_hide_name:e.currentTarget.checked})}/> Fela nafn</label>
              </div>
            </article>)}
          </section>
        </>}
        {pane===1&&<EventForm action={action} state={state}/>}
        {pane===2&&<section className="panel admin-form"><h2>Bjórar</h2>
          {state.beers.map((beer,i)=><article className="admin-row" key={beer.id}>
            <p className="font-bold">{beer.position} · {beer.name}</p>
            <div className="admin-inline">
              <button className="button secondary" onClick={()=>setBeerEdit(beer.id)}>Breyta</button>
              <button className="button secondary" disabled={i===0} onClick={()=>reorder(i,-1)}>Færa upp</button>
              <button className="button secondary" disabled={i===state.beers.length-1} onClick={()=>reorder(i,1)}>Færa niður</button>
              <button className="button secondary" onClick={()=>{if(confirm('Eyða '+beer.name+' og tengdum gögnum?'))
                void action('admin_delete_beer',{p_beer_id:beer.id});}}>Eyða</button>
            </div>
          </article>)}
          <button className="button" onClick={()=>setBeerEdit('new')}>Bæta við bjór</button>
          {beerEdit&&<BeerForm key={beerEdit} beer={state.beers.find(b=>b.id===beerEdit)}
            position={Math.max(0,...state.beers.map(b=>b.position))+1} action={action} close={()=>setBeerEdit(undefined)}/>}
        </section>}
        {pane===3&&<section className="panel admin-form"><h2>Spurningar</h2>
          {state.questions.map(q=><article className="admin-row" key={q.id}>
            <p className="font-bold">{q.prompt}</p><p className="muted">{state.beers.find(b=>b.id===q.beer_id)?.name??'Almenn spurning'} · {q.is_open?'Opin':'Lokuð'}</p>
            <div className="admin-inline"><button className="button secondary" onClick={()=>setQuestionEdit(q.id)}>Breyta</button>
              <button className="button secondary" onClick={()=>{if(confirm('Eyða spurningunni og svörunum?'))
                void action('admin_delete_question',{p_question_id:q.id});}}>Eyða</button></div>
          </article>)}
          <button className="button" onClick={()=>setQuestionEdit('new')}>Bæta við spurningu</button>
          {questionEdit&&<QuestionForm key={questionEdit} question={state.questions.find(q=>q.id===questionEdit)}
            beers={state.beers} action={action} close={()=>setQuestionEdit(undefined)}/>}
        </section>}
        {pane===4&&<section className="panel admin-form"><h2>Þátttakendur</h2>
          {!state.participants.length&&<Empty/>}
          {state.participants.map(guest=><form className="admin-row" key={guest.id} onSubmit={e=>{
            e.preventDefault();const data=new FormData(e.currentTarget as HTMLFormElement);
            void action('admin_rename_participant',{p_participant_id:guest.id,p_name:String(data.get('name')??'')});
          }}>
            <p>{personIcon(guest.avatar)} {guest.name} · Mætti {new Date(guest.created_at).toLocaleTimeString('is-IS',{hour:'2-digit',minute:'2-digit'})}
              {' · '}{state.beers.filter(b=>voters(state,b.id).has(guest.id)).length} bjórar kláraðir
              {' · '}{ranking(state).find(p=>p.id===guest.id)?.total??0} stig</p>
            <div className="admin-inline">
              <input className="field" name="name" aria-label={'Nýtt nafn fyrir '+guest.name} defaultValue={guest.name} required minLength={2} maxLength={24}/>
              <button className="button secondary">Endurnefna</button>
              <button type="button" className="button secondary" onClick={()=>{if(confirm('Eyða '+guest.name+' og einkunnum viðkomandi?'))
                void action('admin_delete_participant',{p_participant_id:guest.id});}}>Eyða</button>
            </div>
          </form>)}
        </section>}
        </fieldset>
      </div>
      <aside className="admin-preview"><h2>Forskoðun á TV</h2>
        <a className="underline text-candle" href={import.meta.env.BASE_URL+'tv.html'} target="_blank" rel="noopener">Opna sjónvarpsskjá</a>
        <iframe src={import.meta.env.BASE_URL+'tv.html?snow=0&preview=1'} title="Forskoðun á sjónvarpsskjá"/>
      </aside>
    </div>
  </main>;
}

function App(){
  const [session,setSession]=useState(loadSession);
  function save(value?:Session){
    try{if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key);}catch{}
    setSession(value);
  }
  return session?<Dashboard session={session} signedOut={()=>save()}/>:<Login signedIn={save}/>;
}

render(<App/>,document.getElementById('app')!);
