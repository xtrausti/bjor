import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { AdminBeer, AdminQuestion, AdminState } from '../lib/display';

export type FormAction = (name:string,args:Record<string,unknown>)=>Promise<boolean>;
const form = (event:SubmitEvent) => { event.preventDefault(); return new FormData(event.currentTarget as HTMLFormElement); };
const value = (data:FormData,key:string) => String(data.get(key)??'').trim();
const num = (data:FormData,key:string) => { const text=value(data,key); return text ? Number(text.replace(',','.')) : null; };
const saveButton = <button className="button" type="submit">Vista</button>;

function Field({name,label,current,type='text',max,required=false}:{
  name:string;label:string;current?:string|number|null;type?:string;max?:number;required?:boolean;
}) {
  return <label className="admin-field">{label}<input className="field" name={name} defaultValue={current??''}
    type={type} inputMode={type==='number'?'decimal':undefined} step={type==='number'?'any':undefined} maxLength={max} required={required}/></label>;
}

export function EventForm({state,action}:{state:AdminState;action:FormAction}) {
  const e=state.event;
  return <form className="panel admin-form" onSubmit={event=>{
    const d=form(event);
    void action('admin_upsert_event',{p_event:{name:value(d,'name'),join_code:value(d,'join_code')||null,simple_ballot:d.has('simple_ballot'),
      tags:[...new Set(value(d,'tags').split('\n').map(t=>t.trim()).filter(Boolean))],
      categories:e.categories.map(c=>({...c,label:value(d,c.key),enabled:d.has('enabled-'+c.key)}))}});
  }}>
    <h2>Viðburður</h2>
    <Field name="name" label="Heiti viðburðar" current={e.name} required max={100}/>
    <Field name="join_code" label="Aðgangskóði (valfrjálst)" current={e.join_code} max={80}/>
    <label className="admin-check"><input type="checkbox" name="simple_ballot" defaultChecked={e.simple_ballot}/>
      Einfalt atkvæðablað · þátttakendur velja úr opnum bjórum</label>
    <fieldset><legend className="font-bold">Einkunnaflokkar</legend>
      {e.categories.map(c=><div className="admin-inline" key={c.key}>
        <label className="admin-check"><input type="checkbox" name={'enabled-'+c.key} defaultChecked={c.enabled}/> Virkur</label>
        <Field name={c.key} label={c.emoji+' Heiti flokks'} current={c.label} required max={50}/>
      </div>)}
    </fieldset>
    <label className="admin-field">Bragðmerki (eitt á línu)<textarea className="field" rows={7} name="tags" defaultValue={e.tags.join('\n')}/></label>
    {saveButton}
  </form>;
}

export function BeerForm({beer,position,action,close}:{beer?:AdminBeer;position:number;action:FormAction;close():void}) {
  return <form className="panel admin-form" onSubmit={async event=>{
    const d=form(event);
    if(await action('admin_upsert_beer',{p_beer:{id:beer?.id,position:num(d,'position'),name:value(d,'name'),
      brewery:value(d,'brewery'),style:value(d,'style'),abv:num(d,'abv'),price_isk:num(d,'price_isk'),
      image_url:value(d,'image_url'),description:value(d,'description')}})) close();
  }}>
    <h2>{beer?'Breyta bjór':'Bæta við bjór'}</h2>
    <div className="admin-grid">
      <Field name="position" label="Númer" current={beer?.position??position} type="number" required/>
      <Field name="name" label="Heiti" current={beer?.name} required max={100}/>
      <Field name="brewery" label="Brugghús" current={beer?.brewery} max={100}/>
      <Field name="style" label="Stíll" current={beer?.style} max={100}/>
      <Field name="abv" label="Áfengisprósenta" current={beer?.abv} type="number"/>
      <Field name="price_isk" label="Verð (kr.)" current={beer?.price_isk} type="number"/>
    </div>
    <Field name="image_url" label="Slóð á mynd (HTTPS, valfrjálst)" current={beer?.image_url} type="url" max={1000}/>
    <label className="admin-field">Lýsing<textarea className="field" name="description" maxLength={500}
      rows={3} defaultValue={beer?.description??''}/></label>
    <div className="admin-inline">{saveButton}<button type="button" className="button secondary" onClick={close}>Hætta við</button></div>
  </form>;
}

const optionsForGroup=['1–2','2–3','3–4','4–5'];
export function QuestionForm({question,beers,action,close}:{question?:AdminQuestion;beers:AdminBeer[];action:FormAction;close():void}) {
  const [type,setType]=useState(question?.type??'multiple_choice');
  const [beer,setBeer]=useState(question?.beer_id??'');
  const [auto,setAuto]=useState(question?.auto_answer??'');
  return <form className="panel admin-form" onSubmit={async event=>{
    const d=form(event);
    const options=auto==='group_avg_bucket'?optionsForGroup:
      [0,1,2,3].map(i=>value(d,'option'+i)).filter(Boolean);
    const selected=value(d,'correct_bool');
    const option=num(d,'correct_option');
    const actual=option===null?null:option-1;
    if(await action('admin_upsert_question',{p_question:{
      id:question?.id,beer_id:beer||null,prompt:value(d,'prompt'),type,auto_answer:auto||null,
      options:type==='multiple_choice'?options:null,correct_option:auto?null:actual,
      correct_number:num(d,'correct_number'),tolerance_full:num(d,'tolerance_full'),tolerance_half:num(d,'tolerance_half'),
      correct_bool:selected===''?null:selected==='true',
    }})) close();
  }}>
    <h2>{question?'Breyta spurningu':'Bæta við spurningu'}</h2>
    <Field name="prompt" label="Spurning" current={question?.prompt} max={240} required/>
    <div className="admin-grid">
      <label className="admin-field">Bjór<select className="field" value={beer} onChange={e=>{setBeer(e.currentTarget.value);setAuto('');}}>
        <option value="">Almenn spurning</option>{beers.map(b=><option value={b.id} key={b.id}>{b.position} · {b.name}</option>)}
      </select></label>
      <label className="admin-field">Tegund<select className="field" value={type} onChange={e=>{setType(e.currentTarget.value as AdminQuestion['type']);setAuto('');}}>
        <option value="multiple_choice">Fjölval</option><option value="numeric">Tölugisk</option><option value="boolean">Já/nei</option>
      </select></label>
    </div>
    {!!beer&&type!=='numeric'&&<label className="admin-field">Sjálfvirkt svar<select className="field" value={auto}
      onChange={e=>setAuto(e.currentTarget.value as typeof auto)}>
      <option value="">Ekkert sjálfvirkt svar</option>
      {type==='multiple_choice'?<option value="group_avg_bucket">Heildarmeðaltal hópsins</option>:
        <option value="beats_previous">Ofar en bjórinn á undan</option>}
    </select></label>}
    {type==='multiple_choice' && (auto ? <p>Valmöguleikar: {optionsForGroup.join(' · ')}</p> : <>
      <div className="admin-grid">{[0,1,2,3].map(i=><Field key={i} name={'option'+i} label={'Svarmöguleiki '+(i+1)}
        current={question?.options?.[i]} required={i<2} max={100}/>)}</div>
      <label className="admin-field">Rétt svar<select className="field" name="correct_option"
        defaultValue={question?.correct_option==null?'':String(question.correct_option+1)}>
        <option value="">Ekkert rétt svar · skoðanaspurning</option>{[1,2,3,4].map(i=><option key={i} value={i}>Svarmöguleiki {i}</option>)}
      </select></label>
    </>)}
    {type==='boolean'&&!auto&&<label className="admin-field">Rétt svar<select className="field" name="correct_bool"
      defaultValue={question?.correct_bool==null?'':String(question.correct_bool)}>
      <option value="">Ekkert rétt svar · skoðanaspurning</option><option value="true">Já</option><option value="false">Nei</option>
    </select></label>}
    {type==='numeric'&&<div className="admin-grid">
      <Field name="correct_number" label="Rétt tala (valfrjálst)" current={question?.correct_number} type="number"/>
      <Field name="tolerance_full" label="Vikmörk fyrir 2 stig" current={question?.tolerance_full??0} type="number"/>
      <Field name="tolerance_half" label="Vikmörk fyrir 1 stig" current={question?.tolerance_half??0} type="number"/>
    </div>}
    <div className="admin-inline">{saveButton}<button type="button" className="button secondary" onClick={close}>Hætta við</button></div>
  </form>;
}

export function Empty({children}:{children?:ComponentChildren}) { return <p className="muted">{children||'Engin gögn enn ❄️'}</p>; }
