const date='2026-10-13T10:00:00.000Z';
// A reading plan for tests/fixtures/library.mjs buildLibrary(): replayed as real save commands.
export const exportPlan={
  projects:[
    {id:'p1',name:'Exploration / 探索',question:'What triggers the next reading?',createdAt:date},
    {id:'p2',name:'Private other project',question:'Do not export',createdAt:date},
  ],
  documents:[
    {id:'d1',title:'Exploratory search with generative AI',authors:['Nakyung Kim','Yong Gu Ji'],year:'2026',citationLabel:'Kim & Ji (2026)',doi:'10.1016/j.ijhcs.2026.103771',url:'https://www.sciencedirect.com/science/article/pii/S1071581926000467',createdAt:date},
    {id:'d2',title:'Conceptualizing agent-human interactions during the conversational search process',authors:['Leif Azzopardi','Mateusz Dubiel','Martin Halvey','Jeffery Dalton'],year:'2018',citationLabel:'Azzopardi et al. (2018)',doi:'10.1145/3673791.3698406',url:'https://example.org/paper.pdf',createdAt:date},
    {id:'d3',title:'独立起点：概念与阅读',citationLabel:'Li et al. (2020)',doi:'',url:'https://example.org/independent',createdAt:date},
  ],
  concepts:[{id:'c1',name:'user-initiated behaviors',aliases:[]},{id:'c2',name:'system-initiated behaviors',aliases:[]},{id:'c3',name:'探索学习',aliases:[]}],
  entries:[
    {id:'r1',projectId:'p1',documentId:'d1',parentId:null,source:null,quote:'Reading starts here.',reason:'建立研究背景',question:'How does initiative work?',status:'open',conceptIds:['c3'],createdAt:date},
    {id:'r2',projectId:'p1',documentId:'d2',parentId:'r1',source:{url:'https://example.org/source.pdf',title:'Source PDF',quote:'Azzopardi et al. (2018) characterized user-initiated behaviors and system-initiated behaviors.',anchor:{exact:'Azzopardi et al. (2018)',prefix:'Before',suffix:'After',fragment:'#page=12'}},quote:'Azzopardi et al. (2018) characterized user-initiated behaviors and system-initiated behaviors.\nA second selected line.',reason:'Compare initiative',question:'What is the distinction?',status:'resolved',conceptIds:['c1','c2'],createdAt:date},
    {id:'r3',projectId:'p1',documentId:'d2',parentId:null,source:null,quote:'Same paper, different passage.',reason:'Revisit as a separate starting point',question:'Another question',status:'parked',conceptIds:['c1'],createdAt:date},
    {id:'r4',projectId:'p1',documentId:'d3',parentId:null,source:null,quote:'中文原句。',reason:'独立分支',question:'',status:'open',conceptIds:[],createdAt:date},
    {id:'r5',projectId:'p2',documentId:'d1',parentId:null,source:null,quote:'SECRET OTHER PROJECT',reason:'PRIVATE NOTE',question:'',status:'open',conceptIds:[],createdAt:date},
  ],
};
