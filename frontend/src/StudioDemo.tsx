import {useState} from 'react';
import {Boxes, ArrowUpRight, Download, Scan, X} from 'lucide-react';
import {StudioViewport,type InteractionMode} from './components/viewer/StudioViewport';
import type {LightingPreset,ViewportBg} from './store/useAppStore';
import type {Annotation} from './types/api';
import './studio-demo.css';

const models=['Turbine rotor','Planetary gearbox'];
const files=['./turbine.glb','./gearbox.glb'];
const readable=(s:string)=>s.replace(/_/g,' ');

export function StudioDemo(){
  const [index,choose]=useState(0);
  return <main className="mmDemo">
    <header><Boxes size={31}/><strong>MatterMind</strong><small>Reference studio</small>
      <a href="https://github.com/Tejas-Shivaji/MatterMind">Source <ArrowUpRight size={16}/></a></header>
    <div className="mmTitle">
      <div><small>Assembly 0{index+1} / 02</small><h1>{models[index]}</h1></div>
      <nav>{models.map((m,i)=><button key={m} aria-pressed={i===index} onClick={()=>choose(i)}>{m}</button>)}</nav>
    </div>
    <Inspection key={index} index={index}/>
    <footer>Generated reference models. Pins reset when you change models or refresh. Photo reconstruction and AI analysis require the local app.</footer>
  </main>
}

function Inspection({index}:{index:number}){
  const [light,lighting]=useState<LightingPreset>('studio');
  const [bg,background]=useState<ViewportBg>('slate_grid');
  const [wire,mesh]=useState(false);
  const [grid,lines]=useState(true);
  const [bounds,box]=useState(false);
  const [mode,tool]=useState<InteractionMode>('orbit');
  const [nodes,list]=useState<string[]>([]);
  const [part,highlight]=useState('');
  const [pins,update]=useState<Annotation[]>([]);
  const [active,select]=useState('');
  return <div className="mmLayout">
    <StudioViewport modelUrl={files[index]} lightingPreset={light} backgroundPreset={bg}
      wireframe={wire} showGrid={grid} showBoundingBox={bounds} interactionMode={mode}
      onChangeLighting={lighting} onChangeBackground={background} onToggleWireframe={()=>mesh(!wire)}
      onToggleGrid={()=>lines(!grid)} onToggleBoundingBox={()=>box(!bounds)} onChangeMode={tool}
      highlightedNode={part} onModelStatsLoaded={s=>list(s.nodeNames)}
      annotations={pins} selectedAnnotationId={active}
      onSelectAnnotation={p=>{select(p.id);highlight(p.component_node||'')}}
      onSurfacePickForAnnotation={pick=>{
        const id=crypto.randomUUID();
        const pin={...pick,id,label:readable(pick.component_node||'Surface point'),project_id:'demo',
          description:'Session pin',category:'note',created_at:new Date().toISOString()};
        update(old=>[...old,pin]);select(id);tool('orbit');
      }}/>
    <aside>
      <h2><Scan size={17}/> Components <span>{nodes.length}</span></h2>
      <p>Select a part to highlight it in the model.</p>
      {nodes.map((n,i)=><button key={n} aria-pressed={part===n} onClick={()=>highlight(n===part?'':n)}>
        <small>0{i+1}</small>{readable(n)}</button>)}
      {!!pins.length&&<><h2>Surface pins</h2>
        {pins.map(p=><div className="pinRow" key={p.id}><button aria-pressed={active===p.id} onClick={()=>{select(p.id);highlight(p.component_node||'')}}>{p.label}</button>
          <button aria-label="Remove pin" onClick={()=>update(pins.filter(v=>v.id!==p.id))}><X size={16}/></button></div>)}</>}
      <a href={files[index]} download><Download size={16}/>Download GLB</a>
    </aside>
  </div>
}

