export const jwtAssuranceLevel=(token:string)=>{
  try{
    const part=token.split('.')[1]||'',normalized=part.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(part.length/4)*4,'=')
    return String(JSON.parse(atob(normalized)).aal||'aal1')
  }catch{return 'aal1'}
}

export const consumeRateLimit=async(admin:any,scope:string,actor:string,maxRequests:number,windowSeconds:number)=>{
  const {data,error}=await admin.rpc('consume_api_rate_limit',{p_scope:scope,p_actor:actor,p_max_requests:maxRequests,p_window_seconds:windowSeconds})
  if(error)throw error
  return Boolean(data)
}

export const readLimitedBytes=async(request:Request,maxBytes=65_536)=>{
  const declared=Number(request.headers.get('content-length')||0)
  if(declared>maxBytes)throw new RangeError('Requête trop volumineuse')
  if(!request.body)return new Uint8Array()
  const reader=request.body.getReader(),chunks:Uint8Array[]=[]
  let total=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    total+=value.byteLength
    if(total>maxBytes){await reader.cancel();throw new RangeError('Requête trop volumineuse')}
    chunks.push(value)
  }
  const result=new Uint8Array(total);let offset=0
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength}
  return result
}
