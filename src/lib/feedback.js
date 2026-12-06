// Feedback goes to Faino's own database (Supabase, London) through one write-only function,
// public.submit_feedback. The publishable key below may only call that function and the waiting list;
// nobody can read the rows through it. No reading-page URL or library data is sent.
export const FEEDBACK_ENDPOINT='https://ndnuiaiozhnkedkkoiuv.supabase.co/rest/v1/rpc/submit_feedback';
const PUBLISHABLE_KEY='sb_publishable_b8Bs5gSE60KmigwldZ-zsA_eE_RvQmn';
export const FEEDBACK_LIMIT=4000;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;
const NETWORK_ERROR='没有发出去，可能是网络问题。内容还在，可以稍后再试。';
const REJECTED='反馈服务没有接受这条消息。内容还在，可以稍后再试。';
function failure(code,message){const error=new Error(message);error.code=code;return error;}

export function feedbackPayload({message,email='',version='',language=''}={}){
  const text=String(message??'').trim();
  if(!text)throw new Error('请先写下反馈内容。');
  if(text.length>FEEDBACK_LIMIT)throw new Error('反馈内容太长，请控制在 4000 字以内。');
  const address=String(email??'').trim();
  if(address&&(!EMAIL.test(address)||address.length>200))throw new Error('邮箱地址看起来不完整，可以留空。');
  return {p_message:text,p_product:'extension',p_email:address||null,p_version:String(version||'').slice(0,32)||null,p_language:String(language||'').slice(0,16)||null};
}

export async function sendFeedback(input,{fetchImpl=fetch,timeoutMs=15000}={}){
  const payload=feedbackPayload(input);let response;
  try{
    response=await fetchImpl(FEEDBACK_ENDPOINT,{
      method:'POST',headers:{'Content-Type':'application/json',apikey:PUBLISHABLE_KEY,Authorization:`Bearer ${PUBLISHABLE_KEY}`},
      body:JSON.stringify(payload),credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(timeoutMs),
    });
  }catch{throw failure('FEEDBACK_NETWORK_ERROR',NETWORK_ERROR);}
  if(response.status===429)throw failure('FEEDBACK_RATE_LIMITED','发送次数较多，请稍后再试。内容仍保留。');
  if(!response.ok)throw failure('FEEDBACK_REJECTED',REJECTED);
  return true;
}
