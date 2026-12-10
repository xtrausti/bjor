import { avatars } from './api';
import type { Beer, Category, Phase, Rating } from './api';
import { awards, beerResults, peopleLeaderboard, questionScores } from './scoring';
import type { Answer, Question } from './scoring';

export type AdminBeer = Beer & { price_isk: number | null; description: string | null };
export type AdminQuestion = Question & { beer_id: string | null; prompt: string; options: string[] | null;
  auto_answer: 'group_avg_bucket' | 'beats_previous' | null; is_open: boolean; position: number };
export type Person = {id:string;name:string;avatar:string;created_at:string;last_seen_at:string;is_test:boolean};
export type AdminRating = Rating & {id:string;participant_id:string;show_on_tv:boolean;hide_name_on_tv:boolean};
export type DisplayMode = 'welcome' | 'voting_status' | 'beer_result' | 'tasting_results' | 'leaderboard_beers' | 'award' |
  'leaderboard_people' | 'question_result' | 'message' | 'blank';
export type AdminState = {
  event: {id:string;name:string;join_code:string|null;phase:Phase;active_beer_id:string|null;
    categories:Category[];tags:string[];general_questions_open:boolean;simple_ballot?:boolean};
  beers:AdminBeer[]; questions:AdminQuestion[]; participants:Person[]; ratings:AdminRating[]; answers:Answer[];
  display: {mode:DisplayMode;payload:{step?:number;text?:string}};
};

export const numberText = (n:number|null|undefined) => n == null ? '—' : n.toLocaleString('is-IS',{maximumFractionDigits:2});
export const personIcon = (id:string) => avatars.find(avatar => avatar[0]===id)?.[2] ?? '🎅';
export const isComplete = (r:AdminRating, categories:Category[]) => {
  const active = categories.filter(c => c.enabled);
  return active.length > 0 && active.every(c => Number.isInteger(r.scores[c.key]));
};
export const voters = (state:AdminState, beerId:string) => new Set(
  state.ratings.filter(r => r.beer_id===beerId && isComplete(r,state.event.categories)).map(r => r.participant_id),
);
export const ranking = (s:AdminState) => peopleLeaderboard(s.participants.map(p => p.id),s.questions,s.answers);

function beerInfo(beer:AdminBeer) {
  return { name:beer.name, position:beer.position, brewery:beer.brewery, style:beer.style,
    abv:beer.abv, image_url:beer.image_url, description:beer.description };
}
const name = (s:AdminState,id:string) => s.participants.find(p=>p.id===id)?.name ?? 'Óþekktur þátttakandi';

export function beerPayload(s:AdminState,id:string) {
  const beer=s.beers.find(b=>b.id===id);
  const result=beerResults(s.beers,s.event.categories,s.ratings).find(b=>b.id===id);
  if (!beer || !result) return {};
  return { beer:beerInfo(beer), categories:s.event.categories.filter(c=>c.enabled)
    .map(c=>({label:c.emoji+' '+c.label, value:numberText(result.category_avg[c.key])})),
  tags:result.tags.slice(0,3).map(t=>t.tag),
  comments:s.ratings.filter(r=>r.beer_id===id&&r.show_on_tv&&r.comment)
    .map(r=>({text:r.comment,name:r.hide_name_on_tv?null:name(s,r.participant_id)})) };
}

export function beerBoard(s:AdminState,step:number) {
  const list=beerResults(s.beers,s.event.categories,s.ratings).filter(b=>b.score!==null)
    .map((b,i)=>({name:s.beers.find(item=>item.id===b.id)!.name,score:numberText(b.score),place:i+1}));
  const visible=Math.max(0,Math.min(step,list.length));
  return {rows:visible?list.slice(-visible).reverse():[],step:visible,total:list.length};
}

export function peopleBoard(s:AdminState) {
  return {rows:ranking(s).filter(person=>person.total>0).slice(0,10)
    .map(person=>({name:name(s,person.id),icon:personIcon(s.participants.find(p=>p.id===person.id)!.avatar),
      score:numberText(person.total)+' stig',place:person.rank}))};
}

export function questionPayload(s:AdminState,q:AdminQuestion) {
  const rows=s.answers.filter(a=>a.question_id===q.id);
  const match=(value:number|boolean)=>rows.filter(row=> row.option_index===value||row.bool_value===value||row.number_value===value).length;
  const guesses=[...new Set(rows.flatMap(a=>a.number_value==null?[]:[a.number_value]))].sort((a,b)=>a-b);
  const bucketSize=Math.max(1,Math.ceil(guesses.length/8));
  const distribution=[];
  for(let i=0;i<guesses.length;i+=bucketSize){
    const values=guesses.slice(i,i+bucketSize);
    distribution.push({label:values.length===1?numberText(values[0]):numberText(values[0])+'–'+numberText(values.at(-1)),
      count:values.reduce((sum,n)=>sum+match(n),0)});
  }
  const bars=q.type==='multiple_choice' ? (q.options??[]).map((label,i)=>({label,count:match(i)})) :
    q.type==='boolean' ? [{label:'Já',count:match(true)},{label:'Nei',count:match(false)}] :
    distribution;
  const closest=questionScores(q,rows).filter(a=>a.bonus).map(a=>name(s,a.participant_id));
  const correct=q.type==='multiple_choice' ? (q.correct_option==null?null:q.options?.[q.correct_option]) :
    q.type==='boolean' ? (q.correct_bool==null?null:q.correct_bool?'Já':'Nei') :
    q.correct_number==null?null:numberText(q.correct_number);
  return {question_id:q.id,title:q.prompt,bars,correct,closest};
}

export function awardPayloads(s:AdminState) {
  const a=awards(s.beers,s.event.categories,s.ratings,s.participants.map(p=>p.id),s.questions,s.answers);
  const beerNames=(ids:string[])=>ids.map(id=>s.beers.find(b=>b.id===id)!.name);
  const item=(id:string,icon:string,title:string,winners:string[])=>({id,icon,title,winners});
  const categoryTitles:Record<string,string>={look:'Fallegasti bjórinn',aroma:'Besta lyktin',taste:'Besta bragðið',
    finish:'Besta eftirbragðið',christmas:'Jólalegasti bjórinn',overall:'Besta heildareinkunnin'};
  return [
    item('beer','🏆','Jólabjór ársins',beerNames(a.beer_of_year)),
    ...s.event.categories.filter(c=>c.enabled).map(c=>item(c.key,c.emoji,categoryTitles[c.key]??c.label,beerNames(a.best_category[c.key]??[]))),
    item('controversial','🌶️','Umdeildasti bjórinn',beerNames(a.controversial)),
    item('quiz','🧠','Gáttaþefur ársins',a.quiz.map(id=>name(s,id))),
    item('whisperer','🎯','Bjórhvíslarinn',a.whisperer.map(id=>name(s,id))),
    item('maverick','🦄','Sérvitringurinn',a.maverick.map(id=>name(s,id))),
    item('generous','😇','Kertasníkir góðvildar',a.generous.map(id=>name(s,id))),
    item('harshest','😈','Harðasti dómarinn',a.harshest.map(id=>name(s,id))),
    ...beerResults(s.beers,s.event.categories,s.ratings).map(b=>item('tag-'+b.id,'🏷️',
      'Algengasta bragðmerkið · '+s.beers.find(beer=>beer.id===b.id)!.name,
      b.tags.filter(t=>t.count===b.tags[0]?.count).map(t=>t.tag))),
  ];
}

export function autoAnswers(s:AdminState,beerId:string) {
  const results=beerResults(s.beers,s.event.categories,s.ratings);
  const beer=results.find(b=>b.id===beerId);
  const previous=beer && s.beers.filter(b=>b.position<beer.position).at(-1);
  const previousResult=previous && results.find(b=>b.id===previous.id);
  return s.questions.filter(q=>q.beer_id===beerId && q.auto_answer!==null).map(q=>{
    const a=beer?.score, b=previousResult?.score;
    return {p_question_id:q.id,
      p_option:q.auto_answer==='group_avg_bucket'&&beer?.overall_avg!=null ?
        Math.min(3,Math.max(0,Math.floor(beer.overall_avg)-1)):null,
      p_bool:q.auto_answer==='beats_previous'&&a!=null&&b!=null ?
        a>b || (a===b && (beer?.overall_avg??0)>(previousResult?.overall_avg??0)):null};
  });
}
