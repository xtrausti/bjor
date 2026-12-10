import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

class Element {
  children: (Element | string)[] = [];
  style: Record<string,string> = {};
  attrs: Record<string,string> = {};
  src = '';
  alt = '';
  className = '';
  offsetHeight = 0;
  offsetTop = 120;
  constructor(readonly tag:string) {}
  appendChild(child:Element|string) { this.children.push(child); }
  removeChild(child:Element|string) { this.children=this.children.filter(current=>current!==child); }
  setAttribute(key:string,value:string) { this.attrs[key]=value; }
  removeAttribute(key:string) { delete this.attrs[key]; }
  get firstChild(){return this.children[0];}
  get text():string{return this.children.map(child=>typeof child==='string'?child:child.text).join(' ');}
  find(tag:string):Element|undefined {
    if(this.tag===tag)return this;
    for(const child of this.children) {
      if(typeof child==='string')continue;
      const found=child.find(tag);
      if(found)return found;
    }
  }
}

function tv() {
  const elements={tv:new Element('main'),connection:new Element('p'),'join-url':new Element('p'),snow:new Element('div')};
  const headers:Record<string,string>={};
  const timers:{run:()=>void;delay:number}[]=[];
  let request:{end(status:number,body:object):void}|undefined;
  let path='';
  let method='';
  let resize = () => {};
  class FakeXHR {
    readyState=0;
    status=0;
    responseText='';
    onreadystatechange?:()=>void;
    constructor(){request=this;}
    open(verb:string,url:string){method=verb;path=url;}
    setRequestHeader(name:string,value:string){headers[name]=value;}
    send(){}
    end(status:number,body:object){this.status=status;this.readyState=4;this.responseText=JSON.stringify(body);this.onreadystatechange?.();}
  }
  const viewport = {clientWidth:1280,clientHeight:720};
  const document={getElementById:(id:keyof typeof elements)=>elements[id], documentElement:viewport,
    createElement:(tag:string)=>new Element(tag),createTextNode:(value:string)=>value};
  const url='https://xtrausti.github.io/bjor/';
  runInNewContext(readFileSync(new URL('../public/tv.js',import.meta.url),'utf8'),{
    document, XMLHttpRequest:FakeXHR, location:{search:'?snow=0',reload(){}},
    window:{ APP_CONFIG:{supabaseUrl:'https://project.supabase.co',supabaseAnonKey:'demo-public-key',publicBaseUrl:url},
      setTimeout(run:()=>void,delay:number){timers.push({run,delay});return timers.length;},clearTimeout(){},
      addEventListener(event:string,callback:()=>void){if(event==='resize')resize=callback;} },
  });
  return {elements,headers,timers,url,request:()=>request!,path,method,viewport,resize:()=>resize()};
}

describe('ES5 television screen',()=>{
  it('polls the exact public RPC and shows the participant QR path and URL',()=>{
    const {elements,headers,request,path,method,url,timers}=tv();
    expect(method).toBe('POST');
    expect(path).toBe('https://project.supabase.co/rest/v1/rpc/tv_get_display');
    expect(headers.Authorization).toBe('Bearer demo-public-key');
    expect(elements.snow.style.display).toBe('none');
    request().end(200,{mode:'welcome',version:'v1',data:{title:'Jólabjórsmakkið',people:[{name:'Helga',avatar:'stufur'}]}});
    expect(elements.tv.find('img')?.src).toBe('./qr.svg');
    expect(elements.tv.text).toContain(url);
    expect(elements.tv.text).toContain('Helga');
    expect(timers.some(t=>t.delay===2000)).toBe(true);
  });
  it('shows connection feedback and schedules a reload after repeated failures',()=>{
    const {elements,request,timers}=tv();
    for(let i=0;i<3;i++){
      request().end(503,{});
      if(i<2)timers.find(t=>t.delay===2000&&t.run)?.run();
    }
    expect(elements.connection.attrs).not.toHaveProperty('hidden');
    expect(timers.some(t=>t.delay===30000)).toBe(true);
  });
  it('renders the price comparison and keeps beers without a price question visible',()=>{
    const {elements,request}=tv();
    request().end(200,{mode:'tasting_results',version:'v2',data:{beers:[
      {name:'Vetraröl',image_url:'https://example.com/beer.jpg',stars:[{label:'Bragð',average:4.2}],
        has_price_question:true,guess_count:2,guess_average:499,correct_price:599,deviation:-16.7},
      {name:'Jólanótt',stars:[],has_price_question:false},
    ]}});
    expect(elements.tv.find('img')?.src).toBe('https://example.com/beer.jpg');
    expect(elements.tv.text).toContain('Meðalgisk (2) 499 kr. Rétt verð 599 kr. Frávik 16,7% undir');
    expect(elements.tv.text).toMatch(/Bragð [★\s]+4,2/);
    expect(elements.tv.text).toMatch(/Jólanótt\s+Engin verðspurning/);
  });
  it('shows five stars, fills fractions and gives matching best beers the category badge',()=>{
    const {elements,request}=tv();
    request().end(200,{mode:'tasting_results',version:'v3',data:{beers:[
      {name:'Fyrsti',stars:[{label:'Umbúðir',average:3},{label:'Bragð',average:3.31}]},
      {name:'Annar',stars:[{label:'Umbúðir',average:3},{label:'Bragð',average:3.34}]},
      {name:'Þriðji',stars:[{label:'Umbúðir',average:null},{label:'Bragð',average:null}]},
    ]}});
    const cards=elements.tv.find('div')?.children as Element[];
    expect(cards.map(card=>card.className)).toEqual(['result-card result-card-winner','result-card result-card-winner','result-card']);
    expect(cards[0].text).toContain('Bestu umbúðir');
    expect(cards[0].text).not.toContain('Besta bragðið');
    expect(cards[1].text).toContain('Bestu umbúðir Besta bragðið');
    const rows=(cards[0].find('dl')?.children as Element[]);
    const fills=(row:Element)=>(row.find('dd')?.children[0] as Element).children.map(star=>
      ((star as Element).children[1] as Element).style.width);
    expect(fills(rows[0])).toEqual(['100%','100%','100%','0%','0%']);
    expect(fills(rows[1])).toEqual(['100%','100%','100%','31%','0%']);
    expect(rows[0].text).toContain('3,0');
  });
  it('renders all eleven result cards at once and refits them after a resize',()=>{
    const {elements,request,timers,viewport,resize}=tv();
    const beers=Array.from({length:11},(_,i)=>({name:'Bjór '+(i+1),stars:[],has_price_question:false}));
    request().end(200,{mode:'tasting_results',version:'v4',data:{beers}});
    const holder=elements.tv.children[1] as Element;
    const wall=holder.children[0] as Element;
    expect(wall.children).toHaveLength(11);
    expect(wall.text).toContain('Bjór 11');
    expect(timers.some(timer=>timer.delay===12000)).toBe(false);
    const originalHeight=Number.parseInt(holder.style.height,10);
    viewport.clientHeight=540;
    resize();
    expect(Number.parseInt(holder.style.height,10)).toBeLessThan(originalHeight);
    expect(Number.parseInt(holder.style.height,10)).toBeLessThanOrEqual(540-holder.offsetTop);
    expect(wall.children).toHaveLength(11);
  });
});
