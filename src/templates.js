'use strict';

function normalize(input) {
  const name = input.trim().replace(/^#/, '');
  if (!/^[\p{L}\p{M}\p{N}_-]+(?:\/[\p{L}\p{M}\p{N}_-]+)*$/u.test(name) ||
      /^\d+$/.test(name) || name.toLowerCase() === 'task') {
    throw Error('Enter a tag such as health or work/team. Use / between levels and no spaces.');
  }
  return name;
}

// The native New action reads positive rules, including those in OR groups.
function hasTag(filter, tag) {
  if (typeof filter === 'string') {
    return filter === 'file.hasTag("'+tag+'")' ||
      (/^file\.tags\.contains(All)?\("[^()]*"\)$/.test(filter) && filter.includes('"'+tag+'"'));
  }
  return Array.isArray(filter?.and) && filter.and.some(rule => hasTag(rule, tag));
}

function buildTasks(original, input, functions = new Set()) {
  const all = input === '*';
  const ns = all ? '*' : normalize(input);
  const doc = structuredClone(original);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Invalid base.');
  doc.views ??= [];
  doc.formulas ??= {};
  doc.properties ??= {};
  if (!Array.isArray(doc.views) || [doc.formulas,doc.properties].some(o=>typeof o!=='object'||Array.isArray(o))) {
    throw Error('Invalid base sections.');
  }
  const found=doc.views.find(v=>v.type==='table' && v.viewTemplate==='Tasks' && v.namespace===ns);
  if (found) return {existing:found.name};
  const names=new Set(doc.views.map(v=>v.name));
  let name=all?'All Tasks':'Tasks';
  if (names.has(name) && !all) name+=' · '+ns.replaceAll('/', ' · ');
  const stem=name;
  for(let n=2;names.has(name);n++) name=stem+' '+n;

  // Formula and display-name declarations are base-wide. Allocate an alias
  // if another view has already given a formula a different meaning.
  const formula=(preferred, expression)=>{
    let key=preferred;
    for(let n=2;Object.hasOwn(doc.formulas,key) && doc.formulas[key]!==expression;n++) key=preferred+n;
    doc.formulas[key]=expression;
    return 'formula.'+key;
  };
  const title=formula('TaskName',functions.has('TaskName')?'TaskName()':'file.asLink()');
  const rank=formula('Rank',functions.has('TaskPriority')?'TaskPriority()':'if(note["task/priority"].isType("number"), note["task/priority"], 0)');
  const plain=formula('Name',functions.has('Name')?'Name()':'file.basename');
  let duration;
  if(functions.has('TaskDuration')) duration=formula('Duration','TaskDuration()');
  else {
    const min=formula('TaskMinutes','if(duration.isType("number"), (duration * 60).round(9).ceil(), if(timeEstimate.isType("number"), timeEstimate.ceil(), null))');
    duration=formula('Duration',`if(${min} == null, "", if(${min} < 60, ${min}.toString() + "m", (${min} / 60).floor().toString() + "h" + if(${min} % 60 == 0, "", " " + (${min} % 60).toString() + "m")))`);
  }
  let category=ns+'/category';
  if(all) {
    const keys=formula('CategoryKeys','file.properties.keys().filter(value.endsWith("/category")).sort()');
    // Tag values include '#' in Bases. Preserve tag order for exact matches.
    const exact=formula('ExactCategory','file.tags.map(value.toString().slice(1) + "/category").filter(value != "task/category").map(file.properties[value]).filter(!value.isEmpty())[0]');
    const tagged=formula('TaggedCategory',`${keys}.filter(value != "task/category" && file.hasTag(value.slice(0, -9))).map(file.properties[value]).filter(!value.isEmpty())[0]`);
    category=formula('TaskCategory',`[${exact}, ${tagged}, note["task/category"], ${keys}.map(file.properties[value]).filter(!value.isEmpty())[0]].filter(!value.isEmpty())[0]`);
  }
  const catProp=all?category:'note.'+category;
  const catExpr=all?category:'note['+JSON.stringify(category)+']';
  const labels = {[title]:'Name',[catProp]:'Category','note.task/priority':'Priority',
    'note.status':'Status','note.due':'Due','note.completed':'Completed',[duration]:'Duration'};
  for(const [key,displayName] of Object.entries(labels)){
    if (!Object.hasOwn(doc.properties,key)) doc.properties[key]={displayName};
  }
  const and=[];
  for(const tag of all?['task']:['task',ns]){
    if(!hasTag(doc.filters,tag)) and.push('file.hasTag('+JSON.stringify(tag)+')');
  }
  and.push('file.hasProperty("completed")',
    'this.filterCategory.isEmpty() || this.filterCategory == "All" || '+catExpr+' == this.filterCategory',
    'this.filterStatus.isEmpty() || this.filterStatus == "All" || status == this.filterStatus',
    'if(this.filterPriority.isType("number"), '+rank+' >= this.filterPriority, true)',
    'this.hideCompleted != true || (status != "done" && completed.isEmpty())',
    {or:['file.hasProperty("duration")','!file.hasProperty("duration")']},
    {or:['note["task/priority"] == 0','note["task/priority"] != 0']});
  const view={
    type:'table', name, viewTemplate:'Tasks', namespace:ns, parameterProfile:'Tasks',
    ...(all?{categoryFormula:category}:{}),
    filters:{and},groupBy:{property:category,direction:'DESC'},
    order:[title,'task/priority','status',duration,'due','completed',category],
    sort:[{property:rank,direction:'DESC'},{property:plain,direction:'ASC'}],
    columnSize:{[title]:348,'note.task/priority':85,'note.status':106,[duration]:94,
      'note.due':144,'note.completed':120,[catProp]:169}
  };
  doc.views.push(view);
  return {doc,view};
}

function canonical(value) {
  return JSON.stringify(value, (k,v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]]));
  });
}

// Append only new YAML nodes. Check the complete parsed result before writing.
function applyTemplate(text, input, helpers, parse, dump) {
  const before = parse(text) ?? {};
  const built=buildTasks(before,input,helpers);
  if(built.existing) return {text,name:built.existing,created:false};
  const {doc,view}=built;
  const newline=text.includes('\r\n')?'\r\n':'\n';
  const lines=text.split(/\r?\n/);
  if(lines.at(-1)==='')lines.pop();
  for(const section of ['formulas','properties','views']) {
    const old=before[section];
    const additions=section==='views'?[view]:Object.fromEntries(Object.entries(doc[section]).filter(([k])=>!Object.hasOwn(old||{},k)));
    if(!Object.keys(additions).length) continue;
    const block=dump({[section]:additions}).trimEnd().split(/\r?\n/);
    const i=lines.findIndex(s=>s.startsWith(section+':'));
    if(i===-1) lines.push(...block);
    else if(!old||Object.keys(old).length===0){
      if(!/^\w+:\s*(\[\]|\{\})?\s*(#.*)?$/.test(lines[i]))throw Error('Unsupported empty section: '+section);
      const comment=lines[i].match(/\s+#.*/)?.[0];
      if(comment) block[0]+=comment;
      lines.splice(i,1,...block);
    }else{
      if(!/^\w+:\s*(#.*)?$/.test(lines[i]))throw Error('Use block YAML for '+section+' before adding a view.');
      const first=lines.slice(i+1).find(line=>!/^\s*(#.*)?$/.test(line));
      if(!first || !block[1])throw Error('Cannot determine indentation for '+section);
      const pad=first.match(/^ */)[0], amount=block[1].match(/^ */)[0].length;
      let end=i+1;
      while(end<lines.length && (/^\s|^#|^$/.test(lines[end]) || (section==='views' && /^- /.test(lines[end])))) end++;
      lines.splice(end,0,...block.slice(1).map(l=>pad+l.slice(amount)));
    }
  }
  const output=lines.join(newline)+newline;
  const after=parse(output);
  if(canonical(doc)!==canonical(after)) throw Error('Could not preserve the current base. File unchanged.');
  return {text:output,name:view.name,created:true};
}

module.exports={normalize,buildTasks,applyTemplate};
