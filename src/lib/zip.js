// Standard stored ZIP. No external code, compression worker, or network access.
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;
  return value>>>0;
});
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
export function createZip(files){
  if(files.length>65535)throw new Error('Too many files for this ZIP.');
  const chunks=[],directory=[],names=new Set();let offset=0,directorySize=0;
  for(const file of files){
    const name=String(file.name),key=name.normalize('NFC').toLowerCase();
    if(!name||name.startsWith('/')||name.includes('\\')||name.split('/').some(part=>!part||part==='.'||part==='..')||names.has(key))throw new Error('Invalid or duplicate ZIP path.');
    names.add(key);
    const path=encoder.encode(name),content=file.content instanceof Uint8Array?file.content:encoder.encode(file.content);
    if(path.length>65535||content.length>0xffffffff)throw new Error('ZIP entry is too large.');
    const crc=crc32(content),local=new Uint8Array(30+path.length),view=new DataView(local.buffer);
    view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0x0800,true);
    view.setUint16(12,0x0021,true); // 1980-01-01; deterministic export bytes.
    view.setUint32(14,crc,true);view.setUint32(18,content.length,true);view.setUint32(22,content.length,true);view.setUint16(26,path.length,true);local.set(path,30);
    const central=new Uint8Array(46+path.length),cv=new DataView(central.buffer);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(14,0x0021,true);
    cv.setUint32(16,crc,true);cv.setUint32(20,content.length,true);cv.setUint32(24,content.length,true);cv.setUint16(28,path.length,true);cv.setUint32(42,offset,true);central.set(path,46);
    chunks.push(local,content);directory.push(central);offset+=local.length+content.length;directorySize+=central.length;
    if(offset+directorySize+22>0xffffffff)throw new Error('ZIP is too large.');
  }
  const end=new Uint8Array(22),ev=new DataView(end.buffer);
  ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,directorySize,true);ev.setUint32(16,offset,true);
  const archive=new Uint8Array(offset+directorySize+22);let position=0;
  for(const chunk of [...chunks,...directory,end]){archive.set(chunk,position);position+=chunk.length;}
  return archive;
}
