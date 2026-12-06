// One package follows Chrome's interface language until the user explicitly chooses one.
export function detectDefaultLanguage(locale){
  let preferred=locale;
  if(preferred===undefined){
    try{preferred=globalThis.chrome?.i18n?.getUILanguage?.();}catch{}
    preferred ||= globalThis.navigator?.language;
  }
  return typeof preferred==='string' && /^zh/i.test(preferred) ? 'zh' : 'en';
}
export const DEFAULT_LANGUAGE=detectDefaultLanguage();
