const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\s+/gu,' ').trim():'';
const normal=value=>clean(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[‐‑–—]/g,'-').replace(/\s+/gu,' ');
const heading=/^(?:(?:\d+(?:\.\d+)*|[IVX]+)[.\s]+)?(?:references|bibliography|literature cited|works cited|参考文献)\s*[:.]?$/iu;
const stopHeading=/^(?:(?:\d+(?:\.\d+)*|[IVX]+)[.\s]+)?(?:appendix(?:\s+[A-Z\d])?|appendices|supplementary (?:material|information)|author biographies|biographical notes)\s*[:.]?$/iu;
const datePattern=/\(((?:18|19|20)\d{2})([a-z])?\)\s*\.?/i;
const numericStart=/^\s*(?:\[(\d{1,4})\]|(\d{1,4})[.)])(?:\s+|$)/u;
const personalStart=/^[\p{L}][\p{L}\p{M}’'.-]*(?:\s+[\p{L}][\p{L}\p{M}’'.-]*){0,4}\s*,?\s+[\p{L}]\./u;
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

function parseAuthors(prefix){
  const value=clean(prefix).replace(/\((?:eds?|editors?)\.?\)/gi,'').trim();
  const pattern=/([\p{L}][\p{L}\p{M}’'.-]*(?:\s+[\p{L}][\p{L}\p{M}’'.-]*){0,4})\s*,?\s+((?:[\p{L}]\.\s*){1,6}|[\p{L}](?=\s*[,;&]|$))/gu;
  const authors=[],families=[];let tail='',last=0;
  for(const match of value.matchAll(pattern)){
    tail+=value.slice(last,match.index);last=match.index+match[0].length;
    const surname=match[1].replace(/^[,;\s]+|[.\s]+$/g,'');
    if(!surname||/\b(?:and|et al)\b/i.test(surname))return null;
    authors.push(`${surname}, ${match[2].trim()}`);families.push(normal(surname));
  }
  tail+=value.slice(last);
  if(!authors.length||authors.length>200||tail.replace(/\band\b/gi,'').replace(/[\s,;&]+/g,''))return null;
  return {authors,families};
}
function apaHead(text){
  const found=datePattern.exec(text);
  if(!found||found.index>1200)return null;
  const prefix=text.slice(0,found.index).replace(numericStart,'');
  const names=parseAuthors(prefix);
  return names?{...names,year:found[1],suffix:(found[2]||'').toLowerCase(),end:found.index+found[0].length}:null;
}
function referenceHead(text){
  const apa=apaHead(text);if(apa)return apa;
  const found=/(?:^|\s)((?:18|19|20)\d{2})([a-z])?\.\s+/i.exec(text);
  if(!found||found.index>2000)return null;
  const prefix=text.slice(0,found.index).replace(numericStart,'').replace(/[.\s]+$/,'');
  const values=prefix.split(/\s*(?:,|;|\band\b|&)\s*/u).map(value=>value.trim()).filter(Boolean);
  const namePattern=/^(?:[\p{L}][\p{L}\p{M}’'.-]*\s+){1,5}[\p{L}][\p{L}\p{M}’'.-]*$/u;
  if(!values.length||values.length>200||values.some(value=>!namePattern.test(value)))return null;
  const families=values.map(value=>{
    const parts=normal(value).split(' ');let start=parts.length-1;
    while(start>0&&/^(?:de|del|da|di|du|van|von|der|den|la|le)$/.test(parts[start-1]))start--;
    return parts.slice(start).join(' ');
  });
  return {authors:values,families,year:found[1],suffix:(found[2]||'').toLowerCase(),end:found.index+found[0].length};
}
function rowsFromPages(pages){
  const output=[],edgeCounts=new Map();let characters=0;
  const prepared=[];
  for(const [index,page] of pages.slice(0,500).entries()){
    if(!page||typeof page!=='object')continue;
    const pageNumber=Number.isInteger(page.pageNumber)&&page.pageNumber>0?page.pageNumber:index+1;
    const lines=Array.isArray(page.lines)?page.lines:typeof page.text==='string'?page.text.split(/\r?\n/u).map(text=>({text})):[];
    const rows=lines.slice(0,5000).map((line,lineNumber)=>({...(typeof line==='object'&&line?line:{}),text:clean(typeof line==='string'?line:line?.text),pageNumber,lineNumber})).filter(line=>line.text);
    for(const row of rows)if(Number.isFinite(row.y)&&Number.isFinite(page.height)&&(row.y<page.height*.07||row.y>page.height*.95)){
      const key=normal(row.text);if(!edgeCounts.has(key))edgeCounts.set(key,new Set());edgeCounts.get(key).add(pageNumber);
    }
    prepared.push({page,rows});
  }
  for(const {page,rows} of prepared){
    const twoColumns=Number.isFinite(page.width)&&rows.filter(row=>Array.isArray(row.segments)&&row.segments.some(part=>part.x<page.width*.4)&&row.segments.some(part=>part.x>=page.width*.48)).length>=4;
    const ordered=twoColumns?[false,true].flatMap(right=>rows.map(row=>{
      const segments=Array.isArray(row.segments)?row.segments:[{text:row.text,x:row.x||0}];
      return {...row,column:right?1:0,text:clean(segments.filter(part=>right?part.x>=page.width/2:part.x<page.width/2).map(part=>part.text).join(' '))};
    })):rows;
    for(const row of ordered){
      if(!row.text||(/^\d{1,4}$/.test(row.text)&&!/^(?:18|19|20)\d{2}$/.test(row.text))||/^(?:rd|th|st|nd|[,;])$/i.test(row.text))continue;
      const edge=Number.isFinite(row.y)&&Number.isFinite(page.height)&&(row.y<page.height*.07||row.y>page.height*.95);
      if(edge&&!heading.test(row.text)&&(edgeCounts.get(normal(row.text))?.size||0)>1)continue;
      characters+=row.text.length;if(output.length>=100000||characters>8000000)return output;
      output.push({...row,text:row.text.slice(0,12000)});
    }
  }
  return output;
}
function entriesFromRows(rows){
  const entries=[];let inReferences=false,current=null;
  const finish=()=>{if(current){entries.push(current);current=null;}};
  for(let index=0;index<rows.length;index++){
    const row=rows[index];
    if(heading.test(row.text)){inReferences=true;continue;}
    if(!inReferences)continue;
    if(stopHeading.test(row.text)){finish();inReferences=false;continue;}
    const number=numericStart.exec(row.text);
    const currentText=current?.rows.map(line=>line.text).join(' ')||'';
    const extendsHeader=Boolean(current&&!referenceHead(currentText+' ')&&referenceHead(currentText+' '+row.text+' '));
    const continuedYear=Boolean(number?.[2]&&/^(?:18|19|20)\d{2}$/.test(number[2])&&extendsHeader);
    let starts=Boolean(number&&!continuedYear);
    if(!starts&&!number&&!current?.number&&!extendsHeader&&(personalStart.test(row.text)||/^[\p{L}][\p{L}\p{M}’'.-]+\s+[\p{L}]/u.test(row.text))){
      // A long author list may wrap; a later title/editor line must not become
      // a new entry just because a subsequent reference contains a year.
      let prefix=row.text;
      for(let offset=0;offset<4;offset++){
        if(referenceHead(prefix)){starts=true;break;}
        const next=rows[index+offset+1];
        if(!next||heading.test(next.text)||numericStart.test(next.text)||prefix.length>1200)break;
        prefix+=' '+next.text;
      }
    }
    if(starts){finish();current={pageNumber:row.pageNumber,lineNumber:row.lineNumber,column:row.column||0,number:number?.[1]||number?.[2]||'',rows:[]};}
    if(current){
      if(current.rows.length<100&&current.rows.reduce((sum,line)=>sum+line.text.length,0)<20000)current.rows.push(row);
    }
  }
  finish();return entries;
}
function doiFrom(text){
  const found=[...text.matchAll(/\b10\.\d{4,9}\/[^\s<>"?#]+/gi)].map(match=>{
    let doi=match[0].replace(/[.,;]+$/g,'');
    while(doi.endsWith(')')&&(doi.match(/\)/g)||[]).length>(doi.match(/\(/g)||[]).length)doi=doi.slice(0,-1);
    return doi.toLowerCase();
  });
  const distinct=[...new Set(found)];return distinct.length===1?distinct[0]:'';
}
function referenceMetadata(text){
  const joined=text.replace(/\u00ad\s*/g,'').replace(/-\s*\n\s*/g,'-').replace(/\s+/g,' ');
  const number=numericStart.exec(joined),head=referenceHead(joined);
  let title='';
  if(head){
    const remaining=joined.slice(head.end).replace(/^[.\s]+/,'');
    const boundary=/\.\s+(?=[\p{Lu}]|https?:|doi\b)/u.exec(remaining);
    const value=boundary?remaining.slice(0,boundary.index):remaining.endsWith('.')?remaining.slice(0,-1):'';
    if(value.length>=8&&value.length<=500&&!/https?:|\b10\.\d{4,9}\/|\b\d+\s*\(\d+\)\s*[,;:]/i.test(value))title=value;
  }
  const authors=head?.authors||[],year=head?.year||'',yearSuffix=head?.suffix||'';
  const first=head?.families[0]||'',displayFamily=(name,index)=>name.includes(',')?name.split(',')[0]:name.split(/\s+/).slice(-head.families[index].split(' ').length).join(' ');
  const authorLabel=authors.length===1?displayFamily(authors[0],0):authors.length===2?`${displayFamily(authors[0],0)} & ${displayFamily(authors[1],1)}`:authors.length>2?`${displayFamily(authors[0],0)} et al.`:'';
  const numberText=number?.[1]||number?.[2]||'';
  return {text,citationLabel:authorLabel&&year?`${authorLabel} (${year}${yearSuffix})`:numberText?`[${numberText}]`:'',title,authors,year,doi:doiFrom(joined),...(numberText?{number:numberText}:{}),...(yearSuffix?{yearSuffix}:{}),isReference:Boolean(head&&title),_families:head?.families||[],_first:first};
}
function parsedEntry(entry){
  return {id:`pdf-ref-${entry.pageNumber}-${entry.lineNumber}-${entry.column}`,pageNumber:entry.pageNumber,...(entry.rows.at(-1)?.pageNumber!==entry.pageNumber?{endPage:entry.rows.at(-1).pageNumber}:{}),...referenceMetadata(entry.rows.map(row=>row.text).join('\n'))};
}
function numberQueries(query){
  const numbers=new Set(),groups=[...query.matchAll(/\[([\d\s,;–—-]+)\]/g)].map(match=>match[1]);
  if(/^\s*\d{1,4}\s*$/.test(query))groups.push(query.trim());
  for(const group of groups)for(const part of group.split(/[,;]/)){
    const range=/^\s*(\d{1,4})\s*[-–—]\s*(\d{1,4})\s*$/.exec(part);
    if(range){const from=Number(range[1]),to=Number(range[2]);if(to>=from&&to-from<50)for(let n=from;n<=to;n++)numbers.add(String(n));}
    else if(/^\s*\d{1,4}\s*$/.test(part))numbers.add(String(Number(part.trim())));
  }
  return numbers;
}
function authorQueries(query,records){
  const text=normal(query),firstNames=[...new Set(records.map(record=>record._first).filter(Boolean))],knownNames=new Set(records.flatMap(record=>record._families)),requests=new Map();
  for(const first of firstNames){
    const pattern=new RegExp(`(?<![\\p{L}\\p{M}])${escape(first)}(?![\\p{L}\\p{M}])`,'gu');
    for(const occurrence of text.matchAll(pattern)){
      const before=text.slice(Math.max(0,occurrence.index-100),occurrence.index);
      if(/[\p{L}\p{M}'-]+\s*(?:&|\band)\s*$/u.test(before))continue;
      if(/,\s*$/.test(before)&&[...knownNames].some(name=>new RegExp(`${escape(name)},\\s*$`,'u').test(before)))continue;
      const rest=text.slice(occurrence.index+first.length,occurrence.index+first.length+250);
      const date=/((?:18|19|20)\d{2})([a-z])?(?![\p{L}\p{N}])/u.exec(rest);
      if(!date||date.index>140)continue;
      const namesPart=(first+rest.slice(0,date.index)).replace(/\bet\s+al\.?/g,'').replace(/[().]/g,'').replace(/[,\s]+$/,'');
      const names=namesPart.split(/\s*(?:,|&|\band\b)\s*/u).map(name=>name.trim()).filter(Boolean);
      if(!names.length||names[0]!==first||names.some(name=>!knownNames.has(name)))continue;
      const years=[{year:date[1],suffix:date[2]||''}];let tail=rest.slice(date.index+date[0].length);
      for(let count=0;count<12;count++){
        const more=/^\s*(?:,|\/|&|\band\b)\s*(?:(\d{4})([a-z])?|([a-z]))(?=\s|[),;\]/]|$)/u.exec(tail);
        if(!more)break;years.push({year:more[1]||years.at(-1).year,suffix:more[2]||more[3]||''});tail=tail.slice(more[0].length);
      }
      for(const value of years){const key=JSON.stringify({names,...value});requests.set(key,{names,...value});}
    }
  }
  return [...requests.values()];
}

function authorMatches(requests,records,matches){
  for(const request of requests){
    const same=records.filter(record=>record.year===request.year&&record._first===request.names[0]&&request.names.every(name=>record._families.includes(name)));
    const exact=request.suffix?same.filter(record=>record.yearSuffix===request.suffix):same;
    const candidates=request.suffix?(exact.length?exact:same.filter(record=>!record.yearSuffix)):same;
    for(const record of candidates)matches.set(record.id,request.suffix&&!record.yearSuffix?'author-year-suffix-unavailable':'author-year');
  }
}

/** Match selected citation text against the reference list an HTML article prints on its own page.
 * entries: [{index, text}] in document order. Lists without printed numbers are numbered by position. */
export function findListedReferences(entries,query){
  if(!Array.isArray(entries)||typeof query!=='string'||!query.trim())return [];
  const selected=query.slice(0,6000);
  const records=entries.slice(0,1000).filter(entry=>entry&&typeof entry.text==='string'&&Number.isInteger(entry.index)&&entry.index>=0)
    .map(entry=>{
      // A label in its own element runs into the text ("1.Cohen ML" on PubMed Central); a space keeps it a printed number.
      const labelled=entry.text.slice(0,4000).replace(/^(\s*(?:\[\d{1,4}\]|\d{1,4}[.)]))(?=\p{L})/u,'$1 ');
      const record={id:`html-ref-${entry.index}`,pageNumber:1,entryIndex:entry.index,...referenceMetadata(labelled)};
      const misread=/^\p{Lu}{1,3}(?:\s|$)/u.test(record.citationLabel||'');
      if(!record.isReference||misread){
        // Styles the strict parser does not recognise (or misreads) still yield a usable draft.
        const loose=looseReference(record.text);
        if(!record.title)record.title=loose.title;
        if(!record.authors.length||misread&&loose.authors.length)record.authors=loose.authors;
        if(!record.year)record.year=loose.year;
        if(loose.citationLabel&&(misread||!record.citationLabel||/^\[\d+\]$/.test(record.citationLabel)))record.citationLabel=loose.citationLabel;
      }
      // Names run together by the page's markup do not make a readable label.
      if(/\p{Ll}\p{Lu}\.\p{Lu}|\S{40,}/u.test(record.citationLabel||''))record.citationLabel='';
      if(record.doi)record.doi=record.doi.replace(/\.(?:crossref|pubmed|google|cas|scopus|web)[a-z]*$/i,'');
      return record;
    });
  const printed=records.some(record=>record.number);
  const bare=/^[\s\d,;–—-]+$/.test(selected)&&/\d/.test(selected);
  const numbers=numberQueries(bare?`[${selected}]`:selected),matches=new Map();
  for(const record of records){
    const number=printed?(record.number?String(Number(record.number)):''):String(record.entryIndex+1);
    if(number&&numbers.has(number))matches.set(record.id,'number');
  }
  authorMatches(authorQueries(selected,records),records,matches);
  if(!matches.size){
    // Reference styles the PDF parser does not recognise: surname(s) and year must both appear, the first surname near the start.
    const text=normal(selected),date=/((?:18|19|20)\d{2})[a-z]?(?![\p{L}\p{N}])/u.exec(text);
    const names=date?(text.slice(0,date.index).match(/[\p{L}'-]{2,}/gu)||[]).filter(word=>!/^(?:et|al|and|see|eg|cf|in|by|the|also)$/.test(word)).slice(0,4):[];
    if(names.length)for(const record of records){
      const body=normal(record.text);
      if(body.includes(date[1])&&body.slice(0,300).includes(names[0])&&names.every(name=>body.includes(name)))matches.set(record.id,'author-year');
    }
  }
  return records.filter(record=>matches.has(record.id)).map(record=>{
    const {_families,_first,...candidate}=record;return {...candidate,match:matches.get(record.id)};
  });
}

/** Find bibliography candidates for explicitly selected citation text; never save or fetch. */
export function findPDFReferences(pages,query){
  if(!Array.isArray(pages)||typeof query!=='string'||!query.trim())return [];
  const selected=query.slice(0,6000),records=entriesFromRows(rowsFromPages(pages)).map(parsedEntry);
  const numbers=numberQueries(selected),requests=authorQueries(selected,records),matches=new Map();
  for(const record of records)if(record.number&&numbers.has(String(Number(record.number))))matches.set(record.id,'number');
  authorMatches(requests,records,matches);
  return records.filter(record=>matches.has(record.id)).map(record=>{
    const {_families,_first,...candidate}=record;return {...candidate,match:matches.get(record.id)};
  });
}

/** Best-effort reading of one printed reference in the styles HTML publishers use (Vancouver, Nature, PNAS, ACS, ACM, APA …).
 * Returns only what the text states; every field may be empty. */
export function looseReference(text){
  const value=clean(String(text||'').slice(0,4000))
    .replace(/^\s*(?:\[\d{1,4}\]|\(?\d{1,4}[.)])[.\s↵]*/u,'').replace(/^↵\s*/u,'').replace(/^\d{1,3}\s*(?=\p{Lu}[\p{Ll}\s.])/u,'')
    .replace(/^\p{Lu}[^()]{0,80}\((?:18|19|20)\d{2}[a-z]?\)\s+(?=(?:\p{Lu}\.\s*){1,3}\p{Lu}\p{Ll})/u,'')
    .replace(/\s*[∙·•]\s*/gu,', ').replace(/\bet\s+al\.?\s*[:,;]?\s*/giu,'et al. ');
  const particle=/^(?:de|del|della|di|da|dos|du|van|von|der|den|la|le|al|bin|ibn)$/iu;
  const isInitials=word=>/^(?:\p{Lu}\.?[- ]?){1,3}$/u.test(word);
  const nameLike=chunk=>{
    const words=chunk.trim().split(/\s+/).filter(Boolean);
    return words.length>=1&&words.length<=7&&!/\d/.test(chunk)&&words.some(isInitials)&&words.every(word=>/^\p{Lu}/u.test(word)||particle.test(word)||/^(?:and|&)$/iu.test(word));
  };
  // Sentence boundaries, except inside runs of initials and names ("N. J. Belkin, C. Cool, and U. Thiel.").
  const segments=[];let from=0;
  for(const match of value.matchAll(/(?<=[.?!])\s+(?=[\p{Lu}\d"“‘(])/gu)){
    const before=value.slice(from,match.index).split(/\s+/).at(-1)||'',[next='',after='']=value.slice(match.index+match[0].length).split(/\s+/);
    if(/^\p{Lu}\.$/u.test(before)){
      const startsTitle=/^\p{Ll}/u.test(after);
      if((isInitials(next)&&!startsTitle)||/[,;]$/.test(next)||/^(?:and|&)$/iu.test(after)||/^(?:and|&)$/iu.test(next)||(/^\p{Lu}[\p{L}'’-]{2,}\.$/u.test(next)&&!startsTitle))continue;
    }
    segments.push(value.slice(from,match.index).trim());from=match.index+match[0].length;
  }
  segments.push(value.slice(from).trim());
  const lowerWords=part=>(part.match(/(?<![\p{L}\p{N}])\p{Ll}[\p{L}-]*/gu)||[]).length;
  const authorish=part=>/et al\.$/iu.test(part)||lowerWords(part.replace(/\b(?:and|et|al|de|van|von|der|den|la|le|di|da)\b/giu,''))<2;
  let authorPart='',title='';
  for(let index=0;index<Math.min(segments.length,6);index++){
    let part=segments[index];
    if(!part)continue;
    if(index===0&&authorish(part)&&segments.length>1){authorPart=part;continue;}
    // Authors printed inline before the title ("R Ratcliff, Connectionist models …").
    const chunks=part.split(/,\s+/);let lead=0;
    while(lead<chunks.length-1&&nameLike(chunks[lead]))lead++;
    if(lead){authorPart=[authorPart,chunks.slice(0,lead).join(', ')].filter(Boolean).join(', ');part=chunks.slice(lead).join(', ');}
    const words=part.split(/\s+/).length;
    if(words>=3&&(lowerWords(part)>=2||(authorPart&&words>=4))&&!/^(?:in|pp?|vol|doi|https?)\b[.:]/iu.test(part)){title=part.replace(/[.\s]+$/u,'').replace(/^["“‘]|["”’]$/gu,'');break;}
    if(!authorPart&&index===0)authorPart=part;
  }
  title=title.replace(/\.\s+arXiv\b.*$/iu,'').replace(/,\s+(?:\p{Lu}[\p{L}]*\.?\s){1,4}\p{Lu}[\p{L}]*\.,\s*(?:18|19|20)\d{2}.*$/u,'');
  if(title.length<8||title.length>400||/https?:|www\./i.test(title))title='';
  const dates=[...value.matchAll(/(?<![\p{L}\p{N}–—-])((?:18|19|20)\d{2})[a-z]?(?![\p{L}\p{N}–—-])/gu)].map(match=>match[1]);
  const year=/\(((?:18|19|20)\d{2})[a-z]?\)/u.exec(value)?.[1]||/(?<![\p{L}\p{N}])((?:19|20)\d{2})[a-z]?\s*[;:]/u.exec(value)?.[1]||dates.at(-1)||'';
  const merged=[];
  for(const chunk of authorPart.replace(/et al\.?$/iu,'').replace(/\(?(?:18|19|20)\d{2}[a-z]?\)?\.?\s*$/u,'').split(/\s*(?:,|;|&|\band\b)\s*/iu).map(part=>part.trim().replace(/\.$/,'')).filter(Boolean)){
    if(isInitials(chunk)&&merged.length)merged[merged.length-1]+=` ${chunk}`;else merged.push(chunk);
  }
  const authors=title?merged.filter(name=>/\p{L}{2,}/u.test(name)&&name.split(/\s+/).length<=6&&!/\d/.test(name)).slice(0,200):[];
  const family=name=>{
    const all=name.split(/\s+/),words=all.filter(word=>!isInitials(word));
    if(!words.length)return '';
    if(words.length<all.length)return words.join(' ');
    let start=words.length-1;while(start>0&&particle.test(words[start-1]))start--;
    return words.slice(start).join(' ');
  };
  const families=authors.map(family).filter(Boolean),more=/et al\./iu.test(authorPart)||families.length>2;
  const citationLabel=families.length&&year?`${more?`${families[0]} et al.`:families.join(' & ')} (${year})`:'';
  return {title,authors,year:title?year:'',citationLabel};
}

/** Parse a user-selected whole reference without borrowing the current paper's metadata. */
export function parseReferenceText(text){
  const raw=typeof text==='string'?text.trim().slice(0,20000):'';
  const {_families,_first,...candidate}=referenceMetadata(raw);return candidate;
}

// Fill what the page markup did not state from the printed reference itself; the form shows the entry for checking.
export function completeCitedPaper(result){
  const strict=parseReferenceText(result.referenceText),misread=/^\p{Lu}{1,3}(?:\s|$)/u.test(strict.citationLabel||''),parsed=strict.isReference&&!misread?strict:looseReference(result.referenceText),target=result.target;
  const squash=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  // A "title" that is really the whole entry is replaced by the parsed one.
  const whole=target.title&&parsed.title&&squash(target.title).length>squash(result.referenceText).length*.7&&squash(parsed.title).length<squash(target.title).length*.8;
  if((!target.title||whole)&&parsed.title){target.title=parsed.title;result.warnings=[...new Set([...(result.warnings||[]),'文章标题从参考文献排版中提取，请确认准确性。'])];}
  if(!target.authors?.length&&parsed.authors?.length)target.authors=parsed.authors.slice(0,200);
  if(!target.year&&parsed.year)target.year=parsed.year;
  if(parsed.citationLabel&&(!target.citationLabel||/^\[?\d+\]?$/.test(target.citationLabel)))target.citationLabel=parsed.citationLabel;
}
