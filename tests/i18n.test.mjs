import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEFAULT_LANGUAGE,detectDefaultLanguage} from '../src/default-language.js';
import {t,getLanguage,setLanguage,initLanguage,LANGUAGE_KEY,translateStatic,translateError} from '../src/lib/i18n.js';
let data={},writes=[];
globalThis.chrome={storage:{local:{async get(key){return {[key]:data[key]};},async set(value){writes.push(structuredClone(value));Object.assign(data,value);}}}};

test('default initialization reads language without any persisted write',async()=>{
  data={};writes=[];await initLanguage();assert.equal(getLanguage(),DEFAULT_LANGUAGE);assert.deepEqual(writes,[]);
});
test('only explicit language selection is persisted, separate from research data',async()=>{
  data={'readingTrail.v1':{notes:['概念','待弄清','Read this 中文 note']}};writes=[];
  const before=structuredClone(data['readingTrail.v1']);await setLanguage('en');
  assert.equal(getLanguage(),'en');assert.deepEqual(writes,[{[LANGUAGE_KEY]:'en'}]);assert.deepEqual(data['readingTrail.v1'],before);
  await initLanguage();assert.equal(getLanguage(),'en');assert.equal(writes.length,1);
  await setLanguage('zh',{persist:false});assert.equal(writes.length,1);
});
test('static translations interpolate provided data without translating its contents',async()=>{
  await setLanguage('en',{persist:false});
  assert.equal(t('来自 {title}',{title:'概念与阅读记录'}),'From 概念与阅读记录');
  assert.equal(t('阅读理由：{text}',{text:'待弄清'}),'Reading reason: 待弄清');
  assert.equal(t('A Chinese note: 概念'),'A Chinese note: 概念');
  assert.equal(t('引用句＋标题'),'Quote + title');
});
test('every authored static HTML key has an English translation',async()=>{
  await setLanguage('en',{persist:false});
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  for(const [,encoded] of html.matchAll(/data-i18n(?:-title|-placeholder|-aria-label)?="([^"]*)"/gu)){
    const source=encoded.replace(/&quot;/g,'"').replace(/&amp;/g,'&');
    assert.notEqual(t(source),source,`Missing translation: ${source}`);
  }
});
test('capture warnings translate at the display boundary, including bounded fields',async()=>{
  await setLanguage('en',{persist:false});
  assert.equal(t('文章标题已截取至 500 个字符，请在保存前检查。'),'Article title was shortened to 500 characters. Check it before saving.');
  assert.equal(t('文章标题从参考文献排版中提取，请确认准确性。'),'The title was extracted from the bibliography layout. Please check it.');
  await setLanguage('zh',{persist:false});assert.equal(t('文献'),'步骤');assert.equal(t('未翻译的中文'),'未翻译的中文');
});
test('static translation visits explicitly marked elements and never generic content',async()=>{
  await setLanguage('en',{persist:false});const calls=[];
  const authored={dataset:{i18n:'文献'},textContent:'文献'};
  const research={textContent:'文献'};
  const root={documentElement:{setAttribute(...args){calls.push(args);}},querySelectorAll(selector){calls.push(selector);return selector==='[data-i18n]'?[authored]:[];}};
  translateStatic(root);assert.equal(authored.textContent,'Steps');assert.equal(research.textContent,'文献');
  assert.ok(calls.every(item=>typeof item!=='string'||item.startsWith('[data-i18n')));
});

test('only known model validation errors are localized at the error boundary',async()=>{
  await setLanguage('zh',{persist:false});
  assert.equal(translateError('Target URL must use HTTP or HTTPS.'),'目标链接必须使用 HTTP 或 HTTPS。');
  assert.equal(translateError('Short title is too long (maximum 160 characters).'),'图中短标题过长，最多 160 个字符。');
  // An unknown field is not translated by the rules; like any other English message it gets the general Chinese text (FAI-66).
  assert.equal(translateError('My custom note cannot be empty.'),'操作没有完成，请重试。（My custom note cannot be empty.）');
  assert.equal(translateError('Select the text again before continuing.'),'请重新选中文字，再继续。');
  assert.ok(!translateError('页面已切换，请重新点击添加当前文章。').startsWith('操作没有完成'),'Chinese messages are kept.');
  await setLanguage('en',{persist:false});assert.equal(translateError('Target URL must use HTTP or HTTPS.'),'Target URL must use HTTP or HTTPS.');
  assert.equal(translateError('My custom note cannot be empty.'),'My custom note cannot be empty.');
});

test('one package selects Chinese for Chinese browser locales and English otherwise',()=>{
  for(const locale of ['zh','zh-CN','zh-TW','zh_HK','zh-Hant-HK','ZH-cn'])assert.equal(detectDefaultLanguage(locale),'zh');
  for(const locale of ['en','en-GB','en-US','de-DE','ja-JP','',null,42])assert.equal(detectDefaultLanguage(locale),'en');
  chrome.i18n={getUILanguage:()=> 'zh-TW'};assert.equal(detectDefaultLanguage(),'zh');
  chrome.i18n.getUILanguage=()=> 'en-GB';assert.equal(detectDefaultLanguage(),'en');delete chrome.i18n;
});
test('saved explicit preference overrides the detected default without a new write',async()=>{
  writes=[];
  for(const saved of ['zh','en']){data={[LANGUAGE_KEY]:saved};await initLanguage();assert.equal(getLanguage(),saved);}
  data={[LANGUAGE_KEY]:'unsupported'};await initLanguage();assert.equal(getLanguage(),DEFAULT_LANGUAGE);
  assert.deepEqual(writes,[]);
});
test('unified manifest resolves all localized metadata from supported locale files',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../manifest.json',import.meta.url),'utf8'));
  const release=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  assert.equal(manifest.version,release.version);assert.equal(manifest.name,'__MSG_extName__');assert.equal(manifest.short_name,'Faino');assert.equal(manifest.default_locale,'en');
  assert.equal(manifest.description,'__MSG_extensionDescription__');assert.equal(manifest.action.default_title,'__MSG_actionTitle__');
  for(const locale of ['en','zh_CN','zh_TW']){
    const messages=JSON.parse(await readFile(new URL(`../_locales/${locale}/messages.json`,import.meta.url),'utf8'));
    assert.ok(messages.extensionDescription.message.length>0);assert.ok(messages.extensionDescription.message.length<=132);assert.ok(messages.extName.message.startsWith('Faino'));assert.ok(messages.extName.message.length<=75);
    assert.ok(messages.actionTitle.message.includes('Faino'));
  }
});


test('PDF warnings and keyword evidence are localized without changing document data',async()=>{
  await setLanguage('en',{persist:false});
  for(const source of ['PDF 未提供可靠标题，请补充后保存。','标题根据 PDF 首页排版提取，请确认。','PDF 中有多个不同 DOI，未自动选用，请确认。','此 PDF 没有可提取文字，可能是扫描件；当前版本不进行 OCR。','PDF 超过 25 MB，未自动读取。','PDF 已加密，需要密码，未自动读取。','PDF 下载失败（HTTP 403）。','文章关键词','文章标题','文章摘要','文章正文'])assert.ok(!/[\u4e00-\u9fff]/u.test(t(source)),source);
  assert.equal(t('自定义'),'Custom');
  assert.equal(t('PDF 下载失败（HTTP 403）。'),'The PDF download failed (HTTP 403).');
  await setLanguage('zh',{persist:false});assert.equal(t('PDF 下载失败（HTTP 403）。'),'PDF 下载失败（HTTP 403）。');
});
