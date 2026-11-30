const links=window.PROJECT_LINKS||{};
[['paperLink','paper'],['codeLink','code'],['dataLink','data']].forEach(([id,key])=>{const el=document.getElementById(id);if(el&&links[key]){el.href=links[key];el.classList.remove('disabled');el.removeAttribute('aria-disabled');el.querySelector('span')?.remove();el.target='_blank';el.rel='noopener'}});

const siteNavWrap=document.querySelector('.site-nav-wrap');
if(siteNavWrap){
  const updateNavBackground=()=>siteNavWrap.classList.toggle('is-scrolled',window.scrollY>12);
  updateNavBackground();
  window.addEventListener('scroll',updateNavBackground,{passive:true});
}

const galleryImage=document.getElementById('galleryImage');
const galleryCaption=document.getElementById('galleryCaption');
document.querySelectorAll('.tab').forEach(btn=>btn.addEventListener('click',()=>{
  document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
  btn.classList.add('active');
  if(galleryImage&&btn.dataset.img)galleryImage.src=btn.dataset.img;
  if(galleryCaption&&btn.dataset.caption)galleryCaption.textContent=btn.dataset.caption;
}));

const leaderboardMetrics=[
  {index:2,csv:'SIGLIP-2',label:'SigLIP-2',direction:'desc'},
  {index:3,csv:'DINOv2',label:'DINOv2',direction:'desc'},
  {index:4,csv:'DINOv3',label:'DINOv3',direction:'desc'},
  {index:5,csv:'Chamfer (×10⁻²)',label:'Chamfer (×10⁻²)',direction:'asc'},
  {index:6,csv:'UNI3D',label:'Uni3D',direction:'desc'},
  {index:7,csv:'UNI3D I-3D',label:'Uni3D I-3D',direction:'desc'},
  {index:8,csv:'Betti Norm. L1',label:'Betti L1',direction:'asc'}
];

function parseCsv(csvText){
  const records=[];
  let record=[];
  let field='';
  let insideQuotes=false;
  const normalizedText=csvText.replace(/^\uFEFF/,'');

  for(let charIndex=0;charIndex<normalizedText.length;charIndex+=1){
    const character=normalizedText[charIndex];
    if(character==='"'){
      if(insideQuotes&&normalizedText[charIndex+1]==='"'){
        field+='"';
        charIndex+=1;
      }else{
        insideQuotes=!insideQuotes;
      }
    }else if(character===','&&!insideQuotes){
      record.push(field);
      field='';
    }else if((character==='\n'||character==='\r')&&!insideQuotes){
      if(character==='\r'&&normalizedText[charIndex+1]==='\n')charIndex+=1;
      record.push(field);
      if(record.some(value=>value.trim()!==''))records.push(record);
      record=[];
      field='';
    }else{
      field+=character;
    }
  }

  if(insideQuotes)throw new Error('The results CSV contains an unclosed quote.');
  if(field!==''||record.length){
    record.push(field);
    if(record.some(value=>value.trim()!==''))records.push(record);
  }
  if(records.length<2)throw new Error('The results CSV has no data rows.');

  const headers=records.shift().map(header=>header.trim());
  const expectedHeaders=['Harness','Agent',...leaderboardMetrics.map(metric=>metric.csv)];
  const columnIndexes=expectedHeaders.map(header=>headers.indexOf(header));
  const missingHeaders=expectedHeaders.filter((header,index)=>columnIndexes[index]===-1);
  if(missingHeaders.length)throw new Error(`Missing CSV columns: ${missingHeaders.join(', ')}`);

  return records.map((csvRecord,rowIndex)=>{
    const harness=csvRecord[columnIndexes[0]]?.trim();
    const agent=csvRecord[columnIndexes[1]]?.trim();
    const rawValues=columnIndexes.slice(2).map(columnIndex=>csvRecord[columnIndex]?.trim()??'');
    const values=rawValues.map(value=>Number(value));
    if(!harness||!agent||rawValues.some(value=>value==='')||values.some(value=>!Number.isFinite(value))){
      throw new Error(`Invalid value in results CSV row ${rowIndex+2}.`);
    }
    return [harness,agent,...values];
  });
}

async function fetchMainResults(mainResultsUrl){
  const url=new URL(mainResultsUrl,document.baseURI);
  url.searchParams.set('updated',Date.now().toString());
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw new Error(`Results request failed (${response.status}).`);
  return {
    rows:parseCsv(await response.text()),
    lastModified:response.headers.get('last-modified')
  };
}

function formatMetric(value){return value.toFixed(3)}

function updateResultSummary(rows){
  const harnessCount=document.getElementById('harnessCount');
  const bestFullUni3D=document.getElementById('bestFullUni3D');
  if(harnessCount)harnessCount.textContent=String(new Set(rows.map(row=>row[0])).size);
  const fullScores=rows.filter(row=>row[0]==='Full 3D Interaction').map(row=>row[6]);
  if(bestFullUni3D&&fullScores.length)bestFullUni3D.textContent=formatMetric(Math.max(...fullScores));
}

function readBundledResults(body){
  let harness;
  return Array.from(body.rows).flatMap(row=>{
    if(row.classList.contains('setting-row')){
      harness=row.cells[0].textContent.trim();
      return [];
    }
    const [agent,...metrics]=Array.from(row.cells,cell=>cell.textContent.trim());
    return [[harness,agent,...metrics.map(Number)]];
  });
}

function initLeaderboard(card){
  const table=card.querySelector('.leaderboard-table');
  const taskSelect=card.querySelector('.leaderboard-task');
  const downloadLink=card.querySelector('.leaderboard-data-link');
  const harnessSelect=card.querySelector('.leaderboard-harness');
  const metricSelect=card.querySelector('.leaderboard-metric');
  const status=card.querySelector('.leaderboard-status');
  const characterFallback=document.getElementById('character-results-fallback').content.querySelector('tbody');
  const datasets={
    object:{rows:readBundledResults(table.tBodies[0])},
    character:{rows:readBundledResults(characterFallback)}
  };
  let rows;
  let selectedHarness='Full 3D Interaction';
  let selectedMetricIndex=6;

  leaderboardMetrics.forEach(metric=>{
    const option=document.createElement('option');
    option.value=String(metric.index);
    option.textContent=`${metric.label} ${metric.direction==='desc'?'↑':'↓'}`;
    metricSelect.appendChild(option);
  });
  metricSelect.value=String(selectedMetricIndex);

  function populateHarnesses(){
    const harnesses=[...new Set(rows.map(row=>row[0]))];
    if(!harnesses.includes(selectedHarness))selectedHarness=harnesses[0]||'';
    harnessSelect.replaceChildren(...harnesses.map(harness=>{
      const option=document.createElement('option');
      option.value=harness;
      option.textContent=harness;
      return option;
    }));
    harnessSelect.value=selectedHarness;
  }

  function render(){
    const metric=leaderboardMetrics.find(candidate=>candidate.index===selectedMetricIndex)||leaderboardMetrics[4];
    const harnessRows=rows.filter(row=>row[0]===selectedHarness);
    const sortedRows=[...harnessRows].sort((firstRow,secondRow)=>{
      const difference=metric.direction==='desc'
        ? secondRow[metric.index]-firstRow[metric.index]
        : firstRow[metric.index]-secondRow[metric.index];
      return difference||firstRow[1].localeCompare(secondRow[1]);
    });
    const bestValues=new Map(leaderboardMetrics.map(candidate=>{
      const values=harnessRows.map(row=>row[candidate.index]);
      return [candidate.index,candidate.direction==='desc'?Math.max(...values):Math.min(...values)];
    }));

    const headerRow=document.createElement('tr');
    const rankHeader=document.createElement('th');
    rankHeader.scope='col';
    rankHeader.textContent='Rank';
    headerRow.appendChild(rankHeader);
    const agentHeader=document.createElement('th');
    agentHeader.scope='col';
    agentHeader.textContent='Agent';
    headerRow.appendChild(agentHeader);
    leaderboardMetrics.forEach(candidate=>{
      const header=document.createElement('th');
      header.scope='col';
      if(candidate.index===selectedMetricIndex){
        header.classList.add('is-ranking-metric');
        header.setAttribute('aria-sort',candidate.direction==='desc'?'descending':'ascending');
      }
      const button=document.createElement('button');
      button.type='button';
      button.className='leaderboard-sort';
      button.textContent=`${candidate.label} ${candidate.direction==='desc'?'↑':'↓'}`;
      button.setAttribute('aria-label',`Rank by ${candidate.label}`);
      button.addEventListener('click',()=>{
        selectedMetricIndex=candidate.index;
        metricSelect.value=String(candidate.index);
        render();
      });
      header.appendChild(button);
      headerRow.appendChild(header);
    });

    const tableHead=document.createElement('thead');
    tableHead.appendChild(headerRow);
    const tableBody=document.createElement('tbody');
    let previousScore;
    let displayedRank=0;
    sortedRows.forEach((row,rowIndex)=>{
      if(rowIndex===0||row[selectedMetricIndex]!==previousScore)displayedRank=rowIndex+1;
      previousScore=row[selectedMetricIndex];
      const tableRow=document.createElement('tr');
      if(displayedRank<=3)tableRow.classList.add(`rank-${displayedRank}`);

      const rankCell=document.createElement('td');
      rankCell.className='leaderboard-rank';
      const rankBadge=document.createElement('span');
      rankBadge.textContent=String(displayedRank);
      rankBadge.setAttribute('aria-label',`Rank ${displayedRank}`);
      rankCell.appendChild(rankBadge);
      tableRow.appendChild(rankCell);

      const agentCell=document.createElement('th');
      agentCell.scope='row';
      agentCell.textContent=row[1];
      tableRow.appendChild(agentCell);

      leaderboardMetrics.forEach(candidate=>{
        const valueCell=document.createElement('td');
        if(candidate.index===selectedMetricIndex)valueCell.classList.add('is-ranking-metric');
        const formattedValue=formatMetric(row[candidate.index]);
        if(row[candidate.index]===bestValues.get(candidate.index)){
          const bestValue=document.createElement('strong');
          bestValue.textContent=formattedValue;
          bestValue.title=`Best ${candidate.label} in ${selectedHarness}`;
          valueCell.appendChild(bestValue);
        }else{
          valueCell.textContent=formattedValue;
        }
        tableRow.appendChild(valueCell);
      });
      tableBody.appendChild(tableRow);
    });

    if(!sortedRows.length){
      const emptyRow=document.createElement('tr');
      const emptyCell=document.createElement('td');
      emptyCell.colSpan=leaderboardMetrics.length+2;
      emptyCell.className='leaderboard-empty';
      emptyCell.textContent='No results are available for this harness.';
      emptyRow.appendChild(emptyCell);
      tableBody.appendChild(emptyRow);
    }
    table.classList.add('is-ready');
    table.replaceChildren(tableHead,tableBody);
  }

  harnessSelect.addEventListener('change',()=>{selectedHarness=harnessSelect.value;render()});
  metricSelect.addEventListener('change',()=>{selectedMetricIndex=Number(metricSelect.value);render()});
  function showTask(){
    const dataset=datasets[taskSelect.value];
    rows=dataset.rows;
    downloadLink.href=taskSelect.selectedOptions[0].dataset.resultsUrl;
    status.textContent=dataset.message||'Loading latest results…';
    status.classList.toggle('is-error',Boolean(dataset.error));
    populateHarnesses();
    render();
  }

  taskSelect.addEventListener('change',showTask);
  showTask();

  const chartTaskSelect=document.getElementById('uni3dTask');
  function showChartTask(){
    const task=chartTaskSelect.value;
    initUni3DHarnessChart(datasets[task].rows,task,chartTaskSelect.selectedOptions[0].textContent);
  }

  chartTaskSelect.addEventListener('change',showChartTask);
  updateResultSummary(datasets.object.rows);
  showChartTask();
  Array.from(taskSelect.options).forEach(async option=>{
    const dataset=datasets[option.value];
    try{
      const {rows:updatedRows,lastModified}=await fetchMainResults(option.dataset.resultsUrl);
      dataset.rows=updatedRows;
      const modifiedDate=lastModified?new Date(lastModified):null;
      const dateLabel=modifiedDate&&!Number.isNaN(modifiedDate.getTime())
        ?` · updated ${modifiedDate.toLocaleDateString()}`
        :'';
      dataset.message=`${updatedRows.length} entries loaded${dateLabel}`;
      if(option.value==='object')updateResultSummary(updatedRows);
      if(chartTaskSelect.value===option.value)showChartTask();
    }catch(error){
      console.warn('Could not refresh leaderboard data.',error);
      dataset.error=true;
      dataset.message='Could not load the latest CSV; using bundled results.';
    }
    if(taskSelect.value===option.value)showTask();
  });
}

const interactionCostTask=document.getElementById('interactionCostTask');
if(interactionCostTask){
  const card=document.getElementById('interaction-cost-card');
  const table=card.querySelector('.efficiency-results-table');
  const objectRows=table.tBodies[0];
  const characterRows=document.getElementById('character-interaction-cost')
    .content.querySelector('tbody').cloneNode(true);
  interactionCostTask.addEventListener('change',()=>{
    const isCharacter=interactionCostTask.value==='character';
    table.tBodies[0].replaceWith(isCharacter?characterRows:objectRows);
    card.classList.toggle('is-character-task',isCharacter);
  });
}

const copyBib=document.getElementById('copyBib');
const bibtexText=document.getElementById('bibtexText');
if(copyBib&&!bibtexText){
  copyBib.remove();
}else if(copyBib&&bibtexText){
  copyBib.addEventListener('click',async()=>{
    try{
      await navigator.clipboard.writeText(bibtexText.innerText);
      copyBib.textContent='Copied';
      setTimeout(()=>copyBib.textContent='Copy',1200);
    }catch(e){}
  });
}

function initUni3DHarnessChart(rows,task,taskLabel){
  const root=document.getElementById('uni3dHarnessChart');
  const svg=document.getElementById('uni3dSvg');
  const legend=document.getElementById('uni3dSettingLegend');
  const agentFilter=document.getElementById('uni3dAgentFilter');
  const tooltip=document.getElementById('uni3dTooltip');
  const resetBtn=document.getElementById('uni3dReset');
  if(!root||!svg||!legend||!agentFilter||!tooltip)return;

  svg.replaceChildren();
  legend.replaceChildren();
  agentFilter.replaceChildren();
  tooltip.hidden=true;

  const NS='http://www.w3.org/2000/svg';
  const settings=[
    {name:'Multi-view',color:'#1f77b4',shape:'circle'},
    {name:'Active Visual',color:'#ff7f0e',shape:'square'},
    {name:'Full 3D Interaction',color:'#2ca02c',shape:'triangle'}
  ];
  const agents=[...new Set(rows.map(row=>row[1]))];
  const baselines=new Map(rows.filter(row=>row[0]==='Single-view').map(row=>[row[1],row[6]]));
  const data=rows.flatMap(([setting,agent,,,,,score])=>{
    const baseline=baselines.get(agent);
    if(!settings.some(item=>item.name===setting)||!(baseline>0))return [];
    return [{setting,agent,x:score,y:(score-baseline)/baseline*100,baseline}];
  });
  const W=960,H=560,m={l:76,r:10,t:8,b:60},plotW=W-m.l-m.r,plotH=H-m.t-m.b;
  const isCharacter=task==='character';
  const xMin=isCharacter?.84:.41,xMax=1.0;
  const yMin=isCharacter?-2:-14.5,yMax=isCharacter?14:45;
  const sx=x=>m.l+(x-xMin)/(xMax-xMin)*plotW;
  const sy=y=>m.t+(yMax-y)/(yMax-yMin)*plotH;
  const xTicks=isCharacter?[.85,.88,.91,.94,.97,1]:[.5,.6,.7,.8,.9,1];
  const yTicks=isCharacter?[0,2,4,6,8,10,12,14]:[-10,0,10,20,30,40];
  const activeSettings=new Set(settings.map(s=>s.name));
  let selectedAgent=null;
  let hoveredAgent=null;

  const labelOffsets={
    'Multi-view|Fable 5':[8,-8],'Multi-view|Opus 5':[-58,13],'Multi-view|GPT-5.6 Sol':[-80,0],
    'Multi-view|Kimi K3':[-55,-8],'Multi-view|Qwen 3.8 Max':[8,8],'Multi-view|Gemini 3.1 Pro':[8,16],
    'Multi-view|MiniMax M3':[10,-12],
    'Multi-view|GPT-6 Astra':[10,13],
    'Active Visual|Fable 5':[10,2],'Active Visual|Opus 5':[-52,-6],'Active Visual|GPT-5.6 Sol':[-84,5],
    'Active Visual|Kimi K3':[-60,4],'Active Visual|Qwen 3.8 Max':[9,3],'Active Visual|Gemini 3.1 Pro':[-92,-10],
    'Active Visual|MiniMax M3':[10,-10],
    'Active Visual|GPT-6 Astra':[9,14],
    'Full 3D Interaction|Fable 5':[10,2],'Full 3D Interaction|Opus 5':[6,-8],'Full 3D Interaction|GPT-5.6 Sol':[10,3],
    'Full 3D Interaction|GPT-6 Astra':[-91,12],
    'Full 3D Interaction|Kimi K3':[-55,-6],'Full 3D Interaction|Qwen 3.8 Max':[10,4],'Full 3D Interaction|Gemini 3.1 Pro':[10,7],
    'Full 3D Interaction|MiniMax M3':[10,-10]
  };

  function el(name,attrs={},text=''){
    const node=document.createElementNS(NS,name);
    Object.entries(attrs).forEach(([k,v])=>node.setAttribute(k,String(v)));
    if(text)node.textContent=text;
    return node;
  }
  function add(parent,node){parent.appendChild(node);return node}
  function settingMeta(name){return settings.find(s=>s.name===name)}
  function formatPct(v){return `${v>=0?'+':''}${v.toFixed(1)}%`}

  // Plot background + grid.
  add(svg,el('title',{id:'uni3dChartTitle'},`${taskLabel} Uni3D performance across harness settings`));
  add(svg,el('desc',{id:'uni3dChartDesc'},'Absolute Uni3D score and relative improvement over Single-view. Settings can be toggled and agents can be highlighted.'));
  const grid=add(svg,el('g',{'aria-hidden':'true'}));
  xTicks.forEach(t=>{
    const x=sx(t); add(grid,el('line',{x1:x,y1:m.t,x2:x,y2:H-m.b,class:'uni3d-grid'}));
    add(grid,el('line',{x1:x,y1:H-m.b,x2:x,y2:H-m.b+5,class:'uni3d-axis'}));
    add(grid,el('text',{x,y:H-m.b+24,'text-anchor':'middle',class:'uni3d-tick'},t.toFixed(isCharacter?2:1)));
  });
  yTicks.forEach(t=>{
    const y=sy(t); add(grid,el('line',{x1:m.l,y1:y,x2:W-m.r,y2:y,class:t===0?'uni3d-zero':'uni3d-grid'}));
    add(grid,el('line',{x1:m.l-5,y1:y,x2:m.l,y2:y,class:'uni3d-axis'}));
    add(grid,el('text',{x:m.l-10,y:y+5,'text-anchor':'end',class:'uni3d-tick'},String(t)));
  });
  add(grid,el('line',{x1:m.l,y1:m.t,x2:m.l,y2:H-m.b,class:'uni3d-axis'}));
  add(grid,el('line',{x1:m.l,y1:H-m.b,x2:W-m.r,y2:H-m.b,class:'uni3d-axis'}));
  add(grid,el('text',{x:m.l+plotW/2,y:H-12,'text-anchor':'middle',class:'uni3d-axis-label'},'Absolute UNI3D ↑'));
  const yLabel=add(grid,el('text',{x:18,y:m.t+plotH/2,'text-anchor':'middle',class:'uni3d-axis-label'},'Relative Improvement over Single-view (%)'));
  yLabel.setAttribute('transform',`rotate(-90 18 ${m.t+plotH/2})`);

  const marksLayer=add(svg,el('g',{class:'uni3d-marks'}));
  const markNodes=[];
  data.forEach(d=>{
    const meta=settingMeta(d.setting),x=sx(d.x),y=sy(d.y);
    const g=add(marksLayer,el('g',{class:'uni3d-mark',tabindex:'0',role:'button','aria-label':`${d.agent}, ${d.setting}: Uni3D ${d.x.toFixed(3)}, ${formatPct(d.y)} over Single-view`,'data-setting':d.setting,'data-agent':d.agent}));
    let symbol;
    if(meta.shape==='circle')symbol=el('circle',{cx:x,cy:y,r:5.4,fill:meta.color,class:'point-symbol'});
    if(meta.shape==='square')symbol=el('rect',{x:x-5.3,y:y-5.3,width:10.6,height:10.6,rx:.5,fill:meta.color,class:'point-symbol'});
    if(meta.shape==='triangle')symbol=el('path',{d:`M ${x} ${y-6.2} L ${x-5.8} ${y+5.1} L ${x+5.8} ${y+5.1} Z`,fill:meta.color,class:'point-symbol'});
    add(g,symbol);
    const [dx,dy]=labelOffsets[`${d.setting}|${d.agent}`]||[8,-8];
    const label=add(g,el('text',{x:x+dx,y:y+dy,class:'uni3d-label'},d.agent));
    const hit=add(g,el('circle',{cx:x,cy:y,r:14,fill:'transparent','pointer-events':'all'}));
    const show=(event)=>{hoveredAgent=d.agent;updateFocus();showTooltip(event,d)};
    const hide=()=>{hoveredAgent=null;updateFocus();hideTooltip()};
    hit.addEventListener('pointerenter',show); hit.addEventListener('pointermove',e=>positionTooltip(e)); hit.addEventListener('pointerleave',hide);
    hit.addEventListener('click',e=>{e.stopPropagation();selectedAgent=selectedAgent===d.agent?null:d.agent;updateFocus();showTooltip(e,d)});
    g.addEventListener('focus',()=>{hoveredAgent=d.agent;updateFocus()});
    g.addEventListener('blur',()=>{hoveredAgent=null;updateFocus();hideTooltip()});
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectedAgent=selectedAgent===d.agent?null:d.agent;updateFocus();}});
    markNodes.push({g,d,x,y,symbol,label});
  });

  if(isCharacter){
    const occupied=markNodes.map(({symbol})=>symbol.getBBox());
    const clearance=5;
    const overlaps=(a,b)=>a.x<b.x+b.width+clearance&&a.x+a.width+clearance>b.x
      &&a.y<b.y+b.height+clearance&&a.y+a.height+clearance>b.y;

    markNodes.forEach(({x,y,label})=>{
      const box=label.getBBox();
      const offsetX=box.x-Number(label.getAttribute('x'));
      const offsetY=box.y-Number(label.getAttribute('y'));
      for(const gap of [10,16,24,36,52]){
        const right=x+gap,left=x-gap-box.width,center=x-box.width/2;
        const above=y-gap-box.height,below=y+gap,middle=y-box.height/2;
        const candidates=[
          [right,middle],[left,middle],[center,above],[center,below],
          [right,above],[left,above],[right,below],[left,below]
        ];
        const position=candidates.map(([x,y])=>({x,y,width:box.width,height:box.height})).find(candidate=>
          candidate.x>=m.l&&candidate.x+candidate.width<=W-m.r&&
          candidate.y>=m.t&&candidate.y+candidate.height<=H-m.b&&
          !occupied.some(other=>overlaps(candidate,other))
        );
        if(position){
          label.setAttribute('x',position.x-offsetX);
          label.setAttribute('y',position.y-offsetY);
          occupied.push(position);
          break;
        }
      }
    });
  }

  settings.forEach(meta=>{
    const btn=document.createElement('button');
    btn.type='button'; btn.className='uni3d-setting-btn'; btn.dataset.setting=meta.name; btn.setAttribute('aria-pressed','true');
    const marker=document.createElement('span'); marker.className=`uni3d-setting-marker ${meta.shape}`; marker.style.color=meta.color; if(meta.shape!=='triangle')marker.style.background=meta.color;
    const label=document.createElement('span'); label.textContent=meta.name;
    btn.append(marker,label); legend.appendChild(btn);
    btn.addEventListener('click',()=>{
      if(activeSettings.has(meta.name)&&activeSettings.size===1)return;
      activeSettings.has(meta.name)?activeSettings.delete(meta.name):activeSettings.add(meta.name);
      btn.setAttribute('aria-pressed',String(activeSettings.has(meta.name))); updateFocus(); hideTooltip();
    });
  });

  agents.forEach(agent=>{
    const btn=document.createElement('button'); btn.type='button'; btn.className='uni3d-agent-btn'; btn.textContent=agent; btn.dataset.agent=agent; btn.setAttribute('aria-pressed','false'); agentFilter.appendChild(btn);
    btn.addEventListener('pointerenter',()=>{hoveredAgent=agent;updateFocus()});
    btn.addEventListener('pointerleave',()=>{hoveredAgent=null;updateFocus()});
    btn.addEventListener('focus',()=>{hoveredAgent=agent;updateFocus()});
    btn.addEventListener('blur',()=>{hoveredAgent=null;updateFocus()});
    btn.addEventListener('click',()=>{selectedAgent=selectedAgent===agent?null:agent;updateFocus();});
  });

  function updateFocus(){
    const focusAgent=hoveredAgent||selectedAgent;
    markNodes.forEach(({g,d})=>{
      const visible=activeSettings.has(d.setting);
      g.classList.toggle('is-hidden',!visible);
      g.classList.toggle('is-dimmed',visible&&Boolean(focusAgent)&&d.agent!==focusAgent);
      g.classList.toggle('is-focused',visible&&Boolean(focusAgent)&&d.agent===focusAgent);
    });
    agentFilter.querySelectorAll('.uni3d-agent-btn').forEach(btn=>{
      const active=btn.dataset.agent===selectedAgent;
      const dim=Boolean(focusAgent)&&btn.dataset.agent!==focusAgent;
      btn.setAttribute('aria-pressed',String(active)); btn.classList.toggle('is-dimmed',dim);
    });
  }

  function showTooltip(event,d){
    tooltip.innerHTML=`<b>${d.agent}</b><br><span class="tooltip-setting">${d.setting}</span><br><span class="tooltip-value">Uni3D: <b>${d.x.toFixed(3)}</b> · Single-view: ${d.baseline.toFixed(3)}<br>Improvement: <b>${formatPct(d.y)}</b></span>`;
    tooltip.hidden=false; positionTooltip(event);
  }
  function positionTooltip(event){
    if(tooltip.hidden||!event||typeof event.clientX!=='number')return;
    const r=root.getBoundingClientRect(); let left=event.clientX-r.left+12,top=event.clientY-r.top+12;
    const maxLeft=Math.max(4,r.width-tooltip.offsetWidth-4); left=Math.min(Math.max(4,left),maxLeft);
    if(top+tooltip.offsetHeight>root.clientHeight)top=Math.max(4,event.clientY-r.top-tooltip.offsetHeight-12);
    tooltip.style.left=`${left}px`; tooltip.style.top=`${top}px`;
  }
  function hideTooltip(){tooltip.hidden=true}

  if(resetBtn)resetBtn.onclick=()=>{
    settings.forEach(s=>activeSettings.add(s.name));
    legend.querySelectorAll('.uni3d-setting-btn').forEach(b=>b.setAttribute('aria-pressed','true'));
    selectedAgent=null; hoveredAgent=null; hideTooltip(); updateFocus();
  };
  root.onpointerleave=()=>{if(hoveredAgent){hoveredAgent=null;updateFocus()} hideTooltip()};
  updateFocus();
}

const leaderboardCard=document.getElementById('leaderboard');
if(leaderboardCard)initLeaderboard(leaderboardCard);
