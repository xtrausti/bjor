import { useState } from 'preact/hooks';
import { api } from './lib/api';
import type { State } from './lib/api';

type Question = State['questions'][number];
type Answer = State['answers'][number];

function QuestionCard({question:q,token,stored,update}:{
  question:Question;token:string;stored?:Answer;update(answer:Answer):void;
}) {
  const [guess,setGuess]=useState(String(stored?.number_value??'').replace('.',','));
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState('');
  async function save(value:number|boolean){
    if(busy)return;
    setBusy(true);setFeedback('');
    try{
      await api.answer(token,q.id,value,q.type);
      update({question_id:q.id,option_index:q.type==='multiple_choice'?Number(value):null,
        number_value:q.type==='numeric'?Number(value):null,bool_value:q.type==='boolean'?Boolean(value):null});
      setFeedback('Svar vistað ✓');
    }catch(e){setFeedback(e instanceof Error?e.message:'Svarið vistaðist ekki.');}
    finally{setBusy(false);}
  }
  return <section className="mt-4 rounded-xl border border-cream/30 p-4">
    <h3 className="font-bold">{q.prompt}</h3>
    {q.type==='multiple_choice'&&<div className="mt-2 flex flex-wrap gap-2">{q.options?.map((option,i)=>
      <button type="button" className="option" key={i} disabled={busy} aria-pressed={stored?.option_index===i}
        onClick={()=>void save(i)}>{option}</button>)}</div>}
    {q.type==='boolean'&&<div className="mt-2 flex gap-2">{[true,false].map(value=>
      <button type="button" className="option" key={String(value)} disabled={busy} aria-pressed={stored?.bool_value===value}
        onClick={()=>void save(value)}>{value?'Já':'Nei'}</button>)}</div>}
    {q.type==='numeric'&&<form className="mt-2 space-y-2" onSubmit={event=>{
      event.preventDefault();
      const number=Number(guess.trim().replace(',','.'));
      if(!guess.trim()||!Number.isFinite(number)){setFeedback('Sláðu inn tölu.');return;}
      void save(number);
    }}>
      <label className="block">Talan þín<input className="field" inputMode="decimal" value={guess} required
        onInput={e=>setGuess(e.currentTarget.value)}/></label>
      <button className="button secondary" disabled={busy}>Vista svar</button>
    </form>}
    <p role="status" className="muted mt-1 text-sm">{busy?'Vistar svar…':feedback||(stored?'Svar vistað ✓':'')}</p>
  </section>;
}

export function Questions({state,token,beerId,compact,update}:{state:State;token:string;beerId?:string;compact?:boolean;update(answer:Answer):void}) {
  const questions=state.questions.filter(q=>q.beer_id===(beerId??null));
  if(!questions.length)return null;
  const cards=questions.map(q=><QuestionCard key={q.id} question={q} token={token}
    stored={state.answers.find(answer=>answer.question_id===q.id)} update={update}/>);
  if(compact)return <>{cards}</>;
  return <section className="panel">
    <h2>{beerId?'Spurningar um bjórinn':'Almennar spurningar'}</h2>
    {cards}
  </section>;
}
